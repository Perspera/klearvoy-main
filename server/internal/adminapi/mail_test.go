package adminapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/tests"
)

func TestAdminMailConfigAndMasking(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	mux, token := buildAdminTestMux(t, app)

	// Unauthenticated request rejected
	if r := doJSONReq(mux, http.MethodGet, "/api/klearvoy/admin/mail", "", nil); r.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 unauth, got %d", r.Code)
	}

	// Reject invalid host and port
	badHost := doJSONReq(mux, http.MethodPut, "/api/klearvoy/admin/mail", token, map[string]any{
		"smtp_enabled":   true,
		"host":           "https://smtp.example.com/path",
		"port":           587,
		"sender_address": "no-reply@example.com",
	})
	if badHost.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid host, got %d: %s", badHost.Code, badHost.Body.String())
	}
	badPort := doJSONReq(mux, http.MethodPut, "/api/klearvoy/admin/mail", token, map[string]any{
		"host": "smtp.example.com",
		"port": 99999,
	})
	if badPort.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid port, got %d", badPort.Code)
	}

	// Test send while disabled returns 400 SMTP_NOT_CONFIGURED
	testOff := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/mail/test", token, map[string]any{
		"to": "buyer@example.com",
	})
	if testOff.Code != http.StatusBadRequest || !strings.Contains(testOff.Body.String(), "SMTP_NOT_CONFIGURED") {
		t.Fatalf("expected 400 SMTP_NOT_CONFIGURED, got %d: %s", testOff.Code, testOff.Body.String())
	}

	// Test invalid recipient email rejected
	testBad := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/mail/test", token, map[string]any{
		"to": "not-an-email",
	})
	if testBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid test email, got %d", testBad.Code)
	}

	// Save valid SMTP config with password
	save := doJSONReq(mux, http.MethodPut, "/api/klearvoy/admin/mail", token, map[string]any{
		"smtp_enabled":     true,
		"host":             "smtp.example.com",
		"port":             465,
		"username":         "mailer@example.com",
		"password":         "TopSecretSmtpPass!",
		"tls":              true,
		"sender_name":      "Klearvoy Mailer",
		"sender_address":   "no-reply@example.com",
		"mail_enabled":     true,
		"admin_recipients": "admin1@example.com, admin2@example.com",
	})
	if save.Code != http.StatusOK {
		t.Fatalf("expected 200 save mail config, got %d: %s", save.Code, save.Body.String())
	}

	// GET masks password as "***" and exposes outbox counts
	getRec := doJSONReq(mux, http.MethodGet, "/api/klearvoy/admin/mail", token, nil)
	if getRec.Code != http.StatusOK {
		t.Fatalf("expected 200 get mail config, got %d", getRec.Code)
	}
	if strings.Contains(getRec.Body.String(), "TopSecretSmtpPass!") {
		t.Fatalf("plaintext SMTP password leaked in GET response: %s", getRec.Body.String())
	}
	var resp struct {
		Data struct {
			SMTP struct {
				Enabled     bool   `json:"enabled"`
				Host        string `json:"host"`
				Port        int    `json:"port"`
				HasPassword bool   `json:"has_password"`
				Password    string `json:"password"`
			} `json:"smtp"`
			MailEnabled     bool           `json:"mail_enabled"`
			AdminRecipients string         `json:"admin_recipients"`
			Outbox          map[string]int `json:"outbox"`
		} `json:"data"`
	}
	if err := json.Unmarshal(getRec.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if !resp.Data.SMTP.Enabled || resp.Data.SMTP.Host != "smtp.example.com" || resp.Data.SMTP.Port != 465 ||
		!resp.Data.SMTP.HasPassword || resp.Data.SMTP.Password != "***" || !resp.Data.MailEnabled {
		t.Fatalf("unexpected mail GET payload: %+v", resp.Data)
	}

	// Updating with "***" preserves existing password
	keep := doJSONReq(mux, http.MethodPut, "/api/klearvoy/admin/mail", token, map[string]any{
		"smtp_enabled":     true,
		"host":             "smtp.example.com",
		"port":             587,
		"username":         "mailer@example.com",
		"password":         "***",
		"tls":              true,
		"sender_address":   "no-reply@example.com",
		"mail_enabled":     true,
		"admin_recipients": "admin1@example.com",
	})
	if keep.Code != http.StatusOK {
		t.Fatalf("expected 200 keep password, got %d: %s", keep.Code, keep.Body.String())
	}
	if app.Settings().SMTP.Password != "TopSecretSmtpPass!" {
		t.Fatalf("expected password preserved on '***', got %q", app.Settings().SMTP.Password)
	}

	// Explicit clear_password clears it
	clr := doJSONReq(mux, http.MethodPut, "/api/klearvoy/admin/mail", token, map[string]any{
		"smtp_enabled":   false,
		"host":           "smtp.example.com",
		"port":           587,
		"clear_password": true,
	})
	if clr.Code != http.StatusOK {
		t.Fatalf("expected 200 clear password, got %d: %s", clr.Code, clr.Body.String())
	}
	if app.Settings().SMTP.Password != "" {
		t.Fatalf("expected cleared password, got %q", app.Settings().SMTP.Password)
	}
}

func TestAdminPublishTokenFallbackAndDebounce(t *testing.T) {
	t.Setenv("GITHUB_TOKEN", "")
	t.Setenv("PUBLIC_SITE_URL", "https://v2.klearvoy.com")

	publishMu.Lock()
	lastPublishReq = time.Time{}
	publishMu.Unlock()
	defer func() {
		publishMu.Lock()
		lastPublishReq = time.Time{}
		publishMu.Unlock()
	}()

	var gotPath, gotAuth string
	var gotBody map[string]any
	mockGH := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotAuth = r.Header.Get("Authorization")
		_ = json.NewDecoder(r.Body).Decode(&gotBody)
		w.WriteHeader(http.StatusNoContent)
	}))
	defer mockGH.Close()

	prevBase := githubAPIBase
	githubAPIBase = mockGH.URL
	defer func() { githubAPIBase = prevBase }()

	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	mux, token := buildAdminTestMux(t, app)

	// Missing token returns 503 WITHOUT tripping 60s debounce
	r1 := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/publish", token, nil)
	if r1.Code != http.StatusServiceUnavailable || !strings.Contains(r1.Body.String(), "PUBLISH_NOT_CONFIGURED") {
		t.Fatalf("expected 503 PUBLISH_NOT_CONFIGURED, got %d: %s", r1.Code, r1.Body.String())
	}

	// Store PAT in system_settings via PUT /settings
	putSet := doJSONReq(mux, http.MethodPut, "/api/klearvoy/admin/settings", token, map[string]any{
		"items": []map[string]string{
			{"key": "GITHUB_PUBLISH_TOKEN", "value": "github_pat_test_12345"},
		},
	})
	if putSet.Code != http.StatusOK {
		t.Fatalf("expected 200 saving publish token, got %d: %s", putSet.Code, putSet.Body.String())
	}

	// GET /settings must mask GITHUB_PUBLISH_TOKEN
	getSet := doJSONReq(mux, http.MethodGet, "/api/klearvoy/admin/settings", token, nil)
	if strings.Contains(getSet.Body.String(), "github_pat_test_12345") {
		t.Fatalf("GITHUB_PUBLISH_TOKEN leaked in settings response")
	}

	// Publish now succeeds immediately (debounce was NOT tripped by 503)
	r2 := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/publish", token, nil)
	if r2.Code != http.StatusOK || !strings.Contains(r2.Body.String(), `"triggered":true`) {
		t.Fatalf("expected 200 triggered=true, got %d: %s", r2.Code, r2.Body.String())
	}
	if gotPath != "/repos/Perspera/klearvoy-main/actions/workflows/publish-web.yml/dispatches" {
		t.Fatalf("unexpected GitHub dispatch path: %s", gotPath)
	}
	if gotAuth != "Bearer github_pat_test_12345" {
		t.Fatalf("unexpected Authorization header: %s", gotAuth)
	}
	inputs, _ := gotBody["inputs"].(map[string]any)
	if gotBody["ref"] != "main" || inputs["api_base"] != "https://v2.klearvoy.com" {
		t.Fatalf("unexpected dispatch payload: %+v", gotBody)
	}

	// Immediate second publish returns debounced=true
	r3 := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/publish", token, nil)
	if r3.Code != http.StatusOK || !strings.Contains(r3.Body.String(), `"debounced":true`) {
		t.Fatalf("expected 200 debounced=true, got %d: %s", r3.Code, r3.Body.String())
	}
}
