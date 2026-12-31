package publicapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
	"klearvoy-server/internal/i18n"
	_ "klearvoy-server/migrations"
)

func buildTestServer(t *testing.T, app *tests.TestApp) http.Handler {
	t.Helper()
	router, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	se := &core.ServeEvent{App: app, Router: router}
	RegisterRoutes(app, se)
	mux, err := router.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	return mux
}

func TestPublicAPIInvariants(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	InvalidateCache()
	i18n.RegisterHooks(app)
	RegisterHooks(app)

	dictCol, _ := app.FindCollectionByNameOrId("dictionaries")
	cat := core.NewRecord(dictCol)
	cat.Set("type", "category")
	cat.Set("code", "HANDLE")
	cat.Set("i18n", map[string]map[string]any{
		"en": {"name": "Handle", "review_status": "REVIEWED"},
		"zh": {"name": "拉手", "review_status": "REVIEWED"},
	})
	if err := app.Save(cat); err != nil {
		t.Fatal(err)
	}

	mat := core.NewRecord(dictCol)
	mat.Set("type", "material")
	mat.Set("code", "AL")
	mat.Set("i18n", map[string]map[string]any{
		"en": {"name": "Aluminum", "review_status": "REVIEWED"},
	})
	if err := app.Save(mat); err != nil {
		t.Fatal(err)
	}

	prodCol, _ := app.FindCollectionByNameOrId("products")

	// Active & REVIEWED product with internal remark (must NOT leak remark)
	active := core.NewRecord(prodCol)
	active.Set("company_code", "KV-100")
	active.Set("category", cat.Id)
	active.Set("materials", []string{mat.Id})
	active.Set("status", "ACTIVE")
	active.Set("remark", "TOP_SECRET_INTERNAL_COST_123")
	active.Set("i18n", map[string]map[string]any{
		"en": {"name": "Modern Handle", "description": "Clean aluminum handle", "review_status": "REVIEWED"},
		"zh": {"name": "未审核中文草稿", "description": "SECRET_DRAFT_DESC", "review_status": "DRAFT"},
	})
	if err := app.Save(active); err != nil {
		t.Fatal(err)
	}

	// DRAFT-only product (must NOT appear publicly)
	draftOnly := core.NewRecord(prodCol)
	draftOnly.Set("company_code", "KV-DRAFT")
	draftOnly.Set("status", "ACTIVE")
	draftOnly.Set("i18n", map[string]map[string]any{
		"en": {"name": "Hidden Draft Product", "review_status": "DRAFT"},
	})
	if err := app.Save(draftOnly); err != nil {
		t.Fatal(err)
	}

	// Soft-deleted product (must NOT appear publicly)
	deleted := core.NewRecord(prodCol)
	deleted.Set("company_code", "KV-DEL")
	deleted.Set("status", "ACTIVE")
	deleted.Set("deleted_at", "2026-01-01 00:00:00.000Z")
	deleted.Set("i18n", map[string]map[string]any{
		"en": {"name": "Deleted Product", "review_status": "REVIEWED"},
	})
	if err := app.Save(deleted); err != nil {
		t.Fatal(err)
	}

	handler := buildTestServer(t, app)

	// 1. Public product list in zh falls back to REVIEWED en, excludes DRAFT-only & deleted, strips remark
	req := httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/products?lang=zh&category=HANDLE&material=AL", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	body := rec.Body.String()
	if strings.Contains(body, "TOP_SECRET_INTERNAL_COST_123") || strings.Contains(body, "remark") {
		t.Fatalf("internal remark leaked in public API: %s", body)
	}
	if strings.Contains(body, "SECRET_DRAFT_DESC") || strings.Contains(body, "未审核中文草稿") {
		t.Fatalf("DRAFT translation leaked in public API: %s", body)
	}
	if strings.Contains(body, "KV-DRAFT") || strings.Contains(body, "KV-DEL") {
		t.Fatalf("DRAFT-only or soft-deleted product leaked: %s", body)
	}
	var env struct {
		Success bool `json:"success"`
		Data    struct {
			Total int              `json:"total"`
			Items []map[string]any `json:"items"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatal(err)
	}
	if !env.Success || env.Data.Total != 1 || env.Data.Items[0]["company_code"] != "KV-100" {
		t.Fatalf("unexpected public products result: %+v", env)
	}
	if env.Data.Items[0]["lang"] != "en" {
		t.Fatalf("expected fallback lang=en for DRAFT zh, got %v", env.Data.Items[0]["lang"])
	}

	// 2. Detail endpoint returns 404 for deleted or draft-only product
	for _, id := range []string{draftOnly.Id, deleted.Id} {
		r2 := httptest.NewRecorder()
		handler.ServeHTTP(r2, httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/products/"+id, nil))
		if r2.Code != http.StatusNotFound {
			t.Fatalf("expected 404 for hidden product %s, got %d", id, r2.Code)
		}
	}

	// 3. Raw PocketBase collection API is locked down (403 for unauthenticated guest)
	r3 := httptest.NewRecorder()
	handler.ServeHTTP(r3, httptest.NewRequest(http.MethodGet, "/api/collections/products/records", nil))
	if r3.Code != http.StatusForbidden {
		t.Fatalf("expected raw collection API to return 403 for guest, got %d", r3.Code)
	}

	// 4. Health & readiness
	r4 := httptest.NewRecorder()
	handler.ServeHTTP(r4, httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/readiness", nil))
	if r4.Code != http.StatusOK || !strings.Contains(r4.Body.String(), `"ready"`) {
		t.Fatalf("unexpected readiness response: %d %s", r4.Code, r4.Body.String())
	}
}

func TestPublicMultiSelectAndParamAliases(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	InvalidateCache()
	i18n.RegisterHooks(app)
	RegisterHooks(app)

	dictCol, _ := app.FindCollectionByNameOrId("dictionaries")
	mkDict := func(typ, code, name string) *core.Record {
		r := core.NewRecord(dictCol)
		r.Set("type", typ)
		r.Set("code", code)
		r.Set("i18n", map[string]map[string]any{"en": {"name": name, "review_status": "REVIEWED"}})
		if err := app.Save(r); err != nil {
			t.Fatal(err)
		}
		return r
	}
	mAL := mkDict("material", "AL", "Aluminum")
	mSS := mkDict("material", "SS", "Stainless Steel")
	mZN := mkDict("material", "ZN", "Zinc")
	instA := mkDict("install_method", "SCREW", "Screw")

	prodCol, _ := app.FindCollectionByNameOrId("products")
	mkProd := func(code, name string, mats []string, inst string) {
		p := core.NewRecord(prodCol)
		p.Set("company_code", code)
		p.Set("materials", mats)
		p.Set("install_method", inst)
		p.Set("status", "ACTIVE")
		p.Set("i18n", map[string]map[string]any{"en": {"name": name, "review_status": "REVIEWED"}})
		if err := app.Save(p); err != nil {
			t.Fatal(err)
		}
	}
	mkProd("P-AL", "Alu Bar", []string{mAL.Id}, instA.Id)
	mkProd("P-SS", "Steel Bar", []string{mSS.Id}, "")
	mkProd("P-ZN", "Zinc Knob", []string{mZN.Id}, "")

	h := buildTestServer(t, app)
	// Multi-select comma-separated + repeated
	for _, qs := range []string{
		"material=AL,SS",
		"material=AL&material=SS",
		"material=AL,SS&search=Bar",
	} {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/products?"+qs, nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("%s returned %d", qs, rec.Code)
		}
		var out struct {
			Data struct {
				Total int `json:"total"`
			} `json:"data"`
		}
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		if out.Data.Total != 2 {
			t.Fatalf("%s expected 2 matches, got %d (%s)", qs, out.Data.Total, rec.Body.String())
		}
	}
	// install alias
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/products?install=SCREW", nil))
	if !strings.Contains(rec.Body.String(), "P-AL") || strings.Contains(rec.Body.String(), "P-SS") {
		t.Fatalf("expected only P-AL for install=SCREW, got %s", rec.Body.String())
	}
}
