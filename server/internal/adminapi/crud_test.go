package adminapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
	"klearvoy-server/internal/auth"
	"klearvoy-server/internal/i18n"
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
