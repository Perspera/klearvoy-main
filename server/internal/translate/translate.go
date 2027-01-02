package translate

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"klearvoy-server/internal/i18n"
	"klearvoy-server/internal/settings"
)

var (
	ErrNotConfigured = errors.New("TRANSLATION_NOT_CONFIGURED")
	ErrInProgress    = errors.New("TRANSLATION_IN_PROGRESS")
	ErrUnavailable   = errors.New("TRANSLATION_UNAVAILABLE")
	ErrSSRFBlocked   = errors.New("TRANSLATION_SSRF_BLOCKED")
)

var cgnatPrefix = netip.MustParsePrefix("100.64.0.0/10")

func IsBlockedIP(ip net.IP) bool {
	if ip == nil {
		return true
	}
	addr, ok := netip.AddrFromSlice(ip)
	if !ok {
		return true
	}
	addr = addr.Unmap()
	if addr.IsLoopback() || addr.IsPrivate() || addr.IsLinkLocalUnicast() || addr.IsLinkLocalMulticast() || addr.IsMulticast() || addr.IsUnspecified() {
		return true
	}
	if addr.Is4() && cgnatPrefix.Contains(addr) {
		return true
	}
	return false
}

type ResolverFunc func(ctx context.Context, host string) ([]net.IP, error)

func DefaultResolver(ctx context.Context, host string) ([]net.IP, error) {
	addrs, err := net.DefaultResolver.LookupIPAddr(ctx, host)
	if err != nil {
		return nil, err
	}
	ips := make([]net.IP, 0, len(addrs))
	for _, a := range addrs {
		ips = append(ips, a.IP)
	}
	return ips, nil
}

// ValidateBaseURL enforces HTTPS, non-empty host, no userinfo, and rejects private/loopback/link-local IPs.
func ValidateBaseURL(ctx context.Context, rawURL string, resolver ResolverFunc) (*url.URL, error) {
	if resolver == nil {
		resolver = DefaultResolver
	}
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return nil, fmt.Errorf("%w: invalid url", ErrSSRFBlocked)
	}
	if u.Scheme != "https" {
		return nil, fmt.Errorf("%w: only https:// is allowed", ErrSSRFBlocked)
	}
	if u.User != nil {
		return nil, fmt.Errorf("%w: userinfo not allowed", ErrSSRFBlocked)
	}
	host := u.Hostname()
	if host == "" {
		return nil, fmt.Errorf("%w: empty host", ErrSSRFBlocked)
	}
	if ip := net.ParseIP(host); ip != nil {
		if IsBlockedIP(ip) {
			return nil, fmt.Errorf("%w: blocked ip %s", ErrSSRFBlocked, ip.String())
		}
		return u, nil
	}
	ips, err := resolver(ctx, host)
	if err != nil || len(ips) == 0 {
		return nil, fmt.Errorf("%w: dns resolution failed for %s", ErrSSRFBlocked, host)
	}
	for _, ip := range ips {
		if IsBlockedIP(ip) {
			return nil, fmt.Errorf("%w: host %s resolved to blocked ip %s", ErrSSRFBlocked, host, ip.String())
		}
	}
	return u, nil
}

var (
	defaultSafeClientOnce sync.Once
	defaultSafeClient     *http.Client
)

func getDefaultSafeHTTPClient() *http.Client {
	defaultSafeClientOnce.Do(func() {
		defaultSafeClient = NewSafeHTTPClient(DefaultResolver)
	})
	return defaultSafeClient
}

func NewSafeHTTPClient(resolver ResolverFunc) *http.Client {
	if resolver == nil {
		resolver = DefaultResolver
	}
	dialer := &net.Dialer{Timeout: 10 * time.Second, KeepAlive: 30 * time.Second}
	transport := &http.Transport{
		MaxIdleConns:        16,
		MaxIdleConnsPerHost: 4,
		IdleConnTimeout:     60 * time.Second,
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, err
			}
			var ips []net.IP
			if ip := net.ParseIP(host); ip != nil {
				ips = []net.IP{ip}
			} else {
				ips, err = resolver(ctx, host)
				if err != nil {
					return nil, err
				}
			}
			for _, ip := range ips {
				if IsBlockedIP(ip) {
					return nil, fmt.Errorf("%w: blocked dial target %s", ErrSSRFBlocked, ip.String())
				}
			}
			if len(ips) == 0 {
				return nil, fmt.Errorf("%w: no ip resolved for %s", ErrSSRFBlocked, host)
			}
			var lastErr error
			for _, ip := range ips {
				conn, dErr := dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
				if dErr == nil {
					return conn, nil
				}
				lastErr = dErr
			}
			return nil, lastErr
		},
	}
	return &http.Client{
		Timeout:   45 * time.Second,
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return fmt.Errorf("%w: redirects are disabled", ErrSSRFBlocked)
		},
	}
}

type Provider struct {
	BaseURL    string
	APIKey     string
	Model      string
	HTTPClient *http.Client
	Sleep      func(time.Duration)
}

func LoadConfig(app core.App) (enabled bool, baseURL, model, apiKey string) {
	enabled = settings.GetBool(app, "TRANSLATION_ENABLED", false)
	baseURL = settings.Get(app, "TRANSLATION_BASE_URL", "")
	model = settings.Get(app, "TRANSLATION_MODEL", "gpt-4o-mini")
	apiKey = settings.Get(app, "TRANSLATION_API_KEY", "")
	return
}

func (p *Provider) endpoint() string {
	b := strings.TrimRight(strings.TrimSpace(p.BaseURL), "/")
	if strings.HasSuffix(b, "/chat/completions") {
		return b
	}
	return b + "/chat/completions"
}

// CallChat executes an OpenAI-compatible chat completion with strict retry policy:
// - Retries up to 2 times ONLY on 5xx and transient network errors/timeouts.
// - Never retries on 401, 403, 429, or any other 4xx.
func (p *Provider) CallChat(ctx context.Context, systemPrompt, userPrompt string) (string, error) {
	client := p.HTTPClient
	if client == nil {
		client = NewSafeHTTPClient(nil)
	}
	sleepFn := p.Sleep
	if sleepFn == nil {
		sleepFn = time.Sleep
	}

	reqBody := map[string]any{
		"model": p.Model,
		"messages": []map[string]string{
			{"role": "system", "content": systemPrompt},
			{"role": "user", "content": userPrompt},
		},
		"temperature": 0.2,
	}
	rawReq, err := json.Marshal(reqBody)
	if err != nil {
		return "", err
	}

	const maxRetries = 2
	var lastErr error
	for attempt := 0; attempt <= maxRetries; attempt++ {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		if attempt > 0 {
			delay := time.Duration(attempt*attempt) * 200 * time.Millisecond
			if p.Sleep != nil {
				sleepFn(delay)
			} else {
				timer := time.NewTimer(delay)
				select {
				case <-ctx.Done():
					timer.Stop()
					return "", ctx.Err()
				case <-timer.C:
				}
			}
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.endpoint(), bytes.NewReader(rawReq))
		if err != nil {
			return "", err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+p.APIKey)

		resp, err := client.Do(req)
		if err != nil {
			if ctx.Err() != nil {
				return "", ctx.Err()
			}
			if errors.Is(err, ErrSSRFBlocked) || strings.Contains(err.Error(), ErrSSRFBlocked.Error()) {
				return "", err
			}
			lastErr = fmt.Errorf("%w: %v", ErrUnavailable, err)
			continue
		}
		respBytes, readErr := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
		resp.Body.Close()
		if readErr != nil {
			lastErr = fmt.Errorf("%w: %v", ErrUnavailable, readErr)
			continue
		}

		if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusTooManyRequests {
			return "", fmt.Errorf("%w: provider returned HTTP %d", ErrUnavailable, resp.StatusCode)
		}
		if resp.StatusCode >= 400 && resp.StatusCode < 500 {
			return "", fmt.Errorf("%w: provider rejected request HTTP %d", ErrUnavailable, resp.StatusCode)
		}
		if resp.StatusCode >= 500 {
			lastErr = fmt.Errorf("%w: provider returned HTTP %d", ErrUnavailable, resp.StatusCode)
			continue
		}

		var parsed struct {
			Choices []struct {
				Message struct {
					Content string `json:"content"`
				} `json:"message"`
			} `json:"choices"`
		}
		if err := json.Unmarshal(respBytes, &parsed); err != nil || len(parsed.Choices) == 0 {
			return "", fmt.Errorf("%w: invalid response payload", ErrUnavailable)
		}
		return strings.TrimSpace(parsed.Choices[0].Message.Content), nil
	}
	return "", lastErr
}

var (
	inFlightMu sync.Mutex
	inFlight   = map[string]bool{}
)

func acquireLock(key string) bool {
	inFlightMu.Lock()
	defer inFlightMu.Unlock()
	if inFlight[key] {
		return false
	}
	inFlight[key] = true
	return true
}

func releaseLock(key string) {
	inFlightMu.Lock()
	delete(inFlight, key)
	inFlightMu.Unlock()
}

var AllowedEntityTypes = map[string]bool{
	"products":     true,
	"series":       true,
	"cases":        true,
	"news":         true,
	"dictionaries": true,
}

func stripCodeFence(s string) string {
	s = strings.TrimSpace(s)
	if strings.HasPrefix(s, "```") {
		if idx := strings.Index(s, "\n"); idx >= 0 {
			s = s[idx+1:]
		}
		s = strings.TrimSuffix(strings.TrimSpace(s), "```")
	}
	return strings.TrimSpace(s)
}

func sourceFieldsForCollection(colName string, rec *core.Record) []string {
	switch colName {
	case "products", "series":
		return []string{"name", "description"}
	case "cases":
		return []string{"title", "description"}
	case "news":
		return []string{"title", "summary", "content"}
	case "dictionaries":
		if rec.GetString("type") == "style" {
			return []string{"name", "description", "style_keywords", "target_customers", "price_positioning", "design_features"}
		}
		return []string{"name"}
	default:
		return []string{"name", "description"}
	}
}

// GenerateWithProvider translates non-REVIEWED target languages from sourceLang using provider.
// Invariant: NEVER overwrites an existing REVIEWED translation; writes generated output as DRAFT.
func GenerateWithProvider(
	ctx context.Context,
	app core.App,
	provider *Provider,
	entityType string,
	entityID string,
	sourceLang string,
	targetLangs []string,
) (updated []string, skippedReviewed []string, err error) {
	if !AllowedEntityTypes[entityType] {
		return nil, nil, fmt.Errorf("unsupported entity type %q", entityType)
	}
	lockKey := entityType + ":" + entityID
	if !acquireLock(lockKey) {
		return nil, nil, ErrInProgress
	}
	defer releaseLock(lockKey)

	rec, err := app.FindRecordById(entityType, entityID)
	if err != nil {
		return nil, nil, err
	}
	i18nMap, err := i18n.ParseI18n(rec.Get("i18n"))
	if err != nil {
		return nil, nil, err
	}
	srcLang := i18n.ResolveLang(sourceLang)
	srcEntry, ok := i18nMap[srcLang]
	if !ok || len(srcEntry) == 0 {
		return nil, nil, fmt.Errorf("source language %q has no content", srcLang)
	}

	fields := sourceFieldsForCollection(entityType, rec)
	srcContent := map[string]string{}
	for _, f := range fields {
		if v := i18n.StringField(srcEntry, f); v != "" {
			srcContent[f] = v
		}
	}
	if len(srcContent) == 0 {
		return nil, nil, fmt.Errorf("source language %q has empty translatable fields", srcLang)
	}

	targets := targetLangs
	if len(targets) == 0 {
		targets = i18n.OrderedLangs
	}

	srcJSON, _ := json.Marshal(srcContent)
	generated := map[string]map[string]any{}
	var callFailure error
	for _, rawTarget := range targets {
		target := strings.TrimSpace(strings.ToLower(rawTarget))
		if !i18n.IsSupportedLang(target) || target == srcLang {
			continue
		}
		if existing, exists := i18nMap[target]; exists {
			if st, _ := existing["review_status"].(string); st == i18n.StatusReviewed {
				skippedReviewed = append(skippedReviewed, target)
				continue
			}
		}

		sysPrompt := "You are a professional B2B furniture hardware translator. Translate the JSON values accurately into the target language code. Return ONLY valid JSON with the exact same keys."
		userPrompt := fmt.Sprintf("Source language: %s\nTarget language: %s\nJSON:\n%s", srcLang, target, string(srcJSON))
		rawOut, callErr := provider.CallChat(ctx, sysPrompt, userPrompt)
		if callErr != nil {
			callFailure = callErr
			break
		}
		translated := map[string]string{}
		if err := json.Unmarshal([]byte(stripCodeFence(rawOut)), &translated); err != nil {
			callFailure = fmt.Errorf("%w: invalid JSON output for %s", ErrUnavailable, target)
			break
		}

		entry := map[string]any{
			"review_status": i18n.StatusDraft,
		}
		for _, f := range fields {
			if v, ok := translated[f]; ok && strings.TrimSpace(v) != "" {
				entry[f] = v
			} else if fallback, exists := srcContent[f]; exists {
				entry[f] = fallback
			}
		}
		generated[target] = entry
	}

	if len(generated) > 0 {
		txErr := app.RunInTransaction(func(txApp core.App) error {
			fresh, err := txApp.FindRecordById(entityType, entityID)
			if err != nil {
				return err
			}
			freshMap, err := i18n.ParseI18n(fresh.Get("i18n"))
			if err != nil {
				return err
			}
			applied := 0
			for target, entry := range generated {
				if existing, exists := freshMap[target]; exists {
					if st, _ := existing["review_status"].(string); st == i18n.StatusReviewed {
						alreadySkipped := false
						for _, s := range skippedReviewed {
							if s == target {
								alreadySkipped = true
								break
							}
						}
						if !alreadySkipped {
							skippedReviewed = append(skippedReviewed, target)
						}
						continue
					}
				}
				freshMap[target] = entry
				updated = append(updated, target)
				applied++
			}
			if applied == 0 {
				return nil
			}
			fresh.Set("i18n", freshMap)
			return txApp.Save(fresh)
		})
		if txErr != nil {
			return nil, skippedReviewed, txErr
		}
	}
	if callFailure != nil {
		return updated, skippedReviewed, callFailure
	}
	return updated, skippedReviewed, nil
}

func BuildConfiguredProvider(ctx context.Context, app core.App) (*Provider, error) {
	enabled, baseURL, model, apiKey := LoadConfig(app)
	if !enabled || baseURL == "" || apiKey == "" {
		return nil, ErrNotConfigured
	}
	if _, err := ValidateBaseURL(ctx, baseURL, DefaultResolver); err != nil {
		return nil, err
	}
	return &Provider{
		BaseURL:    baseURL,
		APIKey:     apiKey,
		Model:      model,
		HTTPClient: getDefaultSafeHTTPClient(),
	}, nil
}

func Generate(ctx context.Context, app core.App, entityType, entityID, sourceLang string, targetLangs []string) ([]string, []string, error) {
	p, err := BuildConfiguredProvider(ctx, app)
	if err != nil {
		return nil, nil, err
	}
	return GenerateWithProvider(ctx, app, p, entityType, entityID, sourceLang, targetLangs)
}

func TestConnection(ctx context.Context, app core.App) (string, error) {
	p, err := BuildConfiguredProvider(ctx, app)
	if err != nil {
		return "", err
	}
	return p.CallChat(ctx, "Reply with OK only.", "ping")
}
