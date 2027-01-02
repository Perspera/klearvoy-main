package adminapi

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"klearvoy-server/internal/audit"
	"klearvoy-server/internal/i18n"
	"klearvoy-server/internal/response"
	"klearvoy-server/internal/settings"
	"klearvoy-server/internal/workflow"
)

func registerOpsCRUDRoutes(app core.App, se *core.ServeEvent, requireAdmin func(*core.RequestEvent) error) {
	// ==================== CONTACTS ====================
	se.Router.GET("/api/klearvoy/admin/contacts", func(e *core.RequestEvent) error {
		status := strings.ToUpper(strings.TrimSpace(e.Request.URL.Query().Get("status")))
		q := strings.ToLower(strings.TrimSpace(e.Request.URL.Query().Get("q")))
		page, size := parseAdminPage(e)
		records, err := app.FindRecordsByFilter("contacts", "1 = 1", "-created", 0, 0)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		openCount := 0
		counts := map[string]int{"all": len(records), "NEW": 0, "PROCESSING": 0, "REPLIED": 0, "CLOSED": 0}
		items := make([]map[string]any, 0, len(records))
		for _, r := range records {
			st := r.GetString("status")
			counts[st]++
			if st == "NEW" || st == "PROCESSING" {
				openCount++
			}
			if status != "" && st != status {
				continue
			}
			if q != "" {
				hay := strings.ToLower(r.GetString("name") + " " + r.GetString("email") + " " + r.GetString("company") + " " + r.GetString("subject"))
				if !strings.Contains(hay, q) {
					continue
				}
			}
			items = append(items, map[string]any{
				"id":          r.Id,
				"name":        r.GetString("name"),
				"email":       r.GetString("email"),
				"phone":       r.GetString("phone"),
				"company":     r.GetString("company"),
				"subject":     r.GetString("subject"),
				"message":     r.GetString("message"),
				"status":      st,
				"admin_reply": r.GetString("admin_reply"),
				"replied_by":  r.GetString("replied_by"),
				"replied_at":  r.GetString("replied_at"),
				"created":     r.GetString("created"),
				"updated":     r.GetString("updated"),
			})
		}
		res := paginateSlice(items, page, size)
		res["open_count"] = openCount
		res["counts"] = counts
		return response.OK(e, res)
	}).BindFunc(requireAdmin)

	se.Router.DELETE("/api/klearvoy/admin/contacts/{id}", func(e *core.RequestEvent) error {
		id := e.Request.PathValue("id")
		rec, err := app.FindRecordById("contacts", id)
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "询盘不存在")
		}
		if err := app.Delete(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "DELETE", "contacts", id, rec.GetString("email"), "deleted contact", e.RealIP())
		return response.OK(e, map[string]any{"id": id, "deleted": true})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/contacts/batch-status", func(e *core.RequestEvent) error {
		var body struct {
			IDs    []string `json:"ids"`
			Status string   `json:"status"`
		}
		if err := e.BindBody(&body); err != nil || len(body.IDs) == 0 {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请选择要操作的询盘")
		}
		st := strings.ToUpper(strings.TrimSpace(body.Status))
		if st != "NEW" && st != "PROCESSING" && st != "REPLIED" && st != "CLOSED" {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "无效的询盘状态")
		}
		updated := 0
		failed := []map[string]string{}
		for _, id := range body.IDs {
			rec, err := app.FindRecordById("contacts", id)
			if err != nil || rec == nil {
				failed = append(failed, map[string]string{"id": id, "error": "询盘不存在"})
				continue
			}
			rec.Set("status", st)
			if err := app.Save(rec); err != nil {
				failed = append(failed, map[string]string{"id": id, "error": err.Error()})
				continue
			}
			updated++
		}
		return response.OK(e, map[string]any{"updated": updated, "status": st, "failed": failed})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/contacts/batch-delete", func(e *core.RequestEvent) error {
		var body struct {
			IDs []string `json:"ids"`
		}
		if err := e.BindBody(&body); err != nil || len(body.IDs) == 0 {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请选择要删除的询盘")
		}
		deleted := 0
		failed := []map[string]string{}
		for _, id := range body.IDs {
			rec, err := app.FindRecordById("contacts", id)
			if err != nil || rec == nil {
				failed = append(failed, map[string]string{"id": id, "error": "询盘不存在"})
				continue
			}
			if err := app.Delete(rec); err != nil {
				failed = append(failed, map[string]string{"id": id, "error": err.Error()})
				continue
			}
			deleted++
		}
		return response.OK(e, map[string]any{"deleted": deleted, "failed": failed})
	}).BindFunc(requireAdmin)

	se.Router.PATCH("/api/klearvoy/admin/contacts/{id}", func(e *core.RequestEvent) error {
		id := e.Request.PathValue("id")
		rec, err := app.FindRecordById("contacts", id)
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "询盘不存在")
		}
		var body struct {
			Status          *string `json:"status"`
			AdminReply      *string `json:"admin_reply"`
			ExpectedUpdated string  `json:"expected_updated"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请求体格式无效")
		}
		if ok, cur := workflow.CheckContactExpectedUpdated(rec, body.ExpectedUpdated); !ok {
			return response.Fail(e, http.StatusConflict, "CONFLICT", "该询盘已被其他人修改（当前版本："+cur+"），请刷新后再试")
		}
		if body.Status != nil {
			rec.Set("status", strings.ToUpper(strings.TrimSpace(*body.Status)))
		}
		if body.AdminReply != nil {
			rec.Set("admin_reply", *body.AdminReply)
			_, opName := actorInfo(e)
			rec.Set("replied_by", opName)
		}
		if err := app.Save(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		return response.OK(e, map[string]any{
			"id":          rec.Id,
			"status":      rec.GetString("status"),
			"admin_reply": rec.GetString("admin_reply"),
			"replied_by":  rec.GetString("replied_by"),
			"replied_at":  rec.GetString("replied_at"),
			"updated":     rec.GetString("updated"),
		})
	}).BindFunc(requireAdmin)

	// ==================== USERS ====================
	se.Router.GET("/api/klearvoy/admin/users", func(e *core.RequestEvent) error {
		qv := e.Request.URL.Query()
		q := strings.ToLower(strings.TrimSpace(qv.Get("q")))
		pendingOnly := strings.EqualFold(qv.Get("pending"), "true")
		page, size := parseAdminPage(e)
		records, err := app.FindRecordsByFilter("users", "1 = 1", "-created", 0, 0)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		pendingCount := 0
		items := make([]map[string]any, 0, len(records))
		for _, u := range records {
			enabled := u.GetBool("enabled")
			if !enabled {
				pendingCount++
			}
			if pendingOnly && enabled {
				continue
			}
			if q != "" {
				hay := strings.ToLower(strings.Join([]string{
					u.GetString("email"),
					u.GetString("name"),
					u.GetString("company"),
					u.GetString("country"),
				}, " "))
				if !strings.Contains(hay, q) {
					continue
				}
			}
			items = append(items, map[string]any{
				"id":             u.Id,
				"email":          u.GetString("email"),
				"name":           u.GetString("name"),
				"phone":          u.GetString("phone"),
				"company":        u.GetString("company"),
				"country":        u.GetString("country"),
				"position":       u.GetString("position"),
				"source_channel": u.GetString("source_channel"),
				"role":           u.GetString("role"),
				"enabled":        enabled,
				"created":        u.GetString("created"),
				"updated":        u.GetString("updated"),
			})
		}
		res := paginateSlice(items, page, size)
		res["pending_count"] = pendingCount
		return response.OK(e, res)
	}).BindFunc(requireAdmin)

	se.Router.PATCH("/api/klearvoy/admin/users/{id}", func(e *core.RequestEvent) error {
		id := e.Request.PathValue("id")
		rec, err := app.FindRecordById("users", id)
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "用户不存在")
		}
		var body struct {
			Role     *string `json:"role"`
			Enabled  *bool   `json:"enabled"`
			Name     *string `json:"name"`
			Password *string `json:"password"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请求体格式无效")
		}
		if body.Role != nil {
			r := strings.ToUpper(strings.TrimSpace(*body.Role))
			if r != "USER" && r != "ADMIN" {
				return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "角色仅允许 USER 或 ADMIN")
			}
			rec.Set("role", r)
		}
		if body.Enabled != nil {
			rec.Set("enabled", *body.Enabled)
		}
		if body.Name != nil {
			rec.Set("name", strings.TrimSpace(*body.Name))
		}
		if body.Password != nil && *body.Password != "" {
			if len(*body.Password) < 12 || len(*body.Password) > 72 {
				return response.Fail(e, http.StatusBadRequest, "PASSWORD_INVALID", "密码长度需在 12–72 字节之间")
			}
			rec.SetPassword(*body.Password)
		}
		if err := app.Save(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		return response.OK(e, map[string]any{
			"id":      rec.Id,
			"email":   rec.GetString("email"),
			"name":    rec.GetString("name"),
			"role":    rec.GetString("role"),
			"enabled": rec.GetBool("enabled"),
		})
	}).BindFunc(requireAdmin)

	se.Router.DELETE("/api/klearvoy/admin/users/{id}", func(e *core.RequestEvent) error {
		id := e.Request.PathValue("id")
		rec, err := app.FindRecordById("users", id)
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "用户不存在")
		}
		if err := app.Delete(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		return response.OK(e, map[string]any{"id": id, "deleted": true})
	}).BindFunc(requireAdmin)

	// ==================== DICTIONARIES & SERIES ====================
	se.Router.GET("/api/klearvoy/admin/dictionaries", func(e *core.RequestEvent) error {
		typ := strings.TrimSpace(e.Request.URL.Query().Get("type"))
		filter := "1 = 1"
		if typ != "" {
			filter = "type = {:typ}"
		}
		recs, err := app.FindRecordsByFilter("dictionaries", filter, "type,sort_order,code", 0, 0, map[string]any{"typ": typ})
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		items := make([]map[string]any, 0, len(recs))
		for _, r := range recs {
			m, _ := i18n.ParseI18n(r.Get("i18n"))
			items = append(items, map[string]any{
				"id":         r.Id,
				"type":       r.GetString("type"),
				"code":       r.GetString("code"),
				"sort_order": r.GetInt("sort_order"),
				"i18n":       m,
			})
		}
		return response.OK(e, map[string]any{"items": items})
	}).BindFunc(requireAdmin)

	saveDict := func(e *core.RequestEvent, isNew bool) error {
		var body struct {
			Type      *string        `json:"type"`
			Code      *string        `json:"code"`
			SortOrder *int           `json:"sort_order"`
			I18n      map[string]any `json:"i18n"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请求体格式无效")
		}
		var rec *core.Record
		if isNew {
			col, err := app.FindCollectionByNameOrId("dictionaries")
			if err != nil || col == nil {
				return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "字典集合不存在")
			}
			rec = core.NewRecord(col)
			rec.Set("i18n", map[string]any{})
		} else {
			found, err := app.FindRecordById("dictionaries", e.Request.PathValue("id"))
			if err != nil || found == nil {
				return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "字典项不存在")
			}
			rec = found
		}
		if body.Type != nil {
			rec.Set("type", strings.TrimSpace(*body.Type))
		}
		if body.Code != nil {
			rec.Set("code", strings.TrimSpace(*body.Code))
		}
		if body.SortOrder != nil {
			rec.Set("sort_order", *body.SortOrder)
		}
		if body.I18n != nil {
			rec.Set("i18n", body.I18n)
		}
		if err := app.Save(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		if isNew {
			return response.Created(e, map[string]any{"id": rec.Id})
		}
		return response.OK(e, map[string]any{"id": rec.Id})
	}
	se.Router.POST("/api/klearvoy/admin/dictionaries", func(e *core.RequestEvent) error { return saveDict(e, true) }).BindFunc(requireAdmin)
	se.Router.PATCH("/api/klearvoy/admin/dictionaries/{id}", func(e *core.RequestEvent) error { return saveDict(e, false) }).BindFunc(requireAdmin)
	se.Router.DELETE("/api/klearvoy/admin/dictionaries/{id}", func(e *core.RequestEvent) error {
		rec, err := app.FindRecordById("dictionaries", e.Request.PathValue("id"))
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "字典项不存在")
		}
		refs, err := countRefsToDict(app, rec.Id)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		if refs > 0 {
			return response.Fail(e, http.StatusConflict, "CONFLICT", fmt.Sprintf("该项正被 %d 款产品引用（含回收站），请先解除关联后再删除", refs))
		}
		if err := app.Delete(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		return response.OK(e, map[string]any{"id": rec.Id, "deleted": true})
	}).BindFunc(requireAdmin)

	se.Router.GET("/api/klearvoy/admin/series", func(e *core.RequestEvent) error {
		recs, err := app.FindRecordsByFilter("series", "1 = 1", "sort_order,slug", 0, 0)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		items := make([]map[string]any, 0, len(recs))
		for _, r := range recs {
			m, _ := i18n.ParseI18n(r.Get("i18n"))
			items = append(items, map[string]any{
				"id":         r.Id,
				"slug":       r.GetString("slug"),
				"sort_order": r.GetInt("sort_order"),
				"i18n":       m,
			})
		}
		return response.OK(e, map[string]any{"items": items})
	}).BindFunc(requireAdmin)

	saveSeries := func(e *core.RequestEvent, isNew bool) error {
		var body struct {
			Slug      *string        `json:"slug"`
			SortOrder *int           `json:"sort_order"`
			I18n      map[string]any `json:"i18n"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请求体格式无效")
		}
		var rec *core.Record
		if isNew {
			col, err := app.FindCollectionByNameOrId("series")
			if err != nil || col == nil {
				return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", "系列集合不存在")
			}
			rec = core.NewRecord(col)
			rec.Set("i18n", map[string]any{})
		} else {
			found, err := app.FindRecordById("series", e.Request.PathValue("id"))
			if err != nil || found == nil {
				return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "系列不存在")
			}
			rec = found
		}
		if body.Slug != nil {
			rec.Set("slug", strings.TrimSpace(*body.Slug))
		}
		if body.SortOrder != nil {
			rec.Set("sort_order", *body.SortOrder)
		}
		if body.I18n != nil {
			rec.Set("i18n", body.I18n)
		}
		if err := app.Save(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		if isNew {
			return response.Created(e, map[string]any{"id": rec.Id})
		}
		return response.OK(e, map[string]any{"id": rec.Id})
	}
	se.Router.POST("/api/klearvoy/admin/series", func(e *core.RequestEvent) error { return saveSeries(e, true) }).BindFunc(requireAdmin)
	se.Router.PATCH("/api/klearvoy/admin/series/{id}", func(e *core.RequestEvent) error { return saveSeries(e, false) }).BindFunc(requireAdmin)
	se.Router.DELETE("/api/klearvoy/admin/series/{id}", func(e *core.RequestEvent) error {
		rec, err := app.FindRecordById("series", e.Request.PathValue("id"))
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "系列不存在")
		}
		refs, err := countRefsToSeries(app, rec.Id)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		if refs > 0 {
			return response.Fail(e, http.StatusConflict, "CONFLICT", fmt.Sprintf("该系列正被 %d 款产品引用（含回收站），请先解除关联后再删除", refs))
		}
		if err := app.Delete(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		return response.OK(e, map[string]any{"id": rec.Id, "deleted": true})
	}).BindFunc(requireAdmin)

	// ==================== LOGS ====================
	se.Router.GET("/api/klearvoy/admin/logs", func(e *core.RequestEvent) error {
		action := strings.ToUpper(strings.TrimSpace(e.Request.URL.Query().Get("action")))
		targetType := strings.TrimSpace(e.Request.URL.Query().Get("target_type"))
		page, size := parseAdminPage(e)
		clauses := []string{}
		sqlClauses := []string{}
		params := dbx.Params{}
		if action != "" {
			clauses = append(clauses, "action = {:action}")
			sqlClauses = append(sqlClauses, "action = {:action}")
			params["action"] = action
		}
		if targetType != "" {
			clauses = append(clauses, "target_type = {:target_type}")
			sqlClauses = append(sqlClauses, "target_type = {:target_type}")
			params["target_type"] = targetType
		}
		filter := "1 = 1"
		whereSQL := ""
		if len(clauses) > 0 {
			filter = strings.Join(clauses, " && ")
			whereSQL = strings.Join(sqlClauses, " AND ")
		}
		total := countTableRows(app, "operation_logs", whereSQL, params)
		offset := (page - 1) * size
		records, err := app.FindRecordsByFilter("operation_logs", filter, "-created", size, offset, params)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		items := make([]map[string]any, 0, len(records))
		for _, r := range records {
			items = append(items, map[string]any{
				"id":            r.Id,
				"operator_name": r.GetString("operator_name"),
				"action":        r.GetString("action"),
				"target_type":   r.GetString("target_type"),
				"target_id":     r.GetString("target_id"),
				"target_name":   r.GetString("target_name"),
				"detail":        r.GetString("detail"),
				"ip":            r.GetString("ip"),
				"created":       r.GetString("created"),
			})
		}
		return response.OK(e, map[string]any{
			"items":       items,
			"page":        page,
			"size":        size,
			"total":       total,
			"total_pages": (total + size - 1) / size,
		})
	}).BindFunc(requireAdmin)

	// ==================== SETTINGS ====================
	se.Router.GET("/api/klearvoy/admin/settings", func(e *core.RequestEvent) error {
		recs, err := app.FindRecordsByFilter("system_settings", "1 = 1", "group,key", 0, 0)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		groups := map[string][]map[string]any{}
		for _, r := range recs {
			g := r.GetString("group")
			k := r.GetString("key")
			v := r.GetString("value")
			groups[g] = append(groups[g], map[string]any{
				"id":          r.Id,
				"key":         k,
				"value":       settings.MaskValue(k, v),
				"is_secret":   settings.IsSecretKey(k),
				"group":       g,
				"label":       r.GetString("label"),
				"description": r.GetString("description"),
			})
		}
		return response.OK(e, map[string]any{"groups": groups})
	}).BindFunc(requireAdmin)

	se.Router.PUT("/api/klearvoy/admin/settings", func(e *core.RequestEvent) error {
		var body struct {
			Items []struct {
				Key   string `json:"key"`
				Value string `json:"value"`
			} `json:"items"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请求体格式无效")
		}
		col, err := app.FindCollectionByNameOrId("system_settings")
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		updated := 0
		for _, item := range body.Items {
			k := strings.TrimSpace(item.Key)
			if k == "" {
				continue
			}
			// Never overwrite stored secrets with the masked placeholder
			if settings.IsSecretKey(k) && item.Value == "***" {
				continue
			}
			rec, err := app.FindFirstRecordByData(col, "key", k)
			if err != nil || rec == nil {
				continue
			}
			rec.Set("value", item.Value)
			if err := app.Save(rec); err != nil {
				return mapAdminSaveErr(e, err)
			}
			updated++
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "UPDATE", "system_settings", "", fmt.Sprintf("%d keys", updated), "batch settings update", e.RealIP())
		return response.OK(e, map[string]any{"updated": updated})
	}).BindFunc(requireAdmin)
}
