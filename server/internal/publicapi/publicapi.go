package publicapi

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/mail"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
	"klearvoy-server/internal/i18n"
	"klearvoy-server/internal/response"
	"klearvoy-server/internal/settings"
)

type dictCache struct {
	mu        sync.RWMutex
	expiresAt time.Time
	dicts     []*core.Record
	series    []*core.Record
}

var (
	cache             = &dictCache{}
	taxonomyBuildMu   sync.Mutex
	taxonomyGen       atomic.Uint64
	pubSettingsMu     sync.RWMutex
	pubSettingsCache  map[string]string
	pubSettingsExpiry time.Time
	pubSettingsGen    atomic.Uint64
)

const (
	cacheTTL            = 5 * time.Minute
	pubSettingsCacheTTL = 60 * time.Second
)

func InvalidateCache() {
	taxonomyGen.Add(1)
	pubSettingsGen.Add(1)
	cache.mu.Lock()
	cache.expiresAt = time.Time{}
	cache.dicts = nil
	cache.series = nil
	cache.mu.Unlock()
	pubSettingsMu.Lock()
	pubSettingsCache = nil
	pubSettingsExpiry = time.Time{}
	pubSettingsMu.Unlock()
	InvalidateSitemapCache()
}

func RegisterHooks(app core.App) {
	invalidateTax := func(e *core.RecordEvent) error {
		InvalidateCache()
		return e.Next()
	}
	invalidateSitemap := func(e *core.RecordEvent) error {
		InvalidateSitemapCache()
		return e.Next()
	}
	app.OnRecordAfterCreateSuccess("dictionaries", "series", "system_settings").BindFunc(invalidateTax)
	app.OnRecordAfterUpdateSuccess("dictionaries", "series", "system_settings").BindFunc(invalidateTax)
	app.OnRecordAfterDeleteSuccess("dictionaries", "series", "system_settings").BindFunc(invalidateTax)
	app.OnRecordAfterCreateSuccess("products", "cases", "news").BindFunc(invalidateSitemap)
	app.OnRecordAfterUpdateSuccess("products", "cases", "news").BindFunc(invalidateSitemap)
	app.OnRecordAfterDeleteSuccess("products", "cases", "news").BindFunc(invalidateSitemap)
}

func getCachedPublicSettings(app core.App) map[string]string {
	pubSettingsMu.RLock()
	if pubSettingsCache != nil && time.Now().Before(pubSettingsExpiry) {
		val := pubSettingsCache
		pubSettingsMu.RUnlock()
		return val
	}
	pubSettingsMu.RUnlock()

	gen := pubSettingsGen.Load()
	val := settings.GetPublicSiteSettings(app)
	pubSettingsMu.Lock()
	if pubSettingsGen.Load() == gen {
		pubSettingsCache = val
		pubSettingsExpiry = time.Now().Add(pubSettingsCacheTTL)
	}
	pubSettingsMu.Unlock()
	return val
}

func loadTaxonomy(app core.App) ([]*core.Record, []*core.Record, error) {
	cache.mu.RLock()
	if time.Now().Before(cache.expiresAt) && cache.dicts != nil && cache.series != nil {
		d, s := cache.dicts, cache.series
		cache.mu.RUnlock()
		return d, s, nil
	}
	cache.mu.RUnlock()

	taxonomyBuildMu.Lock()
	defer taxonomyBuildMu.Unlock()

	cache.mu.RLock()
	if time.Now().Before(cache.expiresAt) && cache.dicts != nil && cache.series != nil {
		d, s := cache.dicts, cache.series
		cache.mu.RUnlock()
		return d, s, nil
	}
	cache.mu.RUnlock()

	gen := taxonomyGen.Load()
	dicts, err := app.FindRecordsByFilter("dictionaries", "1 = 1", "sort_order,code", 0, 0)
	if err != nil {
		return nil, nil, err
	}
	seriesList, err := app.FindRecordsByFilter("series", "1 = 1", "sort_order,slug", 0, 0)
	if err != nil {
		return nil, nil, err
	}

	cache.mu.Lock()
	if taxonomyGen.Load() == gen {
		cache.dicts = dicts
		cache.series = seriesList
		cache.expiresAt = time.Now().Add(cacheTTL)
	}
	cache.mu.Unlock()

	return dicts, seriesList, nil
}

func resolveDictItem(rec *core.Record, lang string) (map[string]any, bool) {
	resolved, usedLang, ok := i18n.ResolvePublic(rec.Get("i18n"), lang)
	if !ok {
		return nil, false
	}
	item := map[string]any{
		"id":         rec.Id,
		"type":       rec.GetString("type"),
		"code":       rec.GetString("code"),
		"sort_order": rec.GetInt("sort_order"),
		"name":       i18n.StringField(resolved, "name"),
		"lang":       usedLang,
	}
	for _, extra := range []string{"description", "style_keywords", "target_customers", "price_positioning", "design_features"} {
		if v := i18n.StringField(resolved, extra); v != "" {
			item[extra] = v
		}
	}
	return item, true
}

func resolveSeriesItem(rec *core.Record, lang string) (map[string]any, bool) {
	resolved, usedLang, ok := i18n.ResolvePublic(rec.Get("i18n"), lang)
	if !ok {
		return nil, false
	}
	return map[string]any{
		"id":          rec.Id,
		"slug":        rec.GetString("slug"),
		"sort_order":  rec.GetInt("sort_order"),
		"name":        i18n.StringField(resolved, "name"),
		"description": i18n.StringField(resolved, "description"),
		"lang":        usedLang,
	}, true
}

func buildProductImages(rec *core.Record) []map[string]any {
	legacy := []map[string]any{}
	if raw := rec.Get("legacy_images"); raw != nil {
		var b []byte
		switch v := raw.(type) {
		case types.JSONRaw:
			b = []byte(v)
		case string:
			b = []byte(v)
		default:
			b, _ = json.Marshal(v)
		}
		trimmed := strings.TrimSpace(string(b))
		if trimmed != "" && trimmed != "null" {
			var parsed []map[string]any
			if err := json.Unmarshal(b, &parsed); err == nil {
				for _, it := range parsed {
					u, _ := it["url"].(string)
					if strings.TrimSpace(u) == "" {
						continue
					}
					cp := map[string]any{}
					for k, v := range it {
						cp[k] = v
					}
					cp["url"] = strings.TrimSpace(u)
					legacy = append(legacy, cp)
				}
			}
		}
	}

	pb := []map[string]any{}
	for _, filename := range rec.GetStringSlice("images") {
		if filename == "" {
			continue
		}
		pb = append(pb, map[string]any{
			"url":      fmt.Sprintf("/api/files/%s/%s/%s", rec.Collection().Id, rec.Id, filename),
			"is_cover": false,
		})
	}

	// Unify cover precedence with adminapi: if a legacy image explicitly has is_cover=true,
	// place it first as the sole cover; otherwise PB images come first and index 0 is cover.
	legacyCoverIdx := -1
	for i, it := range legacy {
		if ic, _ := it["is_cover"].(bool); ic {
			legacyCoverIdx = i
			break
		}
	}

	images := make([]map[string]any, 0, len(pb)+len(legacy))
	if legacyCoverIdx >= 0 {
		cover := legacy[legacyCoverIdx]
		cover["is_cover"] = true
		images = append(images, cover)
		images = append(images, pb...)
		for i, it := range legacy {
			if i == legacyCoverIdx {
				continue
			}
			it["is_cover"] = false
			images = append(images, it)
		}
	} else {
		images = append(images, pb...)
		for _, it := range legacy {
			it["is_cover"] = false
			images = append(images, it)
		}
		if len(images) > 0 {
			images[0]["is_cover"] = true
		}
	}

	for i := range images {
		images[i]["sort_order"] = i
	}
	return images
}

func buildSingleImage(rec *core.Record) string {
	if filename := strings.TrimSpace(rec.GetString("image")); filename != "" {
		return fmt.Sprintf("/api/files/%s/%s/%s", rec.Collection().Id, rec.Id, filename)
	}
	if legacy := strings.TrimSpace(rec.GetString("legacy_image")); legacy != "" {
		return legacy
	}
	return ""
}

func parsePageSize(e *core.RequestEvent) (int, int) {
	page, _ := strconv.Atoi(e.Request.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	size, _ := strconv.Atoi(e.Request.URL.Query().Get("size"))
	if size < 1 {
		size = 20
	}
	if size > 100 {
		size = 100
	}
	return page, size
}

func buildDictAndSeriesMaps(dicts, seriesList []*core.Record, lang string) (map[string]map[string]any, map[string]map[string]any) {
	dictMap := make(map[string]map[string]any, len(dicts))
	for _, d := range dicts {
		if resolved, ok := resolveDictItem(d, lang); ok {
			dictMap[d.Id] = resolved
		} else {
			dictMap[d.Id] = map[string]any{"id": d.Id, "type": d.GetString("type"), "code": d.GetString("code"), "name": d.GetString("code")}
		}
	}
	seriesMap := make(map[string]map[string]any, len(seriesList))
	for _, s := range seriesList {
		if resolved, ok := resolveSeriesItem(s, lang); ok {
			seriesMap[s.Id] = resolved
		} else {
			seriesMap[s.Id] = map[string]any{"id": s.Id, "slug": s.GetString("slug"), "name": s.GetString("slug")}
		}
	}
	return dictMap, seriesMap
}

func dictMatches(rec *core.Record, id string, param string) bool {
	if param == "" {
		return true
	}
	if id == "" || rec == nil {
		return false
	}
	return id == param || strings.EqualFold(rec.GetString("code"), param)
}

func parseMultiParam(qv url.Values, keys ...string) []string {
	seen := map[string]bool{}
	var out []string
	for _, k := range keys {
		for _, raw := range qv[k] {
			for _, part := range strings.Split(raw, ",") {
				v := strings.TrimSpace(part)
				if v == "" {
					continue
				}
				lk := strings.ToLower(v)
				if !seen[lk] {
					seen[lk] = true
					out = append(out, v)
				}
			}
		}
	}
	return out
}

func anyDictMatches(rec *core.Record, id string, targets []string) bool {
	if len(targets) == 0 {
		return true
	}
	for _, t := range targets {
		if dictMatches(rec, id, t) {
			return true
		}
	}
	return false
}

func anySliceDictMatches(dictByID map[string]*core.Record, ids []string, targets []string) bool {
	if len(targets) == 0 {
		return true
	}
	for _, id := range ids {
		if anyDictMatches(dictByID[id], id, targets) {
			return true
		}
	}
	return false
}

// DeterministicLegacyID computes the PocketBase 15-char hex record ID corresponding
// to a legacy MySQL auto-increment ID, matching migration-tool/main.go byte-for-byte.
func DeterministicLegacyID(prefix string, legacyID int64) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s:%d", prefix, legacyID)))
	return hex.EncodeToString(sum[:])[:15]
}

func isAllASCIIDigits(s string) bool {
	if s == "" {
		return false
	}
	for i := 0; i < len(s); i++ {
		if s[i] < '0' || s[i] > '9' {
			return false
		}
	}
	return true
}

// resolveRecordID translates a positive numeric legacy ID into its deterministic
// PocketBase record ID while leaving native 15-char PocketBase IDs untouched.
func resolveRecordID(rawID, legacyPrefix string) (string, bool) {
	rawID = strings.TrimSpace(rawID)
	if !isAllASCIIDigits(rawID) {
		return rawID, false
	}
	n, err := strconv.ParseInt(rawID, 10, 64)
	if err != nil || n <= 0 {
		return rawID, false
	}
	return DeterministicLegacyID(legacyPrefix, n), true
}

func seriesMatches(rec *core.Record, id string, param string) bool {
	if param == "" {
		return true
	}
	if id == "" || rec == nil {
		return false
	}
	return id == param || strings.EqualFold(rec.GetString("slug"), param)
}

func toPublicProduct(
	rec *core.Record,
	lang string,
	dictMap map[string]map[string]any,
	seriesMap map[string]map[string]any,
	variants []map[string]any,
) (map[string]any, bool) {
	resolved, usedLang, ok := i18n.ResolvePublic(rec.Get("i18n"), lang)
	if !ok {
		return nil, false
	}

	pickDict := func(id string) map[string]any {
		if id == "" {
			return nil
		}
		if m, exists := dictMap[id]; exists {
			return map[string]any{"id": m["id"], "code": m["code"], "name": m["name"]}
		}
		return nil
	}
	pickMulti := func(ids []string) []map[string]any {
		out := []map[string]any{}
		for _, id := range ids {
			if m := pickDict(id); m != nil {
				out = append(out, m)
			}
		}
		return out
	}

	var seriesDTO map[string]any
	if sid := rec.GetString("series"); sid != "" {
		if s, exists := seriesMap[sid]; exists {
			seriesDTO = map[string]any{"id": s["id"], "slug": s["slug"], "name": s["name"]}
		}
	}

	// Security invariant: remark, creator, needs_review, and DRAFT translations are strictly excluded.
	item := map[string]any{
		"id":             rec.Id,
		"company_code":   rec.GetString("company_code"),
		"sht_model":      rec.GetString("sht_model"),
		"subtype":        rec.GetString("subtype"),
		"name":           i18n.StringField(resolved, "name"),
		"description":    i18n.StringField(resolved, "description"),
		"lang":           usedLang,
		"series":         seriesDTO,
		"category":       pickDict(rec.GetString("category")),
		"style":          pickDict(rec.GetString("style")),
		"install_method": pickDict(rec.GetString("install_method")),
		"materials":      pickMulti(rec.GetStringSlice("materials")),
		"finishes":       pickMulti(rec.GetStringSlice("finishes")),
		"images":         buildProductImages(rec),
	}
	if variants != nil {
		item["variants"] = variants
	}
	return item, true
}

func variantToMap(v *core.Record) map[string]any {
	numOrNil := func(key string) any {
		val := v.GetFloat(key)
		if val == 0 {
			return nil
		}
		return val
	}
	return map[string]any{
		"id":                  v.Id,
		"variant_code":        v.GetString("variant_code"),
		"size_text":           v.GetString("size_text"),
		"length_mm":           numOrNil("length_mm"),
		"width_mm":            numOrNil("width_mm"),
		"height_mm":           numOrNil("height_mm"),
		"thickness_mm":        numOrNil("thickness_mm"),
		"install_method_code": v.GetString("install_method_code"),
		"is_default":          v.GetBool("is_default"),
		"sort_order":          v.GetInt("sort_order"),
	}
}

func loadVariants(app core.App, productID string) []map[string]any {
	rows, err := app.FindRecordsByFilter(
		"product_variants",
		"product = {:pid}",
		"sort_order,created",
		0,
		0,
		map[string]any{"pid": productID},
	)
	if err != nil {
		return []map[string]any{}
	}
	out := make([]map[string]any, 0, len(rows))
	for _, v := range rows {
		out = append(out, variantToMap(v))
	}
	return out
}

func loadAllVariantsGrouped(app core.App) map[string][]map[string]any {
	rows, err := app.FindRecordsByFilter("product_variants", "1 = 1", "sort_order,created", 0, 0)
	grouped := map[string][]map[string]any{}
	if err != nil {
		return grouped
	}
	for _, v := range rows {
		pid := v.GetString("product")
		if pid == "" {
			continue
		}
		grouped[pid] = append(grouped[pid], variantToMap(v))
	}
	return grouped
}

func RegisterRoutes(app core.App, se *core.ServeEvent) {
	se.Router.GET("/api/klearvoy/public/health", func(e *core.RequestEvent) error {
		return response.OK(e, map[string]any{"status": "ok"})
	})

	se.Router.GET("/api/klearvoy/public/readiness", func(e *core.RequestEvent) error {
		var one int
		if err := app.DB().NewQuery("SELECT 1").Row(&one); err != nil {
			return response.Fail(e, http.StatusServiceUnavailable, "NOT_READY", "Service unavailable")
		}
		return response.OK(e, map[string]any{"status": "ready"})
	})

	se.Router.GET("/api/klearvoy/public/settings", func(e *core.RequestEvent) error {
		return response.OK(e, getCachedPublicSettings(app))
	})

	se.Router.GET("/api/klearvoy/public/dictionaries", func(e *core.RequestEvent) error {
		lang := i18n.ResolveLang(e.Request.URL.Query().Get("lang"))
		dicts, seriesList, err := loadTaxonomy(app)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load dictionaries")
		}
		out := map[string][]map[string]any{
			"categories":      {},
			"styles":          {},
			"finishes":        {},
			"materials":       {},
			"install_methods": {},
			"series":          {},
		}
		for _, d := range dicts {
			item, ok := resolveDictItem(d, lang)
			if !ok {
				continue
			}
			switch d.GetString("type") {
			case "category":
				out["categories"] = append(out["categories"], item)
			case "style":
				out["styles"] = append(out["styles"], item)
			case "finish":
				out["finishes"] = append(out["finishes"], item)
			case "material":
				out["materials"] = append(out["materials"], item)
			case "install_method":
				out["install_methods"] = append(out["install_methods"], item)
			}
		}
		for _, s := range seriesList {
			if item, ok := resolveSeriesItem(s, lang); ok {
				out["series"] = append(out["series"], item)
			}
		}
		return response.OK(e, out)
	})

	se.Router.GET("/api/klearvoy/public/products", func(e *core.RequestEvent) error {
		qv := e.Request.URL.Query()
		lang := i18n.ResolveLang(qv.Get("lang"))
		page, size := parsePageSize(e)
		seriesParam := strings.TrimSpace(qv.Get("series"))
		categoryParam := strings.TrimSpace(qv.Get("category"))
		styleParam := strings.TrimSpace(qv.Get("style"))
		materialParams := parseMultiParam(qv, "material")
		finishParams := parseMultiParam(qv, "finish")
		installParams := parseMultiParam(qv, "install_method", "install")
		keyword := strings.TrimSpace(qv.Get("q"))
		if keyword == "" {
			keyword = strings.TrimSpace(qv.Get("search"))
		}
		keyword = strings.ToLower(keyword)
		if utf8.RuneCountInString(keyword) > 200 {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Search query max length is 200")
		}
		sortBy := strings.TrimSpace(qv.Get("sort"))
		minSizeStr := strings.TrimSpace(qv.Get("min_size"))
		maxSizeStr := strings.TrimSpace(qv.Get("max_size"))
		var minSize, maxSize float64
		hasMin := minSizeStr != ""
		hasMax := maxSizeStr != ""
		if hasMin {
			v, err := strconv.ParseFloat(minSizeStr, 64)
			if err != nil || math.IsNaN(v) || math.IsInf(v, 0) || v < 0 {
				return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid min_size parameter")
			}
			minSize = v
		}
		if hasMax {
			v, err := strconv.ParseFloat(maxSizeStr, 64)
			if err != nil || math.IsNaN(v) || math.IsInf(v, 0) || v < 0 {
				return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid max_size parameter")
			}
			maxSize = v
		}

		dicts, seriesList, err := loadTaxonomy(app)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load taxonomy")
		}
		dictByID := make(map[string]*core.Record, len(dicts))
		for _, d := range dicts {
			dictByID[d.Id] = d
		}
		seriesByID := make(map[string]*core.Record, len(seriesList))
		for _, s := range seriesList {
			seriesByID[s.Id] = s
		}
		dictMap, seriesMap := buildDictAndSeriesMaps(dicts, seriesList, lang)

		records, err := app.FindRecordsByFilter("products", "deleted_at = '' && status = 'ACTIVE'", "-created,company_code", 0, 0)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to query products")
		}

		var sizeMatched map[string]bool
		var variantsByProduct map[string][]map[string]any
		includeVariants := strings.EqualFold(qv.Get("include_variants"), "true")
		if hasMin || hasMax {
			sizeMatched = map[string]bool{}
			if includeVariants {
				variantsByProduct = map[string][]map[string]any{}
			}
			// Load product_variants ONCE for both size filtering and optional DTO embedding.
			vRows, err := app.FindRecordsByFilter("product_variants", "1 = 1", "sort_order,created", 0, 0)
			if err != nil {
				return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load product variants")
			}
			for _, v := range vRows {
				pid := v.GetString("product")
				if includeVariants && pid != "" {
					variantsByProduct[pid] = append(variantsByProduct[pid], variantToMap(v))
				}
				l := v.GetFloat("length_mm")
				if l <= 0 {
					continue
				}
				if hasMin && l < minSize {
					continue
				}
				if hasMax && l > maxSize {
					continue
				}
				sizeMatched[pid] = true
			}
		} else if includeVariants {
			variantsByProduct = loadAllVariantsGrouped(app)
		}

		filtered := make([]map[string]any, 0, len(records))
		for _, rec := range records {
			if sizeMatched != nil && !sizeMatched[rec.Id] {
				continue
			}
			if !seriesMatches(seriesByID[rec.GetString("series")], rec.GetString("series"), seriesParam) {
				continue
			}
			if !dictMatches(dictByID[rec.GetString("category")], rec.GetString("category"), categoryParam) {
				continue
			}
			if !dictMatches(dictByID[rec.GetString("style")], rec.GetString("style"), styleParam) {
				continue
			}
			if !anyDictMatches(dictByID[rec.GetString("install_method")], rec.GetString("install_method"), installParams) {
				continue
			}
			if !anySliceDictMatches(dictByID, rec.GetStringSlice("materials"), materialParams) {
				continue
			}
			if !anySliceDictMatches(dictByID, rec.GetStringSlice("finishes"), finishParams) {
				continue
			}

			var variants []map[string]any
			if includeVariants {
				if vList, ok := variantsByProduct[rec.Id]; ok {
					variants = vList
				} else {
					variants = []map[string]any{}
				}
			}
			dto, ok := toPublicProduct(rec, lang, dictMap, seriesMap, variants)
			if !ok {
				continue
			}
			if keyword != "" {
				code := strings.ToLower(rec.GetString("company_code"))
				name := strings.ToLower(fmt.Sprint(dto["name"]))
				desc := strings.ToLower(fmt.Sprint(dto["description"]))
				if !strings.Contains(code, keyword) && !strings.Contains(name, keyword) && !strings.Contains(desc, keyword) {
					continue
				}
			}
			filtered = append(filtered, dto)
		}

		if sortBy == "code" {
			sort.SliceStable(filtered, func(i, j int) bool {
				return strings.ToLower(fmt.Sprint(filtered[i]["company_code"])) < strings.ToLower(fmt.Sprint(filtered[j]["company_code"]))
			})
		}

		total := len(filtered)
		totalPages := int(math.Ceil(float64(total) / float64(size)))
		start := (page - 1) * size
		if start > total {
			start = total
		}
		end := start + size
		if end > total {
			end = total
		}

		return response.OK(e, map[string]any{
			"items":       filtered[start:end],
			"page":        page,
			"size":        size,
			"total":       total,
			"total_pages": totalPages,
		})
	})

	se.Router.GET("/api/klearvoy/public/legacy-redirect/{kind}/{legacyId}", func(e *core.RequestEvent) error {
		kind := strings.ToLower(strings.TrimSpace(e.Request.PathValue("kind")))
		legacyRaw := strings.TrimSpace(e.Request.PathValue("legacyId"))
		var collection, prefix, requiredStatus string
		switch kind {
		case "products":
			collection, prefix, requiredStatus = "products", "product", "ACTIVE"
		case "cases":
			collection, prefix, requiredStatus = "cases", "case", "PUBLISHED"
		case "news":
			collection, prefix, requiredStatus = "news", "news", "PUBLISHED"
		default:
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Not found")
		}
		if !isAllASCIIDigits(legacyRaw) {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Not found")
		}
		n, err := strconv.ParseInt(legacyRaw, 10, 64)
		if err != nil || n <= 0 {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Not found")
		}
		lang := i18n.ResolveLang(e.Request.URL.Query().Get("lang"))
		pbID := DeterministicLegacyID(prefix, n)
		rec, err := app.FindRecordById(collection, pbID)
		if err != nil || rec == nil || rec.GetString("deleted_at") != "" || rec.GetString("status") != requiredStatus {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Resource not found")
		}
		if _, _, ok := i18n.ResolvePublic(rec.Get("i18n"), lang); !ok {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Resource not found")
		}
		e.Response.Header().Set("Cache-Control", "public, max-age=86400")
		return e.Redirect(http.StatusMovedPermanently, fmt.Sprintf("/%s/%s/%s/", lang, kind, rec.Id))
	})

	se.Router.GET("/api/klearvoy/public/products/{id}", func(e *core.RequestEvent) error {
		id, _ := resolveRecordID(e.Request.PathValue("id"), "product")
		lang := i18n.ResolveLang(e.Request.URL.Query().Get("lang"))
		rec, err := app.FindRecordById("products", id)
		if err != nil || rec == nil || rec.GetString("deleted_at") != "" || rec.GetString("status") != "ACTIVE" {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Product not found")
		}
		dicts, seriesList, err := loadTaxonomy(app)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load taxonomy")
		}
		dictMap, seriesMap := buildDictAndSeriesMaps(dicts, seriesList, lang)
		variants := loadVariants(app, rec.Id)
		dto, ok := toPublicProduct(rec, lang, dictMap, seriesMap, variants)
		if !ok {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Product not found")
		}
		return response.OK(e, dto)
	})

	se.Router.GET("/api/klearvoy/public/cases", func(e *core.RequestEvent) error {
		lang := i18n.ResolveLang(e.Request.URL.Query().Get("lang"))
		sector := strings.TrimSpace(e.Request.URL.Query().Get("sector"))
		page, size := parsePageSize(e)
		records, err := app.FindRecordsByFilter("cases", "deleted_at = '' && status = 'PUBLISHED'", "sort_order,-created", 0, 0)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to query cases")
		}
		items := []map[string]any{}
		for _, rec := range records {
			if sector != "" && !strings.EqualFold(rec.GetString("sector"), sector) {
				continue
			}
			resolved, usedLang, ok := i18n.ResolvePublic(rec.Get("i18n"), lang)
			if !ok {
				continue
			}
			items = append(items, map[string]any{
				"id":          rec.Id,
				"sector":      rec.GetString("sector"),
				"title":       i18n.StringField(resolved, "title"),
				"description": i18n.StringField(resolved, "description"),
				"lang":        usedLang,
				"image":       buildSingleImage(rec),
				"sort_order":  rec.GetInt("sort_order"),
			})
		}
		total := len(items)
		start := (page - 1) * size
		if start > total {
			start = total
		}
		end := start + size
		if end > total {
			end = total
		}
		return response.OK(e, map[string]any{
			"items":       items[start:end],
			"page":        page,
			"size":        size,
			"total":       total,
			"total_pages": int(math.Ceil(float64(total) / float64(size))),
		})
	})

	se.Router.GET("/api/klearvoy/public/cases/{id}", func(e *core.RequestEvent) error {
		id, _ := resolveRecordID(e.Request.PathValue("id"), "case")
		lang := i18n.ResolveLang(e.Request.URL.Query().Get("lang"))
		rec, err := app.FindRecordById("cases", id)
		if err != nil || rec == nil || rec.GetString("deleted_at") != "" || rec.GetString("status") != "PUBLISHED" {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Case not found")
		}
		resolved, usedLang, ok := i18n.ResolvePublic(rec.Get("i18n"), lang)
		if !ok {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Case not found")
		}
		return response.OK(e, map[string]any{
			"id":          rec.Id,
			"sector":      rec.GetString("sector"),
			"title":       i18n.StringField(resolved, "title"),
			"description": i18n.StringField(resolved, "description"),
			"lang":        usedLang,
			"image":       buildSingleImage(rec),
			"sort_order":  rec.GetInt("sort_order"),
		})
	})

	se.Router.GET("/api/klearvoy/public/news", func(e *core.RequestEvent) error {
		qv := e.Request.URL.Query()
		lang := i18n.ResolveLang(qv.Get("lang"))
		category := strings.TrimSpace(qv.Get("category"))
		featuredOnly := strings.EqualFold(qv.Get("featured"), "true")
		page, size := parsePageSize(e)
		records, err := app.FindRecordsByFilter("news", "deleted_at = '' && status = 'PUBLISHED'", "sort_order,-published_at,-created", 0, 0)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to query news")
		}
		items := []map[string]any{}
		for _, rec := range records {
			if category != "" && !strings.EqualFold(rec.GetString("category"), category) {
				continue
			}
			if featuredOnly && !rec.GetBool("featured") {
				continue
			}
			resolved, usedLang, ok := i18n.ResolvePublic(rec.Get("i18n"), lang)
			if !ok {
				continue
			}
			items = append(items, map[string]any{
				"id":           rec.Id,
				"category":     rec.GetString("category"),
				"featured":     rec.GetBool("featured"),
				"title":        i18n.StringField(resolved, "title"),
				"summary":      i18n.StringField(resolved, "summary"),
				"content":      i18n.StringField(resolved, "content"),
				"lang":         usedLang,
				"image":        buildSingleImage(rec),
				"published_at": rec.GetString("published_at"),
				"sort_order":   rec.GetInt("sort_order"),
			})
		}
		total := len(items)
		start := (page - 1) * size
		if start > total {
			start = total
		}
		end := start + size
		if end > total {
			end = total
		}
		return response.OK(e, map[string]any{
			"items":       items[start:end],
			"page":        page,
			"size":        size,
			"total":       total,
			"total_pages": int(math.Ceil(float64(total) / float64(size))),
		})
	})

	se.Router.GET("/api/klearvoy/public/news/{id}", func(e *core.RequestEvent) error {
		id, _ := resolveRecordID(e.Request.PathValue("id"), "news")
		lang := i18n.ResolveLang(e.Request.URL.Query().Get("lang"))
		rec, err := app.FindRecordById("news", id)
		if err != nil || rec == nil || rec.GetString("deleted_at") != "" || rec.GetString("status") != "PUBLISHED" {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "News article not found")
		}
		resolved, usedLang, ok := i18n.ResolvePublic(rec.Get("i18n"), lang)
		if !ok {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "News article not found")
		}
		return response.OK(e, map[string]any{
			"id":           rec.Id,
			"category":     rec.GetString("category"),
			"featured":     rec.GetBool("featured"),
			"title":        i18n.StringField(resolved, "title"),
			"summary":      i18n.StringField(resolved, "summary"),
			"content":      i18n.StringField(resolved, "content"),
			"lang":         usedLang,
			"image":        buildSingleImage(rec),
			"published_at": rec.GetString("published_at"),
			"sort_order":   rec.GetInt("sort_order"),
		})
	})

	se.Router.GET("/api/klearvoy/public/files", func(e *core.RequestEvent) error {
		records, err := app.FindRecordsByFilter("media_files", "1 = 1", "-created", 100, 0)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load files")
		}
		items := make([]map[string]any, 0, len(records))
		for _, r := range records {
			items = append(items, map[string]any{
				"id":            r.Id,
				"original_name": r.GetString("original_name"),
				"file_type":     r.GetString("file_type"),
				"suffix":        r.GetString("suffix"),
				"file_size":     r.GetFloat("file_size"),
				"business_type": r.GetString("business_type"),
				"business_id":   r.GetString("business_id"),
				"sensitive":     r.GetBool("sensitive"),
				"created":       r.GetString("created"),
			})
		}
		return response.OK(e, map[string]any{"items": items})
	})

	se.Router.POST("/api/klearvoy/public/contacts", func(e *core.RequestEvent) error {
		var body struct {
			Name    string `json:"name"`
			Email   string `json:"email"`
			Phone   string `json:"phone"`
			Company string `json:"company"`
			Subject string `json:"subject"`
			Message string `json:"message"`
			Website string `json:"website"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid JSON payload")
		}
		if strings.TrimSpace(body.Website) != "" {
			// Server-side honeypot: silently accept bot submissions without storing or sending mail.
			return response.OK(e, map[string]any{"status": "NEW"})
		}
		name := strings.TrimSpace(body.Name)
		email := strings.TrimSpace(body.Email)
		message := strings.TrimSpace(body.Message)
		if utf8.RuneCountInString(name) < 2 || utf8.RuneCountInString(name) > 100 {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Name must be between 2 and 100 characters")
		}
		if parsed, pErr := mail.ParseAddress(email); pErr != nil || parsed.Address != email || len(email) > 200 || !strings.Contains(email[strings.LastIndex(email, "@")+1:], ".") {
			return response.Fail(e, http.StatusBadRequest, "EMAIL_INVALID", "Valid email is required")
		}
		if utf8.RuneCountInString(message) < 10 || utf8.RuneCountInString(message) > 5000 {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Message must be between 10 and 5000 characters")
		}

		col, err := app.FindCollectionByNameOrId("contacts")
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Contacts collection missing")
		}
		rec := core.NewRecord(col)
		rec.Set("name", name)
		rec.Set("email", email)
		rec.Set("phone", strings.TrimSpace(body.Phone))
		rec.Set("company", strings.TrimSpace(body.Company))
		rec.Set("subject", strings.TrimSpace(body.Subject))
		rec.Set("message", message)
		rec.Set("status", "NEW")
		if err := app.Save(rec); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Unable to submit inquiry with provided details")
		}
		return response.Created(e, map[string]any{"id": rec.Id, "status": "NEW"})
	})

	registerSitemapRoute(app, se)
}
