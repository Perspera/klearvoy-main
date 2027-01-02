package publicapi

import (
	"encoding/xml"
	"net/http"
	"net/url"
	"os"
	"strings"

	"github.com/pocketbase/pocketbase/core"
	"klearvoy-server/internal/i18n"
)

const sitemapDefaultSiteURL = "https://www.klearvoy.com"

type sitemapEntry struct {
	subPath string
	lastmod string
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

func hasPublicTranslation(rec *core.Record) bool {
	for _, lang := range i18n.OrderedLangs {
		if _, _, ok := i18n.ResolvePublic(rec.Get("i18n"), lang); ok {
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

func registerSitemapRoute(app core.App, se *core.ServeEvent) {
	se.Router.GET("/api/klearvoy/public/sitemap.xml", func(e *core.RequestEvent) error {
		siteBase := resolveSiteURL()
		entries := collectSitemapEntries(app)

		var b strings.Builder
		b.Grow(len(entries) * len(i18n.OrderedLangs) * 420)
		b.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
		b.WriteString(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">` + "\n")

		for _, entry := range entries {
			defaultHref := xmlEscape(buildLocaleURL(siteBase, i18n.DefaultLang, entry.subPath))
			for _, lang := range i18n.OrderedLangs {
				b.WriteString("  <url>\n")
				b.WriteString("    <loc>")
				b.WriteString(xmlEscape(buildLocaleURL(siteBase, lang, entry.subPath)))
				b.WriteString("</loc>\n")
				if entry.lastmod != "" {
					b.WriteString("    <lastmod>")
					b.WriteString(entry.lastmod)
					b.WriteString("</lastmod>\n")
				}
				for _, altLang := range i18n.OrderedLangs {
					b.WriteString(`    <xhtml:link rel="alternate" hreflang="`)
					b.WriteString(hreflangFor(altLang))
					b.WriteString(`" href="`)
					b.WriteString(xmlEscape(buildLocaleURL(siteBase, altLang, entry.subPath)))
					b.WriteString(`"/>` + "\n")
				}
				b.WriteString(`    <xhtml:link rel="alternate" hreflang="x-default" href="`)
				b.WriteString(defaultHref)
				b.WriteString(`"/>` + "\n")
				b.WriteString("  </url>\n")
			}
		}

		b.WriteString("</urlset>\n")
		e.Response.Header().Set("Content-Type", "application/xml; charset=utf-8")
		e.Response.Header().Set("Cache-Control", "public, max-age=300, stale-while-revalidate=3600")
		return e.Blob(http.StatusOK, "application/xml; charset=utf-8", []byte(b.String()))
	})
}
