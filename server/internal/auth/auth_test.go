package auth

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
	"golang.org/x/crypto/bcrypt"
	_ "klearvoy-server/migrations"
)

func buildAuthMux(t *testing.T, app *tests.TestApp) http.Handler {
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

func TestLoginCookieNoBodyTokenAndSpringBcrypt(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	RegisterHooks(app)

	usersCol, _ := app.FindCollectionByNameOrId("users")
	u := core.NewRecord(usersCol)
	u.Set("email", "buyer@example.com")
	u.Set("name", "Legacy Buyer")
	u.Set("role", "USER")
	u.Set("enabled", true)
	u.SetPassword("temporary-init-pass-123")
	if err := app.Save(u); err != nil {
		t.Fatal(err)
	}

	// Simulate Spring Security $2a$ bcrypt hash written directly into DB
	legacyHashBytes, err := bcrypt.GenerateFromPassword([]byte("LegacySecretPass#2026"), bcrypt.DefaultCost)
	if err != nil {
		t.Fatal(err)
	}
	legacyHash := strings.Replace(string(legacyHashBytes), "$2b$", "$2a$", 1)
	if _, err := app.DB().NewQuery("UPDATE users SET password = {:pw} WHERE id = {:id}").
		Bind(map[string]any{"pw": legacyHash, "id": u.Id}).Execute(); err != nil {
		t.Fatal(err)
	}

	mux := buildAuthMux(t, app)
	payload, _ := json.Marshal(map[string]string{
		"email":    "buyer@example.com",
		"password": "LegacySecretPass#2026",
	})
	req := httptest.NewRequest(http.MethodPost, "/api/klearvoy/auth/login", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 login with legacy $2a$ hash, got %d: %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(strings.ToLower(rec.Body.String()), "accesstoken") {
		t.Fatalf("accessToken MUST NOT appear in login JSON body: %s", rec.Body.String())
	}

	var authCookie *http.Cookie
	for _, c := range rec.Result().Cookies() {
		if c.Name == AuthCookieName {
			authCookie = c
		}
	}
	if authCookie == nil || !authCookie.HttpOnly || authCookie.SameSite != http.SameSiteLaxMode {
		t.Fatalf("expected HttpOnly SameSite=Lax cookie, got %+v", authCookie)
	}

	// /me succeeds with cookie
	meReq := httptest.NewRequest(http.MethodGet, "/api/klearvoy/auth/me", nil)
	meReq.AddCookie(authCookie)
	meRec := httptest.NewRecorder()
	mux.ServeHTTP(meRec, meReq)
	if meRec.Code != http.StatusOK {
		t.Fatalf("expected /me 200, got %d: %s", meRec.Code, meRec.Body.String())
	}

	// Logout refreshes tokenKey so old cookie immediately becomes invalid
	loReq := httptest.NewRequest(http.MethodPost, "/api/klearvoy/auth/logout", nil)
	loReq.Host = "www.klearvoy.com"
	loReq.Header.Set("Origin", "https://www.klearvoy.com")
	loReq.AddCookie(authCookie)
	loRec := httptest.NewRecorder()
	mux.ServeHTTP(loRec, loReq)
	if loRec.Code != http.StatusOK {
		t.Fatalf("expected logout 200, got %d", loRec.Code)
	}

	meAfter := httptest.NewRecorder()
	meAfterReq := httptest.NewRequest(http.MethodGet, "/api/klearvoy/auth/me", nil)
	meAfterReq.AddCookie(authCookie)
	mux.ServeHTTP(meAfter, meAfterReq)
	if meAfter.Code != http.StatusUnauthorized {
		t.Fatalf("expected old cookie to be revoked (401) after logout, got %d", meAfter.Code)
	}

	// Idempotent logout without cookie still returns 200
	loEmpty := httptest.NewRecorder()
	mux.ServeHTTP(loEmpty, httptest.NewRequest(http.MethodPost, "/api/klearvoy/auth/logout", nil))
	if loEmpty.Code != http.StatusOK {
		t.Fatalf("expected idempotent logout 200 without cookie, got %d", loEmpty.Code)
	}
}

func TestLastAdminProtection(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	RegisterHooks(app)

	usersCol, _ := app.FindCollectionByNameOrId("users")
	admin := core.NewRecord(usersCol)
	admin.Set("email", "sole-admin@example.com")
	admin.Set("name", "Sole Admin")
	admin.Set("role", "ADMIN")
	admin.Set("enabled", true)
	admin.SetPassword("SuperSecretAdminPass123")
	if err := app.Save(admin); err != nil {
		t.Fatal(err)
	}

	// Cannot disable last admin
	admin.Set("enabled", false)
	if err := app.Save(admin); err == nil || !strings.Contains(err.Error(), "LAST_ADMIN_PROTECTED") {
		t.Fatalf("expected LAST_ADMIN_PROTECTED on disable, got %v", err)
	}

	// Cannot demote last admin
	admin.Set("enabled", true)
	admin.Set("role", "USER")
	if err := app.Save(admin); err == nil || !strings.Contains(err.Error(), "LAST_ADMIN_PROTECTED") {
		t.Fatalf("expected LAST_ADMIN_PROTECTED on demote, got %v", err)
	}

	// Cannot delete last admin
	reloaded, _ := app.FindRecordById("users", admin.Id)
	if err := app.Delete(reloaded); err == nil || !strings.Contains(err.Error(), "LAST_ADMIN_PROTECTED") {
		t.Fatalf("expected LAST_ADMIN_PROTECTED on delete, got %v", err)
	}

	// Adding a second enabled admin allows demoting the first
	admin2 := core.NewRecord(usersCol)
	admin2.Set("email", "second-admin@example.com")
	admin2.Set("name", "Second Admin")
	admin2.Set("role", "ADMIN")
	admin2.Set("enabled", true)
	admin2.SetPassword("SuperSecretAdminPass456")
	if err := app.Save(admin2); err != nil {
		t.Fatal(err)
	}

	reloaded.Set("enabled", false)
	if err := app.Save(reloaded); err != nil {
		t.Fatalf("expected disabling first admin to succeed when second exists, got %v", err)
	}
}

func TestSuperuserLoginMeAndLogout(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	RegisterHooks(app)

	superCol, err := app.FindCollectionByNameOrId(core.CollectionNameSuperusers)
	if err != nil {
		t.Fatal(err)
	}
	su := core.NewRecord(superCol)
	su.Set("email", "super@example.com")
	su.SetPassword("SuperSecretPass#2026")
	if err := app.Save(su); err != nil {
		t.Fatal(err)
	}

	mux := buildAuthMux(t, app)
	payload, _ := json.Marshal(map[string]string{
		"email":    "super@example.com",
		"password": "SuperSecretPass#2026",
	})
	req := httptest.NewRequest(http.MethodPost, "/api/klearvoy/auth/login", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 login for superuser, got %d: %s", rec.Code, rec.Body.String())
	}
	if strings.Contains(strings.ToLower(rec.Body.String()), "accesstoken") {
		t.Fatalf("accessToken MUST NOT appear in login JSON body: %s", rec.Body.String())
	}
	var loginResp struct {
		Data struct {
			User struct {
				Role string `json:"role"`
			} `json:"user"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &loginResp); err != nil {
		t.Fatalf("failed to decode login response: %v", err)
	}
	if loginResp.Data.User.Role != "ADMIN" {
		t.Fatalf("expected superuser role ADMIN, got %q (body: %s)", loginResp.Data.User.Role, rec.Body.String())
	}

	var authCookie *http.Cookie
	for _, c := range rec.Result().Cookies() {
		if c.Name == AuthCookieName {
			authCookie = c
		}
	}
	if authCookie == nil || !authCookie.HttpOnly || authCookie.SameSite != http.SameSiteLaxMode {
		t.Fatalf("expected HttpOnly SameSite=Lax cookie, got %+v", authCookie)
	}

	// /me succeeds with superuser cookie
	meReq := httptest.NewRequest(http.MethodGet, "/api/klearvoy/auth/me", nil)
	meReq.AddCookie(authCookie)
	meRec := httptest.NewRecorder()
	mux.ServeHTTP(meRec, meReq)
	if meRec.Code != http.StatusOK {
		t.Fatalf("expected /me 200 for superuser, got %d: %s", meRec.Code, meRec.Body.String())
	}
	var meResp struct {
		Data struct {
			User struct {
				Role string `json:"role"`
			} `json:"user"`
		} `json:"data"`
	}
	if err := json.Unmarshal(meRec.Body.Bytes(), &meResp); err != nil {
		t.Fatalf("failed to decode /me response: %v", err)
	}
	if meResp.Data.User.Role != "ADMIN" {
		t.Fatalf("expected /me role ADMIN, got %q", meResp.Data.User.Role)
	}

	// Logout refreshes superuser tokenKey so old cookie immediately becomes invalid
	loReq := httptest.NewRequest(http.MethodPost, "/api/klearvoy/auth/logout", nil)
	loReq.Host = "www.klearvoy.com"
	loReq.Header.Set("Origin", "https://www.klearvoy.com")
	loReq.AddCookie(authCookie)
	loRec := httptest.NewRecorder()
	mux.ServeHTTP(loRec, loReq)
	if loRec.Code != http.StatusOK {
		t.Fatalf("expected superuser logout 200, got %d", loRec.Code)
	}

	meAfter := httptest.NewRecorder()
	meAfterReq := httptest.NewRequest(http.MethodGet, "/api/klearvoy/auth/me", nil)
	meAfterReq.AddCookie(authCookie)
	mux.ServeHTTP(meAfter, meAfterReq)
	if meAfter.Code != http.StatusUnauthorized {
		t.Fatalf("expected old superuser cookie to be revoked (401) after logout, got %d", meAfter.Code)
	}
}

func TestCookieCSRFProtection(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	RegisterHooks(app)

	usersCol, _ := app.FindCollectionByNameOrId("users")
	admin := core.NewRecord(usersCol)
	admin.Set("email", "csrf-admin@example.com")
	admin.Set("name", "CSRF Admin")
	admin.Set("role", "ADMIN")
	admin.Set("enabled", true)
	admin.SetPassword("StrongPass#2026")
	if err := app.Save(admin); err != nil {
		t.Fatal(err)
	}
	token, err := admin.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	authCookie := &http.Cookie{Name: AuthCookieName, Value: token, Path: "/"}

	router, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	se := &core.ServeEvent{App: app, Router: router}
	RegisterRoutes(app, se)
	se.Router.POST("/api/klearvoy/admin/csrf-probe", func(e *core.RequestEvent) error {
		return e.JSON(http.StatusOK, map[string]any{"ok": true})
	}).BindFunc(RequireAdmin(app))
	mux, err := router.BuildMux()
	if err != nil {
		t.Fatal(err)
	}

	assertBlocked := func(name, path string, mutate func(r *http.Request)) {
		t.Helper()
		req := httptest.NewRequest(http.MethodPost, path, nil)
		req.Host = "www.klearvoy.com"
		req.AddCookie(authCookie)
		mutate(req)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden || !strings.Contains(rec.Body.String(), "CSRF_BLOCKED") {
			t.Fatalf("%s: expected 403 CSRF_BLOCKED, got %d: %s", name, rec.Code, rec.Body.String())
		}
	}

	// Cross-site logout blocked
	assertBlocked("evil origin", "/api/klearvoy/auth/logout", func(r *http.Request) {
		r.Header.Set("Origin", "https://evil.com")
	})
	assertBlocked("null origin", "/api/klearvoy/auth/logout", func(r *http.Request) {
		r.Header.Set("Origin", "null")
	})
	assertBlocked("sec-fetch cross-site", "/api/klearvoy/auth/logout", func(r *http.Request) {
		r.Header.Set("Sec-Fetch-Site", "cross-site")
	})
	assertBlocked("sec-fetch same-site", "/api/klearvoy/auth/logout", func(r *http.Request) {
		r.Header.Set("Sec-Fetch-Site", "same-site")
	})
	assertBlocked("evil referer", "/api/klearvoy/auth/logout", func(r *http.Request) {
		r.Header.Set("Referer", "https://evil.com/form")
	})
	assertBlocked("admin probe cross-site", "/api/klearvoy/admin/csrf-probe", func(r *http.Request) {
		r.Header.Set("Origin", "https://evil.com")
	})
	assertBlocked("https downgrade origin", "/api/klearvoy/admin/csrf-probe", func(r *http.Request) {
		r.Header.Set("X-Forwarded-Proto", "https")
		r.Header.Set("Origin", "http://www.klearvoy.com")
	})
	assertBlocked("missing origin headers fail-closed", "/api/klearvoy/admin/csrf-probe", func(r *http.Request) {
		// intentionally omit Origin, Referer, and Sec-Fetch-Site
	})

	// Dummy Bearer header MUST win precedence over cookie (so cannot bypass CSRF and fall back to cookie)
	dummyReq := httptest.NewRequest(http.MethodPost, "/api/klearvoy/admin/csrf-probe", nil)
	dummyReq.Host = "www.klearvoy.com"
	dummyReq.AddCookie(authCookie)
	dummyReq.Header.Set("Authorization", "Bearer invalid-dummy-token")
	dummyRec := httptest.NewRecorder()
	mux.ServeHTTP(dummyRec, dummyReq)
	if dummyRec.Code != http.StatusUnauthorized {
		t.Fatalf("dummy Bearer + valid cookie must be rejected 401, got %d: %s", dummyRec.Code, dummyRec.Body.String())
	}

	// Optional /auth/me returns 200 {authenticated: false} for anonymous callers
	optReq := httptest.NewRequest(http.MethodGet, "/api/klearvoy/auth/me?optional=1", nil)
	optRec := httptest.NewRecorder()
	mux.ServeHTTP(optRec, optReq)
	if optRec.Code != http.StatusOK || !strings.Contains(optRec.Body.String(), `"authenticated":false`) {
		t.Fatalf("expected 200 authenticated:false on /auth/me?optional=1, got %d: %s", optRec.Code, optRec.Body.String())
	}

	// Safe GET /auth/me allowed even with cross-site Sec-Fetch-Site
	getReq := httptest.NewRequest(http.MethodGet, "/api/klearvoy/auth/me", nil)
	getReq.Host = "www.klearvoy.com"
	getReq.AddCookie(authCookie)
	getReq.Header.Set("Sec-Fetch-Site", "cross-site")
	getRec := httptest.NewRecorder()
	mux.ServeHTTP(getRec, getReq)
	if getRec.Code != http.StatusOK {
		t.Fatalf("safe GET /auth/me should be allowed, got %d: %s", getRec.Code, getRec.Body.String())
	}

	// Same-origin admin probe allowed
	okAdminReq := httptest.NewRequest(http.MethodPost, "/api/klearvoy/admin/csrf-probe", nil)
	okAdminReq.Host = "www.klearvoy.com"
	okAdminReq.AddCookie(authCookie)
	okAdminReq.Header.Set("Origin", "https://www.klearvoy.com")
	okAdminReq.Header.Set("Sec-Fetch-Site", "same-origin")
	okAdminRec := httptest.NewRecorder()
	mux.ServeHTTP(okAdminRec, okAdminReq)
	if okAdminRec.Code != http.StatusOK {
		t.Fatalf("same-origin admin POST should succeed, got %d: %s", okAdminRec.Code, okAdminRec.Body.String())
	}

	// Same-origin logout allowed
	okLoReq := httptest.NewRequest(http.MethodPost, "/api/klearvoy/auth/logout", nil)
	okLoReq.Host = "www.klearvoy.com"
	okLoReq.AddCookie(authCookie)
	okLoReq.Header.Set("Origin", "https://www.klearvoy.com")
	okLoReq.Header.Set("Sec-Fetch-Site", "same-origin")
	okLoRec := httptest.NewRecorder()
	mux.ServeHTTP(okLoRec, okLoReq)
	if okLoRec.Code != http.StatusOK {
		t.Fatalf("same-origin logout should succeed, got %d: %s", okLoRec.Code, okLoRec.Body.String())
	}
}
