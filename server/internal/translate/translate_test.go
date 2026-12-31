package translate

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
	"klearvoy-server/internal/i18n"
	_ "klearvoy-server/migrations"
)

func TestSSRFGuard(t *testing.T) {
	ctx := context.Background()

	// Block HTTP scheme
	if _, err := ValidateBaseURL(ctx, "http://api.openai.com/v1", func(context.Context, string) ([]net.IP, error) {
		return []net.IP{net.ParseIP("104.18.7.192")}, nil
	}); !errors.Is(err, ErrSSRFBlocked) {
		t.Fatalf("expected http:// to be blocked, got %v", err)
	}

	// Block private, loopback, link-local, IPv6 loopback, ULA
	blockedIPs := []string{
		"127.0.0.1",
		"10.0.0.5",
		"172.16.0.10",
		"192.168.1.2",
		"169.254.169.254",
		"100.64.0.1",
		"::1",
		"fc00::1",
		"fe80::1",
	}
	for _, rawIP := range blockedIPs {
		ip := net.ParseIP(rawIP)
		if !IsBlockedIP(ip) {
			t.Fatalf("expected IP %s to be blocked", rawIP)
		}
		if _, err := ValidateBaseURL(ctx, "https://evil.example.com/v1", func(context.Context, string) ([]net.IP, error) {
			return []net.IP{ip}, nil
		}); !errors.Is(err, ErrSSRFBlocked) {
			t.Fatalf("expected host resolving to %s to be blocked, got %v", rawIP, err)
		}
	}

	// Allow public IP over HTTPS
	if _, err := ValidateBaseURL(ctx, "https://api.example.com/v1", func(context.Context, string) ([]net.IP, error) {
		return []net.IP{net.ParseIP("93.184.216.34")}, nil
	}); err != nil {
		t.Fatalf("expected public https URL to be allowed, got %v", err)
	}

	// Block redirect responses
	redirectTarget := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	defer redirectTarget.Close()
	redirector := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, redirectTarget.URL, http.StatusFound)
	}))
	defer redirector.Close()
	safeClient := NewSafeHTTPClient(nil)
	safeClient.Transport = http.DefaultTransport // isolate redirect test
	if _, err := safeClient.Get(redirector.URL); err == nil {
		t.Fatalf("expected redirect to be blocked by CheckRedirect")
	}
}

func TestRetryPolicy(t *testing.T) {
	noSleep := func(time.Duration) {}

	// 5xx should retry and succeed on attempt 3
	var count500 int32
	srv500 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := atomic.AddInt32(&count500, 1)
		if n < 3 {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"{\"name\":\"OK\"}"}}]}`))
	}))
	defer srv500.Close()

	p500 := &Provider{BaseURL: srv500.URL, APIKey: "test", Model: "m", HTTPClient: srv500.Client(), Sleep: noSleep}
	out, err := p500.CallChat(context.Background(), "sys", "user")
	if err != nil {
		t.Fatalf("expected 503 retry to succeed, got %v", err)
	}
	if atomic.LoadInt32(&count500) != 3 || out == "" {
		t.Fatalf("expected 3 attempts, got %d (out=%q)", count500, out)
	}

	// 401, 403, 429 must fail immediately with 0 retries (1 total call)
	for _, code := range []int{http.StatusUnauthorized, http.StatusForbidden, http.StatusTooManyRequests} {
		var calls int32
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			atomic.AddInt32(&calls, 1)
			w.WriteHeader(code)
		}))
		p := &Provider{BaseURL: srv.URL, APIKey: "test", Model: "m", HTTPClient: srv.Client(), Sleep: noSleep}
		_, err := p.CallChat(context.Background(), "sys", "user")
		srv.Close()
		if err == nil {
			t.Fatalf("expected HTTP %d to fail", code)
		}
		if atomic.LoadInt32(&calls) != 1 {
			t.Fatalf("expected 0 retries for HTTP %d, got %d total calls", code, calls)
		}
	}
}

func TestGenerateNeverOverwritesReviewed(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	i18n.RegisterHooks(app)

	col, err := app.FindCollectionByNameOrId("products")
	if err != nil {
		t.Fatal(err)
	}
	rec := core.NewRecord(col)
	rec.Set("company_code", "TR-001")
	rec.Set("status", "ACTIVE")
	rec.Set("i18n", map[string]map[string]any{
		"en": {"name": "Cabinet Handle", "description": "Aluminum handle", "review_status": "REVIEWED"},
		"zh": {"name": "人工已审核拉手", "description": "保留原文", "review_status": "REVIEWED"},
		"es": {"name": "Old Draft", "description": "Old", "review_status": "DRAFT"},
	})
	if err := app.Save(rec); err != nil {
		t.Fatal(err)
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"{\"name\":\"Translated\",\"description\":\"Translated desc\"}"}}]}`))
	}))
	defer srv.Close()

	provider := &Provider{BaseURL: srv.URL, APIKey: "k", Model: "m", HTTPClient: srv.Client(), Sleep: func(time.Duration) {}}
	updated, skipped, err := GenerateWithProvider(context.Background(), app, provider, "products", rec.Id, "en", []string{"zh", "es", "ru"})
	if err != nil {
		t.Fatalf("GenerateWithProvider failed: %v", err)
	}
	if len(skipped) != 1 || skipped[0] != "zh" {
		t.Fatalf("expected zh to be skipped as REVIEWED, got %v", skipped)
	}
	if len(updated) != 2 {
		t.Fatalf("expected es and ru to be updated, got %v", updated)
	}

	reloaded, _ := app.FindRecordById("products", rec.Id)
	m, _ := i18n.ParseI18n(reloaded.Get("i18n"))
	if m["zh"]["name"] != "人工已审核拉手" || m["zh"]["review_status"] != "REVIEWED" {
		t.Fatalf("REVIEWED zh translation was overwritten: %v", m["zh"])
	}
	if m["es"]["review_status"] != "DRAFT" || m["ru"]["review_status"] != "DRAFT" {
		t.Fatalf("new translations must be saved as DRAFT, got es=%v ru=%v", m["es"], m["ru"])
	}
}
