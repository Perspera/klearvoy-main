package adminapi

import (
	"bytes"
	"crypto/rand"
	"encoding/csv"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/filesystem"
	"klearvoy-server/internal/audit"
	"klearvoy-server/internal/auth"
	"klearvoy-server/internal/i18n"
	"klearvoy-server/internal/response"
	"klearvoy-server/internal/settings"
	"klearvoy-server/internal/translate"
)

// SafeCSVCell prevents CSV/Excel formula injection by prefixing cells that start with
// '=', '+', '-', '@', '\t', '\r', or '\n' (or whose leading whitespace precedes a formula
// trigger character) with a single quote.
func SafeCSVCell(val string) string {
	if val == "" {
		return ""
	}
	first := val[0]
	if first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r' || first == '\n' {
		return "'" + val
	}
	trimmed := strings.TrimLeft(val, " \t\r\n")
	if trimmed != "" {
		tf := trimmed[0]
		if tf == '=' || tf == '+' || tf == '-' || tf == '@' {
			return "'" + val
		}
	}
	return val
}

func actorInfo(e *core.RequestEvent) (string, string) {
	if e.Auth != nil {
		name := e.Auth.GetString("name")
		if name == "" {
			name = e.Auth.GetString("email")
		}
		return e.Auth.Id, name
	}
	return "", "admin"
}

func countTableRows(app core.App, table, whereSQL string, params dbx.Params) int {
	query := "SELECT COUNT(*) FROM " + table
	if strings.TrimSpace(whereSQL) != "" {
		query += " WHERE " + whereSQL
	}
	var count int
	q := app.DB().NewQuery(query)
	if len(params) > 0 {
		q = q.Bind(params)
	}
	if err := q.Row(&count); err != nil {
		app.Logger().Warn("countTableRows query failed", "table", table, "error", err)
		return 0
	}
	return count
}

func countRecords(app core.App, collection, filter string) int {
	switch collection {
	case "products":
		switch filter {
		case "deleted_at = '' && status = 'ACTIVE'":
			return countTableRows(app, "products", "deleted_at = '' AND status = 'ACTIVE'", nil)
		case "deleted_at = '' && status = 'DRAFT'":
			return countTableRows(app, "products", "deleted_at = '' AND status = 'DRAFT'", nil)
		case "deleted_at != ''":
			return countTableRows(app, "products", "deleted_at != ''", nil)
		}
	case "users":
		if filter == "enabled = false" {
			return countTableRows(app, "users", "enabled = 0", nil)
		}
	case "contacts":
		if filter == "status = 'NEW' || status = 'PROCESSING'" {
			return countTableRows(app, "contacts", "status IN ('NEW', 'PROCESSING')", nil)
		}
	case "cases":
		if filter == "deleted_at = '' && status = 'PUBLISHED'" {
			return countTableRows(app, "cases", "deleted_at = '' AND status = 'PUBLISHED'", nil)
		}
	case "news":
		if filter == "deleted_at = '' && status = 'PUBLISHED'" {
			return countTableRows(app, "news", "deleted_at = '' AND status = 'PUBLISHED'", nil)
		}
	case "email_outbox":
		if filter == "status = 'PENDING'" {
			return countTableRows(app, "email_outbox", "status = 'PENDING'", nil)
		}
		if filter == "status = 'FAILED'" {
			return countTableRows(app, "email_outbox", "status = 'FAILED'", nil)
		}
	}
	recs, err := app.FindRecordsByFilter(collection, filter, "", 0, 0)
	if err != nil {
		return 0
	}
	return len(recs)
}

func isSafeMediaURL(raw string) bool {
	s := strings.TrimSpace(raw)
	if s == "" {
		return true
	}
	if strings.ContainsAny(s, "\\\r\n\t\x00") {
		return false
	}
	lower := strings.ToLower(s)
	if strings.HasPrefix(lower, "javascript:") || strings.HasPrefix(lower, "data:") || strings.HasPrefix(lower, "vbscript:") {
		return false
	}
	if strings.HasPrefix(s, "/") {
		return !strings.HasPrefix(s, "//")
	}
	u, err := url.Parse(s)
	if err != nil {
		return false
	}
	scheme := strings.ToLower(u.Scheme)
	return (scheme == "https" || scheme == "http") && u.Host != ""
}

func allowedTranslationFields(col string, rec *core.Record) map[string]bool {
	switch col {
	case "products", "series":
		return map[string]bool{"name": true, "description": true}
	case "cases":
		return map[string]bool{"title": true, "description": true}
	case "news":
		return map[string]bool{"title": true, "summary": true, "content": true}
	case "dictionaries":
		if rec != nil && rec.GetString("type") == "style" {
			return map[string]bool{
				"name": true, "description": true, "style_keywords": true,
				"target_customers": true, "price_positioning": true, "design_features": true,
			}
		}
		return map[string]bool{"name": true, "description": true}
	default:
		return map[string]bool{"name": true, "description": true}
	}
}

func RegisterRoutes(app core.App, se *core.ServeEvent) {
	requireAdmin := auth.RequireAdmin(app)

	se.Router.GET("/api/klearvoy/admin/dashboard/summary", func(e *core.RequestEvent) error {
		langStats := map[string]map[string]int{}
		for _, l := range i18n.OrderedLangs {
			langStats[l] = map[string]int{"reviewed": 0, "draft": 0}
		}
		for _, col := range []string{"products", "series", "dictionaries", "cases", "news"} {
			filter := "1 = 1"
			if col == "products" || col == "cases" || col == "news" {
				filter = "deleted_at = ''"
			}
			recs, err := app.FindRecordsByFilter(col, filter, "", 0, 0)
			if err != nil {
				continue
			}
			for _, rec := range recs {
				m, err := i18n.ParseI18n(rec.Get("i18n"))
				if err != nil {
					continue
				}
				for _, l := range i18n.OrderedLangs {
					if entry, ok := m[l]; ok {
						if st, _ := entry["review_status"].(string); st == i18n.StatusReviewed {
							langStats[l]["reviewed"]++
						} else {
							langStats[l]["draft"]++
						}
					}
				}
			}
		}

		now := time.Now().UTC()
		monthKey := func(t time.Time) string { return t.Format("2006-01") }
		curMonth := monthKey(now)
		months := make([]string, 0, 6)
		trendMap := make(map[string]map[string]any, 6)
		for i := 5; i >= 0; i-- {
			mk := monthKey(time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -i, 0))
			months = append(months, mk)
			trendMap[mk] = map[string]any{"month": mk, "products": 0, "contacts": 0, "users": 0}
		}
		bump := func(col string, created string) {
			if len(created) < 7 {
				return
			}
			mk := created[:7]
			if slot, ok := trendMap[mk]; ok {
				slot[col] = slot[col].(int) + 1
			}
		}
		prodThisMonth, contactThisMonth, userThisMonth := 0, 0, 0
		if recs, err := app.FindRecordsByFilter("products", "deleted_at = ''", "-updated", 0, 0); err == nil {
			for _, r := range recs {
				c := r.GetString("created")
				bump("products", c)
				if strings.HasPrefix(c, curMonth) {
					prodThisMonth++
				}
			}
		}
		if recs, err := app.FindRecordsByFilter("contacts", "1 = 1", "-created", 0, 0); err == nil {
			for _, r := range recs {
				c := r.GetString("created")
				bump("contacts", c)
				if strings.HasPrefix(c, curMonth) {
					contactThisMonth++
				}
			}
		}
		if recs, err := app.FindRecordsByFilter("users", "1 = 1", "-created", 0, 0); err == nil {
			for _, r := range recs {
				c := r.GetString("created")
				bump("users", c)
				if strings.HasPrefix(c, curMonth) {
					userThisMonth++
				}
			}
		}
		trends := make([]map[string]any, 0, 6)
		for _, mk := range months {
			trends = append(trends, trendMap[mk])
		}

		recentContacts := []map[string]any{}
		if recs, err := app.FindRecordsByFilter("contacts", "status = 'NEW' || status = 'PROCESSING'", "-created", 5, 0); err == nil {
			for _, r := range recs {
				recentContacts = append(recentContacts, map[string]any{
					"id":      r.Id,
					"name":    r.GetString("name"),
					"email":   r.GetString("email"),
					"subject": r.GetString("subject"),
					"status":  r.GetString("status"),
					"created": r.GetString("created"),
				})
			}
		}
		recentProducts := []map[string]any{}
		if recs, err := app.FindRecordsByFilter("products", "deleted_at = ''", "-updated", 5, 0); err == nil {
			for _, r := range recs {
				m, _ := i18n.ParseI18n(r.Get("i18n"))
				recentProducts = append(recentProducts, map[string]any{
					"id":           r.Id,
					"company_code": r.GetString("company_code"),
					"name_zh":      i18n.StringField(m["zh"], "name"),
					"name_en":      i18n.StringField(m["en"], "name"),
					"status":       r.GetString("status"),
					"updated":      r.GetString("updated"),
				})
			}
		}

		return response.OK(e, map[string]any{
			"products_active":     countRecords(app, "products", "deleted_at = '' && status = 'ACTIVE'"),
			"products_draft":      countRecords(app, "products", "deleted_at = '' && status = 'DRAFT'"),
			"products_deleted":    countRecords(app, "products", "deleted_at != ''"),
			"products_this_month": prodThisMonth,
			"pending_users":       countRecords(app, "users", "enabled = false"),
			"users_this_month":    userThisMonth,
			"open_contacts":       countRecords(app, "contacts", "status = 'NEW' || status = 'PROCESSING'"),
			"contacts_this_month": contactThisMonth,
			"cases_published":     countRecords(app, "cases", "deleted_at = '' && status = 'PUBLISHED'"),
			"news_published":      countRecords(app, "news", "deleted_at = '' && status = 'PUBLISHED'"),
			"email_pending":       countRecords(app, "email_outbox", "status = 'PENDING'"),
			"i18n_progress":       langStats,
			"trends":              trends,
			"recent_contacts":     recentContacts,
			"recent_products":     recentProducts,
		})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/products/{id}/copy", func(e *core.RequestEvent) error {
		srcID := e.Request.PathValue("id")
		src, err := app.FindRecordById("products", srcID)
		if err != nil || src == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Product not found")
		}
		prodCol, err := app.FindCollectionByNameOrId("products")
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Products collection missing")
		}
		varCol, err := app.FindCollectionByNameOrId("product_variants")
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "Product variants collection missing")
		}
		variants, _ := app.FindRecordsByFilter("product_variants", "product = {:pid}", "sort_order", 0, 0, map[string]any{"pid": srcID})

		baseCode := src.GetString("company_code")
		if len(baseCode) > 84 {
			baseCode = baseCode[:84]
		}
		var randBuf [3]byte
		_, _ = rand.Read(randBuf[:])
		newCode := fmt.Sprintf("%s-COPY-%s", baseCode, strings.ToUpper(hex.EncodeToString(randBuf[:])))

		var clonedFiles []*filesystem.File
		if pbImgs := src.GetStringSlice("images"); len(pbImgs) > 0 {
			if fsys, fsErr := app.NewFilesystem(); fsErr == nil {
				defer fsys.Close()
				basePath := src.BaseFilesPath()
				for _, name := range pbImgs {
					if name == "" {
						continue
					}
					if f, fErr := fsys.GetReuploadableFile(basePath+"/"+name, false); fErr == nil && f != nil {
						clonedFiles = append(clonedFiles, f)
					}
				}
			}
		}

		var copied *core.Record
		txErr := app.RunInTransaction(func(txApp core.App) error {
			rec := core.NewRecord(prodCol)
			rec.Set("company_code", newCode)
			rec.Set("sht_model", src.GetString("sht_model"))
			rec.Set("series", src.GetString("series"))
			rec.Set("category", src.GetString("category"))
			rec.Set("style", src.GetString("style"))
			rec.Set("install_method", src.GetString("install_method"))
			rec.Set("materials", src.GetStringSlice("materials"))
			rec.Set("finishes", src.GetStringSlice("finishes"))
			rec.Set("subtype", src.GetString("subtype"))
			rec.Set("status", "DRAFT")
			rec.Set("needs_review", true)
			rec.Set("remark", src.GetString("remark"))
			rec.Set("legacy_images", src.Get("legacy_images"))
			if len(clonedFiles) > 0 {
				rec.Set("images", clonedFiles)
			}
			rec.Set("i18n", src.Get("i18n"))
			if err := txApp.Save(rec); err != nil {
				return err
			}
			for _, v := range variants {
				nv := core.NewRecord(varCol)
				nv.Set("product", rec.Id)
				nv.Set("variant_code", v.GetString("variant_code"))
				nv.Set("size_text", v.GetString("size_text"))
				nv.Set("length_mm", v.GetFloat("length_mm"))
				nv.Set("width_mm", v.GetFloat("width_mm"))
				nv.Set("height_mm", v.GetFloat("height_mm"))
				nv.Set("thickness_mm", v.GetFloat("thickness_mm"))
				nv.Set("install_method_code", v.GetString("install_method_code"))
				nv.Set("is_default", v.GetBool("is_default"))
				nv.Set("needs_review", v.GetBool("needs_review"))
				nv.Set("sort_order", v.GetInt("sort_order"))
				if err := txApp.Save(nv); err != nil {
					return err
				}
			}
			copied = rec
			return nil
		})
		if txErr != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", txErr.Error())
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "CREATE", "products", copied.Id, newCode, "copied from "+srcID, e.RealIP())
		return response.Created(e, map[string]any{"id": copied.Id, "company_code": newCode, "variants_copied": len(variants)})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/products/batch-delete", func(e *core.RequestEvent) error {
		var body struct {
			IDs []string `json:"ids"`
		}
		if err := e.BindBody(&body); err != nil || len(body.IDs) == 0 {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "ids array is required")
		}
		now := time.Now().UTC().Format("2006-01-02 15:04:05.000Z")
		deleted := 0
		failed := []map[string]string{}
		for _, id := range body.IDs {
			rec, err := app.FindRecordById("products", id)
			if err != nil || rec == nil {
				failed = append(failed, map[string]string{"id": id, "error": "产品不存在"})
				continue
			}
			rec.Set("deleted_at", now)
			if err := app.Save(rec); err != nil {
				failed = append(failed, map[string]string{"id": id, "error": err.Error()})
				continue
			}
			deleted++
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "DELETE", "products", "", fmt.Sprintf("%d items", deleted), "batch soft-delete", e.RealIP())
		return response.OK(e, map[string]any{"deleted": deleted, "failed": failed})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/{type}/{id}/restore", func(e *core.RequestEvent) error {
		col := e.Request.PathValue("type")
		id := e.Request.PathValue("id")
		if col != "products" && col != "cases" && col != "news" {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Unsupported restore type")
		}
		rec, err := app.FindRecordById(col, id)
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Record not found")
		}
		rec.Set("deleted_at", "")
		if err := app.Save(rec); err != nil {
			return response.Fail(e, http.StatusConflict, "CONFLICT", err.Error())
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "RESTORE", col, rec.Id, rec.Id, "restored from trash", e.RealIP())
		return response.OK(e, map[string]any{"id": rec.Id, "restored": true})
	}).BindFunc(requireAdmin)

	se.Router.DELETE("/api/klearvoy/admin/products/{id}/purge", func(e *core.RequestEvent) error {
		id := e.Request.PathValue("id")
		rec, err := app.FindRecordById("products", id)
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Product not found")
		}
		code := rec.GetString("company_code")
		if err := app.Delete(rec); err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "PURGE", "products", id, code, "physically purged", e.RealIP())
		return response.OK(e, map[string]any{"id": id, "purged": true})
	}).BindFunc(requireAdmin)

	se.Router.GET("/api/klearvoy/admin/export/{kind}", func(e *core.RequestEvent) error {
		kind := e.Request.PathValue("kind")
		if kind != "products" && kind != "contacts" {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Export kind must be products or contacts")
		}
		var buf bytes.Buffer
		// UTF-8 BOM for Excel compatibility
		buf.Write([]byte{0xEF, 0xBB, 0xBF})
		w := csv.NewWriter(&buf)

		qv := e.Request.URL.Query()
		if kind == "products" {
			q := strings.ToLower(strings.TrimSpace(qv.Get("q")))
			status := strings.ToUpper(strings.TrimSpace(qv.Get("status")))
			series := strings.TrimSpace(qv.Get("series"))
			category := strings.TrimSpace(qv.Get("category"))
			material := strings.TrimSpace(qv.Get("material"))
			deletedMode := strings.ToLower(strings.TrimSpace(qv.Get("deleted")))
			filter := "deleted_at = ''"
			if deletedMode == "only" {
				filter = "deleted_at != ''"
			} else if deletedMode == "all" {
				filter = "1 = 1"
			}
			_ = w.Write([]string{"id", "company_code", "sht_model", "status", "name_en", "name_zh", "subtype", "deleted_at"})
			recs, err := app.FindRecordsByFilter("products", filter, "company_code", 0, 0)
			if err != nil {
				return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
			}
			for _, r := range recs {
				if status != "" && r.GetString("status") != status {
					continue
				}
				if series != "" && r.GetString("series") != series {
					continue
				}
				if category != "" && r.GetString("category") != category {
					continue
				}
				if material != "" {
					matched := false
					for _, mid := range r.GetStringSlice("materials") {
						if mid == material {
							matched = true
							break
						}
					}
					if !matched {
						continue
					}
				}
				m, _ := i18n.ParseI18n(r.Get("i18n"))
				if q != "" {
					hay := strings.ToLower(strings.Join([]string{
						r.GetString("company_code"),
						r.GetString("sht_model"),
						i18n.StringField(m["en"], "name"),
						i18n.StringField(m["zh"], "name"),
					}, " "))
					if !strings.Contains(hay, q) {
						continue
					}
				}
				_ = w.Write([]string{
					SafeCSVCell(r.Id),
					SafeCSVCell(r.GetString("company_code")),
					SafeCSVCell(r.GetString("sht_model")),
					SafeCSVCell(r.GetString("status")),
					SafeCSVCell(i18n.StringField(m["en"], "name")),
					SafeCSVCell(i18n.StringField(m["zh"], "name")),
					SafeCSVCell(r.GetString("subtype")),
					SafeCSVCell(r.GetString("deleted_at")),
				})
			}
		} else {
			q := strings.ToLower(strings.TrimSpace(qv.Get("q")))
			status := strings.ToUpper(strings.TrimSpace(qv.Get("status")))
			_ = w.Write([]string{"id", "name", "email", "phone", "company", "subject", "message", "status", "admin_reply", "created"})
			recs, err := app.FindRecordsByFilter("contacts", "1 = 1", "-created", 0, 0)
			if err != nil {
				return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
			}
			for _, r := range recs {
				if status != "" && r.GetString("status") != status {
					continue
				}
				if q != "" {
					hay := strings.ToLower(r.GetString("name") + " " + r.GetString("email") + " " + r.GetString("company") + " " + r.GetString("subject"))
					if !strings.Contains(hay, q) {
						continue
					}
				}
				_ = w.Write([]string{
					SafeCSVCell(r.Id),
					SafeCSVCell(r.GetString("name")),
					SafeCSVCell(r.GetString("email")),
					SafeCSVCell(r.GetString("phone")),
					SafeCSVCell(r.GetString("company")),
					SafeCSVCell(r.GetString("subject")),
					SafeCSVCell(r.GetString("message")),
					SafeCSVCell(r.GetString("status")),
					SafeCSVCell(r.GetString("admin_reply")),
					SafeCSVCell(r.GetString("created")),
				})
			}
		}
		w.Flush()
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "EXPORT", kind, "", kind+".csv", "csv export", e.RealIP())

		e.Response.Header().Set("Content-Type", "text/csv; charset=utf-8")
		e.Response.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s.csv"`, kind))
		return e.Blob(http.StatusOK, "text/csv; charset=utf-8", buf.Bytes())
	}).BindFunc(requireAdmin)

	se.Router.GET("/api/klearvoy/admin/translations/{type}", func(e *core.RequestEvent) error {
		col := e.Request.PathValue("type")
		if !translate.AllowedEntityTypes[col] {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Unsupported translation type")
		}
		qv := e.Request.URL.Query()
		q := strings.ToLower(strings.TrimSpace(qv.Get("q")))
		filter := "1 = 1"
		if col == "products" || col == "cases" || col == "news" {
			filter = "deleted_at = ''"
		}
		recs, err := app.FindRecordsByFilter(col, filter, "-created", 0, 0)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		items := make([]map[string]any, 0, len(recs))
		for _, r := range recs {
			m, _ := i18n.ParseI18n(r.Get("i18n"))
			label := r.Id
			for _, k := range []string{"company_code", "slug", "code"} {
				if v := r.GetString(k); v != "" {
					label = v
					break
				}
			}
			if q != "" {
				hay := strings.ToLower(strings.Join([]string{
					label,
					i18n.StringField(m["en"], "name"),
					i18n.StringField(m["zh"], "name"),
					i18n.StringField(m["en"], "title"),
					i18n.StringField(m["zh"], "title"),
				}, " "))
				if !strings.Contains(hay, q) {
					continue
				}
			}
			items = append(items, map[string]any{
				"id":    r.Id,
				"label": label,
				"type":  r.GetString("type"),
				"i18n":  m,
			})
		}
		aiEnabled, _, aiModel, _ := translate.LoadConfig(app)
		total := len(items)
		if strings.EqualFold(qv.Get("size"), "all") {
			return response.OK(e, map[string]any{
				"items":       items,
				"total":       total,
				"page":        1,
				"size":        total,
				"total_pages": 1,
				"langs":       i18n.OrderedLangs,
				"ai_enabled":  aiEnabled,
				"ai_model":    aiModel,
			})
		}
		page, _ := strconv.Atoi(qv.Get("page"))
		if page < 1 {
			page = 1
		}
		size, _ := strconv.Atoi(qv.Get("size"))
		if size < 1 {
			size = 50
		}
		if size > 500 {
			size = 500
		}
		paged := paginateSlice(items, page, size)
		paged["langs"] = i18n.OrderedLangs
		paged["ai_enabled"] = aiEnabled
		paged["ai_model"] = aiModel
		return response.OK(e, paged)
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/translations/{type}/{id}/generate", func(e *core.RequestEvent) error {
		col := e.Request.PathValue("type")
		id := e.Request.PathValue("id")
		var body struct {
			SourceLang  string   `json:"source_lang"`
			TargetLangs []string `json:"target_langs"`
		}
		_ = e.BindBody(&body)
		updated, skipped, err := translate.Generate(e.Request.Context(), app, col, id, body.SourceLang, body.TargetLangs)
		if err != nil {
			switch {
			case errors.Is(err, translate.ErrNotConfigured):
				return response.Fail(e, http.StatusServiceUnavailable, "TRANSLATION_NOT_CONFIGURED", err.Error())
			case errors.Is(err, translate.ErrInProgress):
				return response.Fail(e, http.StatusConflict, "TRANSLATION_IN_PROGRESS", err.Error())
			case errors.Is(err, translate.ErrSSRFBlocked):
				return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
			default:
				return response.Fail(e, http.StatusBadGateway, "TRANSLATION_UNAVAILABLE", err.Error())
			}
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "TRANSLATE", col, id, id, fmt.Sprintf("updated=%v skipped=%v", updated, skipped), e.RealIP())
		return response.OK(e, map[string]any{"updated": updated, "skipped_reviewed": skipped})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/translations/{type}/{id}/{lang}/review", func(e *core.RequestEvent) error {
		col := e.Request.PathValue("type")
		id := e.Request.PathValue("id")
		lang := strings.ToLower(strings.TrimSpace(e.Request.PathValue("lang")))
		if !translate.AllowedEntityTypes[col] {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Unsupported translation type")
		}
		if !i18n.IsSupportedLang(lang) {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Unsupported language code")
		}
		var body struct {
			ReviewStatus string         `json:"review_status"`
			Fields       map[string]any `json:"fields"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid JSON body")
		}
		if body.ReviewStatus != i18n.StatusDraft && body.ReviewStatus != i18n.StatusReviewed {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "review_status must be DRAFT or REVIEWED")
		}
		rec, err := app.FindRecordById(col, id)
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "Record not found")
		}
		m, err := i18n.ParseI18n(rec.Get("i18n"))
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		entry := m[lang]
		if entry == nil {
			entry = map[string]any{}
		}
		allowed := allowedTranslationFields(col, rec)
		for k, v := range body.Fields {
			if k == "review_status" || !allowed[k] {
				continue
			}
			if str, ok := v.(string); ok {
				entry[k] = str
			}
		}
		entry["review_status"] = body.ReviewStatus
		m[lang] = entry
		rec.Set("i18n", m)
		if err := app.Save(rec); err != nil {
			app.Logger().Warn("translation review save failed", "collection", col, "id", id, "error", err)
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "译文保存失败，请检查字段内容")
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "UPDATE", col, id, id, fmt.Sprintf("lang=%s status=%s", lang, body.ReviewStatus), e.RealIP())
		return response.OK(e, map[string]any{"id": id, "lang": lang, "entry": entry})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/translations/test", func(e *core.RequestEvent) error {
		reply, err := translate.TestConnection(e.Request.Context(), app)
		if err != nil {
			if errors.Is(err, translate.ErrNotConfigured) {
				return response.Fail(e, http.StatusServiceUnavailable, "TRANSLATION_NOT_CONFIGURED", err.Error())
			}
			return response.Fail(e, http.StatusBadGateway, "TRANSLATION_UNAVAILABLE", err.Error())
		}
		return response.OK(e, map[string]any{"reply": reply})
	}).BindFunc(requireAdmin)

	se.Router.GET("/api/klearvoy/admin/health/readiness", func(e *core.RequestEvent) error {
		dataDir := app.DataDir()
		fileSize := func(name string) int64 {
			if st, err := os.Stat(filepath.Join(dataDir, name)); err == nil {
				return st.Size()
			}
			return 0
		}
		enabled, _, model, _ := translate.LoadConfig(app)
		return response.OK(e, map[string]any{
			"status":              "ready",
			"db_size_bytes":       fileSize("data.db"),
			"wal_size_bytes":      fileSize("data.db-wal"),
			"s3_configured":       app.Settings().S3.Enabled,
			"smtp_configured":     app.Settings().SMTP.Enabled,
			"mail_enabled":        settings.GetBool(app, "MAIL_ENABLED", false),
			"translation_enabled": enabled,
			"translation_model":   model,
			"email_pending":       countRecords(app, "email_outbox", "status = 'PENDING'"),
			"email_failed":        countRecords(app, "email_outbox", "status = 'FAILED'"),
		})
	}).BindFunc(requireAdmin)

	registerMailRoutes(app, se, requireAdmin)
	registerMediaOpsRoutes(app, se, requireAdmin)
	registerCRUDRoutes(app, se, requireAdmin)
}
