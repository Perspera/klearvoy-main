package adminapi

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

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
