package adminapi

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
	"klearvoy-server/internal/auth"
	"klearvoy-server/internal/i18n"
	"klearvoy-server/internal/media"
	"klearvoy-server/internal/workflow"
	_ "klearvoy-server/migrations"
)

func buildAdminTestMux(t *testing.T, app *tests.TestApp) (http.Handler, string) {
	t.Helper()
	i18n.RegisterHooks(app)
	auth.RegisterHooks(app)
	workflow.RegisterHooks(app)

	usersCol, _ := app.FindCollectionByNameOrId("users")
	admin := core.NewRecord(usersCol)
	admin.Set("email", "admin-crud@example.com")
	admin.Set("name", "Admin CRUD")
	admin.Set("role", "ADMIN")
	admin.Set("enabled", true)
	admin.SetPassword("AdminStrongPassword123!")
	if err := app.Save(admin); err != nil {
		t.Fatal(err)
	}
	token, err := admin.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}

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
	return mux, token
}

func doJSONReq(mux http.Handler, method, path, token string, body any) *httptest.ResponseRecorder {
	var rdr *bytes.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rdr = bytes.NewReader(b)
	} else {
		rdr = bytes.NewReader(nil)
	}
	req := httptest.NewRequest(method, path, rdr)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestAdminCRUDAndSecurity(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	mux, token := buildAdminTestMux(t, app)

	// Unauthenticated request rejected
	if r := doJSONReq(mux, http.MethodGet, "/api/klearvoy/admin/products", "", nil); r.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 unauth, got %d", r.Code)
	}

	// Create + update + list product with variants
	cr := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/products", token, map[string]any{
		"company_code": "KV-NEW-1",
		"status":       "ACTIVE",
		"i18n": map[string]any{
			"en": map[string]any{"name": "Pull Handle", "review_status": "REVIEWED"},
		},
		"variants": []map[string]any{
			{"size_text": "160mm", "length_mm": 160, "is_default": true},
		},
	})
	if cr.Code != http.StatusCreated {
		t.Fatalf("expected 201 create product, got %d: %s", cr.Code, cr.Body.String())
	}
	var createResp struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	_ = json.Unmarshal(cr.Body.Bytes(), &createResp)
	lr := doJSONReq(mux, http.MethodGet, "/api/klearvoy/admin/products", token, nil)
	if lr.Code != http.StatusOK || !strings.Contains(lr.Body.String(), "KV-NEW-1") {
		t.Fatalf("expected created product in list, got %d: %s", lr.Code, lr.Body.String())
	}

	// Settings secret masking must NOT overwrite stored API key with "***"
	setCol, _ := app.FindCollectionByNameOrId("system_settings")
	keyRec, _ := app.FindFirstRecordByData(setCol, "key", "TRANSLATION_API_KEY")
	keyRec.Set("value", "sk-real-secret-value")
	_ = app.Save(keyRec)

	sr := doJSONReq(mux, http.MethodGet, "/api/klearvoy/admin/settings", token, nil)
	if sr.Code != http.StatusOK || strings.Contains(sr.Body.String(), "sk-real-secret-value") || !strings.Contains(sr.Body.String(), `"***"`) {
		t.Fatalf("settings must mask API key, got %d: %s", sr.Code, sr.Body.String())
	}
	_ = doJSONReq(mux, http.MethodPut, "/api/klearvoy/admin/settings", token, map[string]any{
		"items": []map[string]string{{"key": "TRANSLATION_API_KEY", "value": "***"}},
	})
	reloadedKey, _ := app.FindFirstRecordByData(setCol, "key", "TRANSLATION_API_KEY")
	if reloadedKey.GetString("value") != "sk-real-secret-value" {
		t.Fatalf("masked placeholder clobbered secret key: %q", reloadedKey.GetString("value"))
	}

	// Contact optimistic concurrency 409
	cCol, _ := app.FindCollectionByNameOrId("contacts")
	contact := core.NewRecord(cCol)
	contact.Set("name", "Bob")
	contact.Set("email", "bob@example.com")
	contact.Set("message", "Need pricing for 1000 handles")
	contact.Set("status", "NEW")
	_ = app.Save(contact)
	conflict := doJSONReq(mux, http.MethodPatch, "/api/klearvoy/admin/contacts/"+contact.Id, token, map[string]any{
		"status":           "PROCESSING",
		"expected_updated": "2020-01-01 00:00:00.000Z",
	})
	if conflict.Code != http.StatusConflict {
		t.Fatalf("expected 409 on stale expected_updated, got %d: %s", conflict.Code, conflict.Body.String())
	}

	// Last admin protection returns 400 LAST_ADMIN_PROTECTED
	users, _ := app.FindRecordsByFilter("users", "email = 'admin-crud@example.com'", "", 1, 0)
	del := doJSONReq(mux, http.MethodDelete, "/api/klearvoy/admin/users/"+users[0].Id, token, nil)
	if del.Code != http.StatusBadRequest || !strings.Contains(del.Body.String(), "LAST_ADMIN_PROTECTED") {
		t.Fatalf("expected 400 LAST_ADMIN_PROTECTED, got %d: %s", del.Code, del.Body.String())
	}
}

func TestAdminParityEndpoints(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	media.RegisterHooks(app)
	mux, token := buildAdminTestMux(t, app)

	// Dict reference protection on DELETE
	dCol, _ := app.FindCollectionByNameOrId("dictionaries")
	mat := core.NewRecord(dCol)
	mat.Set("type", "material")
	mat.Set("code", "REF_MAT")
	mat.Set("i18n", map[string]any{"en": map[string]any{"name": "Ref Mat", "review_status": "REVIEWED"}})
	_ = app.Save(mat)

	pCol, _ := app.FindCollectionByNameOrId("products")
	prod := core.NewRecord(pCol)
	prod.Set("company_code", "KV-PARITY-1")
	prod.Set("materials", []string{mat.Id})
	prod.Set("status", "DRAFT")
	prod.Set("i18n", map[string]any{"en": map[string]any{"name": "Parity Handle", "review_status": "REVIEWED"}})
	_ = app.Save(prod)

	refDel := doJSONReq(mux, http.MethodDelete, "/api/klearvoy/admin/dictionaries/"+mat.Id, token, nil)
	if refDel.Code != http.StatusConflict {
		t.Fatalf("expected 409 when deleting referenced dict, got %d: %s", refDel.Code, refDel.Body.String())
	}

	// Product batch-status
	bs := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/products/batch-status", token, map[string]any{
		"ids":    []string{prod.Id},
		"status": "ACTIVE",
	})
	if bs.Code != http.StatusOK || !strings.Contains(bs.Body.String(), `"updated":1`) {
		t.Fatalf("expected batch-status 200 updated=1, got %d: %s", bs.Code, bs.Body.String())
	}

	// Product image upload -> WebP -> reorder/delete
	img := image.NewRGBA(image.Rect(0, 0, 120, 80))
	for y := 0; y < 80; y++ {
		for x := 0; x < 120; x++ {
			img.SetRGBA(x, y, color.RGBA{R: 80, G: 130, B: 110, A: 255})
		}
	}
	var imgBuf bytes.Buffer
	_ = jpeg.Encode(&imgBuf, img, &jpeg.Options{Quality: 85})
	var mp bytes.Buffer
	mw := multipart.NewWriter(&mp)
	fw, _ := mw.CreateFormFile("images", "cover.jpg")
	_, _ = fw.Write(imgBuf.Bytes())
	_ = mw.Close()

	upReq := httptest.NewRequest(http.MethodPost, "/api/klearvoy/admin/products/"+prod.Id+"/images", &mp)
	upReq.Header.Set("Content-Type", mw.FormDataContentType())
	upReq.Header.Set("Authorization", "Bearer "+token)
	upRec := httptest.NewRecorder()
	mux.ServeHTTP(upRec, upReq)
	if upRec.Code != http.StatusOK || !strings.Contains(upRec.Body.String(), ".webp") {
		t.Fatalf("expected 200 webp image upload, got %d: %s", upRec.Code, upRec.Body.String())
	}
	var upResp struct {
		Data struct {
			Images []string `json:"images"`
		} `json:"data"`
	}
	_ = json.Unmarshal(upRec.Body.Bytes(), &upResp)
	if len(upResp.Data.Images) != 1 {
		t.Fatalf("expected 1 uploaded image, got %v", upResp.Data.Images)
	}

	ord := doJSONReq(mux, http.MethodPatch, "/api/klearvoy/admin/products/"+prod.Id+"/images/order", token, map[string]any{
		"cover_kind": "pb",
		"cover_key":  upResp.Data.Images[0],
	})
	if ord.Code != http.StatusOK {
		t.Fatalf("expected 200 image reorder, got %d: %s", ord.Code, ord.Body.String())
	}
	delImg := doJSONReq(mux, http.MethodDelete, "/api/klearvoy/admin/products/"+prod.Id+"/images", token, map[string]any{
		"kind": "pb",
		"name": upResp.Data.Images[0],
	})
	if delImg.Code != http.StatusOK {
		t.Fatalf("expected 200 image delete, got %d: %s", delImg.Code, delImg.Body.String())
	}

	// Contact batch-status + delete
	cCol, _ := app.FindCollectionByNameOrId("contacts")
	c1 := core.NewRecord(cCol)
	c1.Set("name", "Alice")
	c1.Set("email", "alice@example.com")
	c1.Set("message", "Hello inquiry test")
	c1.Set("status", "NEW")
	_ = app.Save(c1)
	if r := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/contacts/batch-status", token, map[string]any{"ids": []string{c1.Id}, "status": "REPLIED"}); r.Code != http.StatusOK {
		t.Fatalf("expected 200 contact batch-status, got %d", r.Code)
	}
	if r := doJSONReq(mux, http.MethodDelete, "/api/klearvoy/admin/contacts/"+c1.Id, token, nil); r.Code != http.StatusOK {
		t.Fatalf("expected 200 contact delete, got %d", r.Code)
	}

	// Translations uncapped pagination (>100 products)
	for i := 0; i < 105; i++ {
		p := core.NewRecord(pCol)
		p.Set("company_code", fmt.Sprintf("KV-TR-%03d", i))
		p.Set("status", "ACTIVE")
		p.Set("i18n", map[string]any{"en": map[string]any{"name": "Item", "review_status": "REVIEWED"}})
		_ = app.Save(p)
	}
	trRec := doJSONReq(mux, http.MethodGet, "/api/klearvoy/admin/translations/products?size=50&page=1", token, nil)
	var trResp struct {
		Data struct {
			Total      int `json:"total"`
			TotalPages int `json:"total_pages"`
			Items      []any `json:"items"`
		} `json:"data"`
	}
	_ = json.Unmarshal(trRec.Body.Bytes(), &trResp)
	if trResp.Data.Total < 106 || len(trResp.Data.Items) != 50 || trResp.Data.TotalPages < 3 {
		t.Fatalf("expected uncapped paginated translations (>=106 total, 50/page), got %+v", trResp.Data)
	}

	// Dashboard includes trends & monthly deltas
	dash := doJSONReq(mux, http.MethodGet, "/api/klearvoy/admin/dashboard/summary", token, nil)
	if dash.Code != http.StatusOK || !strings.Contains(dash.Body.String(), `"trends"`) || !strings.Contains(dash.Body.String(), `"products_this_month"`) {
		t.Fatalf("expected dashboard trends & deltas, got %d: %s", dash.Code, dash.Body.String())
	}
}
