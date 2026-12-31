package adminapi

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"klearvoy-server/internal/audit"
	"klearvoy-server/internal/auth"
	"klearvoy-server/internal/i18n"
	"klearvoy-server/internal/response"
	"klearvoy-server/internal/settings"
	"klearvoy-server/internal/translate"
)

// SafeCSVCell prevents CSV/Excel formula injection by prefixing cells that start with
// '=', '+', '-', '@', '\t', or '\r' with a single quote.
func SafeCSVCell(val string) string {
	if val == "" {
		return ""
	}
	first := val[0]
	if first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r' {
		return "'" + val
	}
	return val
}

var (
	publishMu      sync.Mutex
	lastPublishReq time.Time
	githubAPIBase  = "https://api.github.com"
)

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

func countRecords(app core.App, collection, filter string) int {
	recs, err := app.FindRecordsByFilter(collection, filter, "", 0, 0)
	if err != nil {
		return 0
	}
	return len(recs)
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

		return response.OK(e, map[string]any{
			"products_active":  countRecords(app, "products", "deleted_at = '' && status = 'ACTIVE'"),
			"products_draft":   countRecords(app, "products", "deleted_at = '' && status = 'DRAFT'"),
			"products_deleted": countRecords(app, "products", "deleted_at != ''"),
			"pending_users":    countRecords(app, "users", "enabled = false"),
			"open_contacts":    countRecords(app, "contacts", "status = 'NEW' || status = 'PROCESSING'"),
			"cases_published":  countRecords(app, "cases", "deleted_at = '' && status = 'PUBLISHED'"),
			"news_published":   countRecords(app, "news", "deleted_at = '' && status = 'PUBLISHED'"),
			"email_pending":    countRecords(app, "email_outbox", "status = 'PENDING'"),
			"i18n_progress":    langStats,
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

		newCode := fmt.Sprintf("%s-COPY-%d", src.GetString("company_code"), time.Now().Unix()%100000)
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
		for _, id := range body.IDs {
			rec, err := app.FindRecordById("products", id)
			if err != nil || rec == nil {
				continue
			}
			rec.Set("deleted_at", now)
			if err := app.Save(rec); err == nil {
				deleted++
			}
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "DELETE", "products", "", fmt.Sprintf("%d items", deleted), "batch soft-delete", e.RealIP())
		return response.OK(e, map[string]any{"deleted": deleted})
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

		if kind == "products" {
			_ = w.Write([]string{"id", "company_code", "sht_model", "status", "name_en", "name_zh", "subtype", "deleted_at"})
			recs, _ := app.FindRecordsByFilter("products", "1 = 1", "company_code", 0, 0)
			for _, r := range recs {
				m, _ := i18n.ParseI18n(r.Get("i18n"))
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
			_ = w.Write([]string{"id", "name", "email", "phone", "company", "subject", "message", "status", "admin_reply", "created"})
			recs, _ := app.FindRecordsByFilter("contacts", "1 = 1", "-created", 0, 0)
			for _, r := range recs {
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
		filter := "1 = 1"
		if col == "products" || col == "cases" || col == "news" {
			filter = "deleted_at = ''"
		}
		recs, err := app.FindRecordsByFilter(col, filter, "-created", 100, 0)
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
			items = append(items, map[string]any{
				"id":    r.Id,
				"label": label,
				"type":  r.GetString("type"),
				"i18n":  m,
			})
		}
		return response.OK(e, map[string]any{"items": items, "langs": i18n.OrderedLangs})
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
		for k, v := range body.Fields {
			if k == "review_status" {
				continue
			}
			entry[k] = v
		}
		entry["review_status"] = body.ReviewStatus
		m[lang] = entry
		rec.Set("i18n", m)
		if err := app.Save(rec); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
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

	se.Router.POST("/api/klearvoy/admin/publish", func(e *core.RequestEvent) error {
		ghToken := strings.TrimSpace(os.Getenv("GITHUB_TOKEN"))
		if ghToken == "" {
			ghToken = strings.TrimSpace(settings.Get(app, "GITHUB_PUBLISH_TOKEN", ""))
		}
		ghRepo := strings.TrimSpace(settings.Get(app, "GITHUB_REPO", "Perspera/klearvoy-main"))
		ghWorkflow := strings.TrimSpace(settings.Get(app, "GITHUB_WORKFLOW_ID", "publish-web.yml"))
		if ghWorkflow == "" {
			ghWorkflow = "publish-web.yml"
		}
		ghRef := strings.TrimSpace(settings.Get(app, "GITHUB_WORKFLOW_REF", "main"))
		if ghRef == "" {
			ghRef = "main"
		}
		if ghToken == "" || ghRepo == "" {
			return response.Fail(
				e,
				http.StatusServiceUnavailable,
				"PUBLISH_NOT_CONFIGURED",
				"尚未配置发布凭据：请在系统设置填写 GITHUB_PUBLISH_TOKEN（Fine-Grained PAT，Actions: Read and write）或在服务端环境变量设置 GITHUB_TOKEN",
			)
		}

		publishMu.Lock()
		if time.Since(lastPublishReq) < time.Minute {
			wait := int(60 - time.Since(lastPublishReq).Seconds())
			publishMu.Unlock()
			return response.OK(e, map[string]any{"debounced": true, "retry_after_sec": wait})
		}
		lastPublishReq = time.Now()
		publishMu.Unlock()

		dispatchBody := map[string]any{"ref": ghRef}
		if pubURL := strings.TrimSpace(os.Getenv("PUBLIC_SITE_URL")); pubURL != "" {
			dispatchBody["inputs"] = map[string]any{"api_base": pubURL}
		}
		endpoint := fmt.Sprintf("%s/repos/%s/actions/workflows/%s/dispatches", strings.TrimRight(githubAPIBase, "/"), ghRepo, ghWorkflow)
		payload, _ := json.Marshal(dispatchBody)
		req, err := http.NewRequestWithContext(e.Request.Context(), http.MethodPost, endpoint, bytes.NewReader(payload))
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		req.Header.Set("Authorization", "Bearer "+ghToken)
		req.Header.Set("Accept", "application/vnd.github+json")
		req.Header.Set("Content-Type", "application/json")
		client := &http.Client{Timeout: 15 * time.Second}
		resp, err := client.Do(req)
		if err != nil {
			return response.Fail(e, http.StatusBadGateway, "PUBLISH_FAILED", err.Error())
		}
		resp.Body.Close()
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return response.Fail(e, http.StatusBadGateway, "PUBLISH_FAILED", fmt.Sprintf("GitHub API returned HTTP %d", resp.StatusCode))
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "UPDATE", "publish", ghWorkflow, ghRepo, "workflow dispatch ref="+ghRef, e.RealIP())
		return response.OK(e, map[string]any{"triggered": true, "workflow": ghWorkflow, "ref": ghRef})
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
	registerCRUDRoutes(app, se, requireAdmin)
}
