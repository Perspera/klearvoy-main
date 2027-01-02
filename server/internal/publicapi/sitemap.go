package publicapi

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/xml"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"klearvoy-server/internal/i18n"
)

const (
	sitemapDefaultSiteURL = "https://www.klearvoy.com"
	sitemapCacheTTL       = 5 * time.Minute
)

type sitemapEntry struct {
	subPath string
	lastmod string
}

type sitemapSnapshot struct {
	raw       []byte
	gz        []byte
	etag      string
	gzEtag    string
	expiresAt time.Time
}

var (
	sitemapMu    sync.RWMutex
	sitemapBuild sync.Mutex
	sitemapSnap  *sitemapSnapshot
	sitemapGen   atomic.Uint64
)

// InvalidateSitemapCache clears the cached dynamic sitemap snapshot so the next
// request rebuilds it from SQLite.
func InvalidateSitemapCache() {
	sitemapGen.Add(1)
	sitemapMu.Lock()
	sitemapSnap = nil
	sitemapMu.Unlock()
}

func resolveSiteURL() string {
	raw := strings.TrimSpace(os.Getenv("PUBLIC_SITE_URL"))
	if raw == "" {
		raw = sitemapDefaultSiteURL
	}
	return strings.TrimRight(raw, "/")
}

func hreflangFor(lang string) string {
	if lang == "zh" {
		return "zh-CN"
	}
	return lang
}

func extractLastmod(raw string) string {
	raw = strings.TrimSpace(raw)
	if len(raw) < 10 {
		return ""
	}
	d := raw[:10]
	for i, ch := range d {
		if i == 4 || i == 7 {
			if ch != '-' {
				return ""
			}
			continue
		}
		if ch < '0' || ch > '9' {
			return ""
		}
	}
	return d
}

func buildLocaleURL(siteBase, lang, subPath string) string {
	clean := strings.Trim(subPath, "/")
	if clean == "" {
		return siteBase + "/" + lang + "/"
	}
	return siteBase + "/" + lang + "/" + clean + "/"
}

func xmlEscape(s string) string {
	var b strings.Builder
	_ = xml.EscapeText(&b, []byte(s))
	return b.String()
}

// hasPublicTranslation parses the record's i18n JSON once and returns true if any
// language has a reviewed public translation.
func hasPublicTranslation(rec *core.Record) bool {
	m, err := i18n.ParseI18n(rec.Get("i18n"))
	if err != nil || len(m) == 0 {
		return false
	}
	for _, entry := range m {
		if entry == nil {
			continue
		}
		if st, _ := entry["review_status"].(string); st == i18n.StatusReviewed {
			return true
		}
	}
	return false
}

func collectSitemapEntries(app core.App) []sitemapEntry {
	entries := []sitemapEntry{
		{subPath: ""},
		{subPath: "products"},
		{subPath: "cases"},
		{subPath: "news"},
		{subPath: "about"},
		{subPath: "contact"},
		{subPath: "download"},
		{subPath: "privacy"},
	}

	if seriesList, err := app.FindRecordsByFilter("series", "slug != ''", "sort_order,slug", 0, 0); err == nil {
		for _, s := range seriesList {
			slug := strings.TrimSpace(s.GetString("slug"))
			if slug == "" {
				continue
			}
			entries = append(entries, sitemapEntry{
				subPath: "series/" + url.PathEscape(slug),
				lastmod: extractLastmod(s.GetString("updated")),
			})
		}
	}

	if prods, err := app.FindRecordsByFilter("products", "deleted_at = '' && status = 'ACTIVE'", "-updated", 0, 0); err == nil {
		for _, p := range prods {
			if !hasPublicTranslation(p) {
				continue
			}
			entries = append(entries, sitemapEntry{
				subPath: "products/" + url.PathEscape(p.Id),
				lastmod: extractLastmod(p.GetString("updated")),
			})
		}
	}

	if cases, err := app.FindRecordsByFilter("cases", "deleted_at = '' && status = 'PUBLISHED'", "sort_order,-updated", 0, 0); err == nil {
		for _, c := range cases {
			if !hasPublicTranslation(c) {
				continue
			}
			entries = append(entries, sitemapEntry{
				subPath: "cases/" + url.PathEscape(c.Id),
				lastmod: extractLastmod(c.GetString("updated")),
			})
		}
	}

	if news, err := app.FindRecordsByFilter("news", "deleted_at = '' && status = 'PUBLISHED'", "sort_order,-published_at,-updated", 0, 0); err == nil {
		for _, n := range news {
			if !hasPublicTranslation(n) {
				continue
			}
			lm := extractLastmod(n.GetString("updated"))
			if lm == "" {
				lm = extractLastmod(n.GetString("published_at"))
			}
			entries = append(entries, sitemapEntry{
				subPath: "news/" + url.PathEscape(n.Id),
				lastmod: lm,
			})
		}
	}

	return entries
}

func buildSitemapSnapshot(app core.App) *sitemapSnapshot {
	siteBase := resolveSiteURL()
	entries := collectSitemapEntries(app)

	var rawBuf bytes.Buffer
	rawBuf.Grow(len(entries) * len(i18n.OrderedLangs) * 320)
	rawBuf.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
	rawBuf.WriteString(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">` + "\n")

	for _, entry := range entries {
		defaultHref := xmlEscape(buildLocaleURL(siteBase, i18n.DefaultLang, entry.subPath))
		for _, lang := range i18n.OrderedLangs {
			rawBuf.WriteString("  <url>\n    <loc>")
			rawBuf.WriteString(xmlEscape(buildLocaleURL(siteBase, lang, entry.subPath)))
			rawBuf.WriteString("</loc>\n")
			if entry.lastmod != "" {
				rawBuf.WriteString("    <lastmod>")
				rawBuf.WriteString(entry.lastmod)
				rawBuf.WriteString("</lastmod>\n")
			}
			for _, altLang := range i18n.OrderedLangs {
				rawBuf.WriteString(`    <xhtml:link rel="alternate" hreflang="`)
				rawBuf.WriteString(hreflangFor(altLang))
				rawBuf.WriteString(`" href="`)
				rawBuf.WriteString(xmlEscape(buildLocaleURL(siteBase, altLang, entry.subPath)))
				rawBuf.WriteString(`"/>` + "\n")
			}
			rawBuf.WriteString(`    <xhtml:link rel="alternate" hreflang="x-default" href="`)
			rawBuf.WriteString(defaultHref)
			rawBuf.WriteString(`"/>` + "\n  </url>\n")
		}
	}
	rawBuf.WriteString("</urlset>\n")
	raw := rawBuf.Bytes()

	sum := sha256.Sum256(raw)
	baseHash := hex.EncodeToString(sum[:16])
	etag := `"` + baseHash + `"`
	gzEtag := `"` + baseHash + `-gz"`

	var gzBuf bytes.Buffer
	gzw, _ := gzip.NewWriterLevel(&gzBuf, gzip.BestSpeed)
	_, _ = gzw.Write(raw)
	_ = gzw.Close()

	return &sitemapSnapshot{
		raw:       raw,
		gz:        gzBuf.Bytes(),
		etag:      etag,
		gzEtag:    gzEtag,
		expiresAt: time.Now().Add(sitemapCacheTTL),
	}
}

func getSitemapSnapshot(app core.App) *sitemapSnapshot {
	sitemapMu.RLock()
	snap := sitemapSnap
	sitemapMu.RUnlock()
	if snap != nil && time.Now().Before(snap.expiresAt) {
		return snap
	}

	sitemapBuild.Lock()
	defer sitemapBuild.Unlock()

	sitemapMu.RLock()
	snap = sitemapSnap
	sitemapMu.RUnlock()
	if snap != nil && time.Now().Before(snap.expiresAt) {
		return snap
	}

	gen := sitemapGen.Load()
	fresh := buildSitemapSnapshot(app)
	sitemapMu.Lock()
	if sitemapGen.Load() == gen {
		sitemapSnap = fresh
	}
	sitemapMu.Unlock()
	return fresh
}

func acceptsGzip(header string) bool {
	if header == "" {
		return false
	}
	for _, part := range strings.Split(strings.ToLower(header), ",") {
		part = strings.TrimSpace(part)
		if !strings.HasPrefix(part, "gzip") {
			continue
		}
		if len(part) > 4 && part[4] != ';' && part[4] != ' ' {
			continue
		}
		qVal := 1.0
		if idx := strings.Index(part, ";q="); idx >= 0 {
			if parsed, err := strconv.ParseFloat(strings.TrimSpace(part[idx+3:]), 64); err == nil {
				qVal = parsed
			}
		}
		return qVal > 0
	}
	return false
}

func ifNoneMatchMatches(header, etag string) bool {
	trimmed := strings.TrimSpace(header)
	if trimmed == "" {
		return false
	}
	if trimmed == "*" {
		return true
	}
	for _, part := range strings.Split(trimmed, ",") {
		cand := strings.TrimSpace(part)
		if cand == etag || cand == "W/"+etag {
			return true
		}
	}
	return false
}

func registerSitemapRoute(app core.App, se *core.ServeEvent) {
	se.Router.GET("/api/klearvoy/public/sitemap.xml", func(e *core.RequestEvent) error {
		snap := getSitemapSnapshot(app)
		useGzip := acceptsGzip(e.Request.Header.Get("Accept-Encoding"))
		activeEtag := snap.etag
		if useGzip {
			activeEtag = snap.gzEtag
		}
		hdr := e.Response.Header()
		hdr.Set("ETag", activeEtag)
		hdr.Set("Vary", "Accept-Encoding")
		hdr.Set("Cache-Control", "public, max-age=300, stale-while-revalidate=3600")

		if ifNoneMatchMatches(e.Request.Header.Get("If-None-Match"), activeEtag) {
			return e.NoContent(http.StatusNotModified)
		}
		if useGzip {
			hdr.Set("Content-Encoding", "gzip")
			return e.Blob(http.StatusOK, "application/xml; charset=utf-8", snap.gz)
		}
		return e.Blob(http.StatusOK, "application/xml; charset=utf-8", snap.raw)
	})
}
