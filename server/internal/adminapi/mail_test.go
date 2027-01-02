package adminapi

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"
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

func TestAdminMailOutboxListAndRetry(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	mux, token := buildAdminTestMux(t, app)

	col, err := app.FindCollectionByNameOrId("email_outbox")
	if err != nil {
		t.Fatal(err)
	}
	seed := func(key, status, lastErr string, attempts int) *core.Record {
		r := core.NewRecord(col)
		r.Set("dedupe_key", key)
		r.Set("kind", "USER_APPROVED")
		r.Set("recipient", key+"@example.com")
		r.Set("subject", "Test "+key)
		r.Set("body", "Body")
		r.Set("status", status)
		r.Set("attempts", attempts)
		r.Set("last_error", lastErr)
		if err := app.Save(r); err != nil {
			t.Fatal(err)
		}
		return r
	}
	f1 := seed("fail-1", "FAILED", "smtp timeout", 5)
	f2 := seed("fail-2", "FAILED", "auth failed", 3)
	sent := seed("sent-1", "SENT", "", 1)

	// Invalid status filter rejected
	if r := doJSONReq(mux, http.MethodGet, "/api/klearvoy/admin/mail/outbox?status=BAD", token, nil); r.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 invalid status filter, got %d", r.Code)
	}

	// List FAILED returns 2 items
	listRec := doJSONReq(mux, http.MethodGet, "/api/klearvoy/admin/mail/outbox?status=FAILED", token, nil)
	if listRec.Code != http.StatusOK {
		t.Fatalf("expected 200 list outbox, got %d: %s", listRec.Code, listRec.Body.String())
	}
	var listResp struct {
		Data struct {
			Total  int            `json:"total"`
			Counts map[string]int `json:"counts"`
		} `json:"data"`
	}
	if err := json.Unmarshal(listRec.Body.Bytes(), &listResp); err != nil {
		t.Fatal(err)
	}
	if listResp.Data.Total != 2 || listResp.Data.Counts["failed"] != 2 || listResp.Data.Counts["sent"] != 1 {
		t.Fatalf("unexpected outbox list payload: %+v", listResp.Data)
	}

	// Retrying SENT must fail with 400
	if r := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/mail/outbox/"+sent.Id+"/retry", token, nil); r.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 retrying SENT mail, got %d: %s", r.Code, r.Body.String())
	}

	// Single retry resets FAILED -> PENDING, attempts=0, last_error=""
	if r := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/mail/outbox/"+f1.Id+"/retry", token, nil); r.Code != http.StatusOK {
		t.Fatalf("expected 200 retrying failed mail, got %d: %s", r.Code, r.Body.String())
	}
	reloaded, _ := app.FindRecordById("email_outbox", f1.Id)
	if reloaded.GetString("status") != "PENDING" || reloaded.GetInt("attempts") != 0 || reloaded.GetString("last_error") != "" {
		t.Fatalf("expected f1 reset to PENDING/0/empty, got status=%s attempts=%d err=%q",
			reloaded.GetString("status"), reloaded.GetInt("attempts"), reloaded.GetString("last_error"))
	}

	// Batch retry-failed retries remaining failed row (f2 only)
	bulkRec := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/mail/outbox/retry-failed", token, nil)
	if bulkRec.Code != http.StatusOK {
		t.Fatalf("expected 200 retry-failed, got %d: %s", bulkRec.Code, bulkRec.Body.String())
	}
	var bulkResp struct {
		Data struct {
			Retried int `json:"retried"`
		} `json:"data"`
	}
	_ = json.Unmarshal(bulkRec.Body.Bytes(), &bulkResp)
	if bulkResp.Data.Retried != 1 {
		t.Fatalf("expected retried=1, got %+v", bulkResp.Data)
	}
	f2Reload, _ := app.FindRecordById("email_outbox", f2.Id)
	if f2Reload.GetString("status") != "PENDING" || f2Reload.GetInt("attempts") != 0 {
		t.Fatalf("expected f2 reset to PENDING/0, got status=%s attempts=%d", f2Reload.GetString("status"), f2Reload.GetInt("attempts"))
	}
}
