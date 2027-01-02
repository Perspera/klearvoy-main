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

func TestLegacyIDRedirectAndResolution(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	InvalidateCache()
	i18n.RegisterHooks(app)
	RegisterHooks(app)

	prodCol, _ := app.FindCollectionByNameOrId("products")
	prodID := DeterministicLegacyID("product", 42)
	prod := core.NewRecord(prodCol)
	prod.Id = prodID
	prod.Set("company_code", "KV-LEGACY-42")
	prod.Set("status", "ACTIVE")
	prod.Set("i18n", map[string]map[string]any{
		"en": {"name": "Legacy Handle 42", "review_status": "REVIEWED"},
		"zh": {"name": "老站拉手 42", "review_status": "REVIEWED"},
	})
	if err := app.Save(prod); err != nil {
		t.Fatalf("save legacy product: %v", err)
	}

	// Draft product and soft-deleted product must return 404 on legacy redirect
	draftID := DeterministicLegacyID("product", 43)
	draftProd := core.NewRecord(prodCol)
	draftProd.Id = draftID
	draftProd.Set("company_code", "KV-LEGACY-43")
	draftProd.Set("status", "DRAFT")
	draftProd.Set("i18n", map[string]map[string]any{
		"en": {"name": "Draft 43", "review_status": "REVIEWED"},
	})
	if err := app.Save(draftProd); err != nil {
		t.Fatalf("save draft legacy product: %v", err)
	}

	deletedID := DeterministicLegacyID("product", 44)
	deletedProd := core.NewRecord(prodCol)
	deletedProd.Id = deletedID
	deletedProd.Set("company_code", "KV-LEGACY-44")
	deletedProd.Set("status", "ACTIVE")
	deletedProd.Set("deleted_at", "2026-12-31 00:00:00.000Z")
	deletedProd.Set("i18n", map[string]map[string]any{
		"en": {"name": "Deleted 44", "review_status": "REVIEWED"},
	})
	if err := app.Save(deletedProd); err != nil {
		t.Fatalf("save deleted legacy product: %v", err)
	}

	casesCol, _ := app.FindCollectionByNameOrId("cases")
	caseID := DeterministicLegacyID("case", 7)
	caseRec := core.NewRecord(casesCol)
	caseRec.Id = caseID
	caseRec.Set("status", "PUBLISHED")
	caseRec.Set("i18n", map[string]map[string]any{
		"en": {"title": "Legacy Case 7", "review_status": "REVIEWED"},
	})
	if err := app.Save(caseRec); err != nil {
		t.Fatalf("save legacy case: %v", err)
	}

	newsCol, _ := app.FindCollectionByNameOrId("news")
	newsID := DeterministicLegacyID("news", 9)
	newsRec := core.NewRecord(newsCol)
	newsRec.Id = newsID
	newsRec.Set("status", "PUBLISHED")
	newsRec.Set("i18n", map[string]map[string]any{
		"en": {"title": "Legacy News 9", "review_status": "REVIEWED"},
	})
	if err := app.Save(newsRec); err != nil {
		t.Fatalf("save legacy news: %v", err)
	}

	h := buildTestServer(t, app)

	// 1. Valid product redirect with zh
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/legacy-redirect/products/42?lang=zh", nil))
	if rec.Code != http.StatusMovedPermanently || rec.Header().Get("Location") != "/zh/products/"+prodID+"/" {
		t.Fatalf("expected 301 to /zh/products/%s/, got %d loc=%q", prodID, rec.Code, rec.Header().Get("Location"))
	}

	// 2. Malicious lang param falls back safely to en
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/legacy-redirect/products/42?lang=../../evil", nil))
	if rec.Code != http.StatusMovedPermanently || rec.Header().Get("Location") != "/en/products/"+prodID+"/" {
		t.Fatalf("expected sanitized 301 to /en/products/%s/, got %d loc=%q", prodID, rec.Code, rec.Header().Get("Location"))
	}

	// 3. Missing / draft / deleted / invalid kind return 404
	for _, target := range []string{
		"/api/klearvoy/public/legacy-redirect/products/999999?lang=en",
		"/api/klearvoy/public/legacy-redirect/products/43?lang=en",
		"/api/klearvoy/public/legacy-redirect/products/44?lang=en",
		"/api/klearvoy/public/legacy-redirect/unknown/42?lang=en",
		"/api/klearvoy/public/legacy-redirect/products/abc?lang=en",
	} {
		rec = httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, target, nil))
		if rec.Code != http.StatusNotFound {
			t.Fatalf("%s expected 404, got %d", target, rec.Code)
		}
	}

	// 4. Direct numeric ID lookup on product detail API returns 200
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/products/42?lang=en", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "KV-LEGACY-42") {
		t.Fatalf("expected 200 KV-LEGACY-42, got %d: %s", rec.Code, rec.Body.String())
	}

	// 5. Cases and news 301 redirects
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/legacy-redirect/cases/7?lang=en", nil))
	if rec.Code != http.StatusMovedPermanently || rec.Header().Get("Location") != "/en/cases/"+caseID+"/" {
		t.Fatalf("expected 301 to /en/cases/%s/, got %d loc=%q", caseID, rec.Code, rec.Header().Get("Location"))
	}
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/legacy-redirect/news/9?lang=en", nil))
	if rec.Code != http.StatusMovedPermanently || rec.Header().Get("Location") != "/en/news/"+newsID+"/" {
		t.Fatalf("expected 301 to /en/news/%s/, got %d loc=%q", newsID, rec.Code, rec.Header().Get("Location"))
	}
}

func TestDynamicSitemapXML(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	InvalidateCache()
	i18n.RegisterHooks(app)
	RegisterHooks(app)

	prodCol, _ := app.FindCollectionByNameOrId("products")
	active := core.NewRecord(prodCol)
	active.Set("company_code", "KV-SM-ACTIVE")
	active.Set("status", "ACTIVE")
	active.Set("i18n", map[string]any{"en": map[string]any{"name": "Active SM", "review_status": "REVIEWED"}})
	if err := app.Save(active); err != nil {
		t.Fatal(err)
	}
	draft := core.NewRecord(prodCol)
	draft.Set("company_code", "KV-SM-DRAFT")
	draft.Set("status", "DRAFT")
	draft.Set("i18n", map[string]any{"en": map[string]any{"name": "Draft SM", "review_status": "REVIEWED"}})
	if err := app.Save(draft); err != nil {
		t.Fatal(err)
	}
	softDel := core.NewRecord(prodCol)
	softDel.Set("company_code", "KV-SM-DEL")
	softDel.Set("status", "ACTIVE")
	softDel.Set("deleted_at", "2026-12-31 00:00:00.000Z")
	softDel.Set("i18n", map[string]any{"en": map[string]any{"name": "Del SM", "review_status": "REVIEWED"}})
	if err := app.Save(softDel); err != nil {
		t.Fatal(err)
	}

	casesCol, _ := app.FindCollectionByNameOrId("cases")
	caseRec := core.NewRecord(casesCol)
	caseRec.Set("status", "PUBLISHED")
	caseRec.Set("i18n", map[string]any{"en": map[string]any{"title": "Case SM", "review_status": "REVIEWED"}})
	if err := app.Save(caseRec); err != nil {
		t.Fatal(err)
	}

	newsCol, _ := app.FindCollectionByNameOrId("news")
	newsRec := core.NewRecord(newsCol)
	newsRec.Set("status", "PUBLISHED")
	newsRec.Set("i18n", map[string]any{"en": map[string]any{"title": "News SM", "review_status": "REVIEWED"}})
	if err := app.Save(newsRec); err != nil {
		t.Fatal(err)
	}

	h := buildTestServer(t, app)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/sitemap.xml", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 sitemap.xml, got %d: %s", rec.Code, rec.Body.String())
	}
	body := rec.Body.String()
	if !strings.Contains(rec.Header().Get("Content-Type"), "application/xml") {
		t.Fatalf("unexpected Content-Type: %q", rec.Header().Get("Content-Type"))
	}
	for _, must := range []string{
		`hreflang="zh-CN"`,
		`hreflang="x-default"`,
		"/en/products/" + active.Id + "/",
		"/zh/products/" + active.Id + "/",
		"/en/cases/" + caseRec.Id + "/",
		"/en/news/" + newsRec.Id + "/",
	} {
		if !strings.Contains(body, must) {
			t.Fatalf("sitemap.xml missing %q", must)
		}
	}
	for _, mustNot := range []string{
		"/products/" + draft.Id + "/",
		"/products/" + softDel.Id + "/",
	} {
		if strings.Contains(body, mustNot) {
			t.Fatalf("sitemap.xml leaked non-public URL %q", mustNot)
		}
	}

	etag := rec.Header().Get("ETag")
	if etag == "" {
		t.Fatalf("expected non-empty ETag header on sitemap.xml")
	}
	req304 := httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/sitemap.xml", nil)
	req304.Header.Set("If-None-Match", etag)
	rec304 := httptest.NewRecorder()
	h.ServeHTTP(rec304, req304)
	if rec304.Code != http.StatusNotModified {
		t.Fatalf("expected 304 Not Modified for matching ETag, got %d", rec304.Code)
	}

	reqGz := httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/sitemap.xml", nil)
	reqGz.Header.Set("Accept-Encoding", "gzip")
	recGz := httptest.NewRecorder()
	h.ServeHTTP(recGz, reqGz)
	gzEtag := recGz.Header().Get("ETag")
	if recGz.Code != http.StatusOK || recGz.Header().Get("Content-Encoding") != "gzip" || recGz.Body.Len() == 0 || !strings.HasSuffix(gzEtag, `-gz"`) {
		t.Fatalf("expected gzipped sitemap.xml with -gz ETag, got code=%d ce=%q etag=%q len=%d", recGz.Code, recGz.Header().Get("Content-Encoding"), gzEtag, recGz.Body.Len())
	}

	reqWild := httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/sitemap.xml", nil)
	reqWild.Header.Set("If-None-Match", "*")
	recWild := httptest.NewRecorder()
	h.ServeHTTP(recWild, reqWild)
	if recWild.Code != http.StatusNotModified {
		t.Fatalf("expected 304 for If-None-Match: *, got %d", recWild.Code)
	}

	reqQ0 := httptest.NewRequest(http.MethodGet, "/api/klearvoy/public/sitemap.xml", nil)
	reqQ0.Header.Set("Accept-Encoding", "gzip;q=0")
	recQ0 := httptest.NewRecorder()
	h.ServeHTTP(recQ0, reqQ0)
	if recQ0.Code != http.StatusOK || recQ0.Header().Get("Content-Encoding") != "" {
		t.Fatalf("expected uncompressed sitemap for gzip;q=0, got code=%d ce=%q", recQ0.Code, recQ0.Header().Get("Content-Encoding"))
	}
}
