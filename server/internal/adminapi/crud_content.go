package adminapi

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/filesystem"
	"klearvoy-server/internal/auth"
	"klearvoy-server/internal/i18n"
	"klearvoy-server/internal/response"
)

func registerContentCRUDRoutes(app core.App, se *core.ServeEvent, requireAdmin func(*core.RequestEvent) error) {
	// ==================== FILES ====================
	se.Router.GET("/api/klearvoy/admin/files", func(e *core.RequestEvent) error {
		qv := e.Request.URL.Query()
		q := strings.ToLower(strings.TrimSpace(qv.Get("q")))
		bType := strings.ToUpper(strings.TrimSpace(qv.Get("business_type")))
		page, size := parseAdminPage(e)
		records, err := app.FindRecordsByFilter("media_files", "1 = 1", "-created", 0, 0)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		items := make([]map[string]any, 0, len(records))
		type fileRow struct {
			rec  *core.Record
			item map[string]any
		}
		matched := make([]fileRow, 0, len(records))
		for _, r := range records {
			origName := r.GetString("original_name")
			bt := r.GetString("business_type")
			if bType != "" && strings.ToUpper(bt) != bType {
				continue
			}
			if q != "" && !strings.Contains(strings.ToLower(origName), q) {
				continue
			}
			isSensitive := r.GetBool("sensitive")
			matched = append(matched, fileRow{
				rec: r,
				item: map[string]any{
					"id":            r.Id,
					"original_name": origName,
					"file_type":     r.GetString("file_type"),
					"suffix":        r.GetString("suffix"),
					"file_size":     r.GetFloat("file_size"),
					"business_type": bt,
					"business_id":   r.GetString("business_id"),
					"sensitive":     isSensitive,
					"legacy_url":    r.GetString("legacy_url"),
					"preview_url":   "",
					"uploader_name": r.GetString("uploader_name"),
					"created":       r.GetString("created"),
				},
			})
		}
		total := len(matched)
		totalPages := (total + size - 1) / size
		start := (page - 1) * size
		if start > total {
			start = total
		}
		end := start + size
		if end > total {
			end = total
		}
		var adminRec *core.Record
		var cachedFileToken string
		tokenChecked := false
		for _, row := range matched[start:end] {
			r := row.rec
			previewURL := strings.TrimSpace(r.GetString("legacy_url"))
			isSensitive := r.GetBool("sensitive")
			if previewURL == "" && r.GetString("file") != "" {
				baseURL := fmt.Sprintf("/api/files/%s/%s/%s", r.Collection().Id, r.Id, r.GetString("file"))
				if isSensitive {
					if !tokenChecked {
						tokenChecked = true
						adminRec = auth.ResolveAuthRecord(app, e)
						if adminRec != nil {
							if ft, ftErr := adminRec.NewFileToken(); ftErr == nil {
								cachedFileToken = ft
							}
						}
					}
					if cachedFileToken != "" {
						previewURL = baseURL + "?token=" + cachedFileToken
					}
				} else {
					previewURL = baseURL
				}
			}
			row.item["preview_url"] = previewURL
			items = append(items, row.item)
		}
		return response.OK(e, map[string]any{
			"items":       items,
			"page":        page,
			"size":        size,
			"total":       total,
			"total_pages": totalPages,
		})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/files", func(e *core.RequestEvent) error {
		if err := e.Request.ParseMultipartForm(16 << 20); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "上传表单解析失败")
		}
		if e.Request.MultipartForm != nil {
			defer e.Request.MultipartForm.RemoveAll()
		}
		fh := e.Request.MultipartForm.File["file"]
		if len(fh) == 0 {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请选择要上传的文件")
		}
		pbFile, err := filesystem.NewFileFromMultipart(fh[0])
		if err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		}
		detectedMIME := strings.TrimSpace(fh[0].Header.Get("Content-Type"))
		if reader, rErr := fh[0].Open(); rErr == nil {
			buf := make([]byte, 512)
			n, _ := reader.Read(buf)
			_ = reader.Close()
			if n > 0 {
				detectedMIME = http.DetectContentType(buf[:n])
			}
		}
		col, err := app.FindCollectionByNameOrId("media_files")
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		rec := core.NewRecord(col)
		rec.Set("original_name", pbFile.OriginalName)
		rec.Set("file_type", detectedMIME)
		rec.Set("file_size", pbFile.Size)
		rec.Set("business_type", strings.TrimSpace(e.Request.FormValue("business_type")))
		rec.Set("business_id", strings.TrimSpace(e.Request.FormValue("business_id")))
		rec.Set("sensitive", strings.EqualFold(e.Request.FormValue("sensitive"), "true"))
		if idx := strings.LastIndex(pbFile.OriginalName, "."); idx >= 0 {
			rec.Set("suffix", strings.ToLower(pbFile.OriginalName[idx:]))
		}
		opID, opName := actorInfo(e)
		rec.Set("uploader_id", opID)
		rec.Set("uploader_name", opName)
		rec.Set("file", pbFile)
		if err := app.Save(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		return response.Created(e, map[string]any{
			"id":            rec.Id,
			"original_name": rec.GetString("original_name"),
			"file_type":     rec.GetString("file_type"),
			"file_size":     rec.GetFloat("file_size"),
			"sensitive":     rec.GetBool("sensitive"),
		})
	}).Bind(apis.BodyLimit(520 << 20)).BindFunc(requireAdmin)

	se.Router.DELETE("/api/klearvoy/admin/files/{id}", func(e *core.RequestEvent) error {
		id := e.Request.PathValue("id")
		rec, err := app.FindRecordById("media_files", id)
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "文件不存在")
		}
		if err := app.Delete(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		return response.OK(e, map[string]any{"id": id, "deleted": true})
	}).BindFunc(requireAdmin)

	// ==================== CASES & NEWS ====================
	registerArticleCRUD := func(colName string) {
		base := "/api/klearvoy/admin/" + colName
		se.Router.GET(base, func(e *core.RequestEvent) error {
			qv := e.Request.URL.Query()
			q := strings.ToLower(strings.TrimSpace(qv.Get("q")))
			deletedMode := strings.ToLower(strings.TrimSpace(qv.Get("deleted")))
			page, size := parseAdminPage(e)
			filter := "deleted_at = ''"
			if deletedMode == "only" {
				filter = "deleted_at != ''"
			} else if deletedMode == "all" {
				filter = "1 = 1"
			}
			records, err := app.FindRecordsByFilter(colName, filter, "sort_order,-updated", 0, 0)
			if err != nil {
				return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
			}
			items := make([]map[string]any, 0, len(records))
			for _, r := range records {
				m, _ := i18n.ParseI18n(r.Get("i18n"))
				if q != "" {
					hay := strings.ToLower(strings.Join([]string{
						i18n.StringField(m["en"], "title"),
						i18n.StringField(m["zh"], "title"),
						r.GetString("sector"),
						r.GetString("category"),
					}, " "))
					if !strings.Contains(hay, q) {
						continue
					}
				}
				imgFile := r.GetString("image")
				legacyImg := strings.TrimSpace(r.GetString("legacy_image"))
				imgURL := legacyImg
				if imgFile != "" {
					imgURL = fmt.Sprintf("/api/files/%s/%s/%s", r.Collection().Id, r.Id, imgFile)
				}
				item := map[string]any{
					"id":           r.Id,
					"status":       r.GetString("status"),
					"sort_order":   r.GetInt("sort_order"),
					"image":        imgFile,
					"image_url":    imgURL,
					"legacy_image": legacyImg,
					"deleted_at":   r.GetString("deleted_at"),
					"i18n":         m,
					"created":      r.GetString("created"),
					"updated":      r.GetString("updated"),
				}
				if colName == "cases" {
					item["sector"] = r.GetString("sector")
				} else {
					item["category"] = r.GetString("category")
					item["featured"] = r.GetBool("featured")
					item["published_at"] = r.GetString("published_at")
				}
				items = append(items, item)
			}
			return response.OK(e, paginateSlice(items, page, size))
		}).BindFunc(requireAdmin)

		saveArticle := func(e *core.RequestEvent, isNew bool) error {
			var body map[string]any
			if err := e.BindBody(&body); err != nil {
				return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请求体格式无效")
			}
			var rec *core.Record
			if isNew {
				col, err := app.FindCollectionByNameOrId(colName)
				if err != nil {
					return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
				}
				rec = core.NewRecord(col)
				rec.Set("status", "DRAFT")
				rec.Set("i18n", map[string]any{})
			} else {
				found, err := app.FindRecordById(colName, e.Request.PathValue("id"))
				if err != nil || found == nil {
					return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "记录不存在")
				}
				rec = found
			}
			for _, k := range []string{"sector", "category", "legacy_image", "status", "published_at"} {
				if v, ok := body[k].(string); ok {
					trimmed := strings.TrimSpace(v)
					if k == "legacy_image" && !isSafeMediaURL(trimmed) {
						return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "图片链接协议不受支持")
					}
					rec.Set(k, trimmed)
				}
			}
			if v, ok := body["sort_order"].(float64); ok {
				rec.Set("sort_order", int(v))
			}
			if v, ok := body["featured"].(bool); ok && colName == "news" {
				rec.Set("featured", v)
			}
			if v, ok := body["i18n"].(map[string]any); ok {
				rec.Set("i18n", v)
			}
			if err := app.Save(rec); err != nil {
				return mapAdminSaveErr(e, err)
			}
			if isNew {
				return response.Created(e, map[string]any{"id": rec.Id})
			}
			return response.OK(e, map[string]any{"id": rec.Id})
		}

		se.Router.POST(base+"/{id}/image", func(e *core.RequestEvent) error {
			rec, err := app.FindRecordById(colName, e.Request.PathValue("id"))
			if err != nil || rec == nil {
				return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "记录不存在")
			}
			if err := e.Request.ParseMultipartForm(32 << 20); err != nil {
				return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "图片表单解析失败")
			}
			if e.Request.MultipartForm != nil {
				defer e.Request.MultipartForm.RemoveAll()
			}
			fhs := e.Request.MultipartForm.File["image"]
			if len(fhs) == 0 {
				fhs = e.Request.MultipartForm.File["file"]
			}
			if len(fhs) == 0 {
				return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请选择要上传的图片")
			}
			pf, err := filesystem.NewFileFromMultipart(fhs[0])
			if err != nil {
				return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
			}
			rec.Set("image", pf)
			if err := app.Save(rec); err != nil {
				return mapAdminSaveErr(e, err)
			}
			imgFile := rec.GetString("image")
			imgURL := fmt.Sprintf("/api/files/%s/%s/%s", rec.Collection().Id, rec.Id, imgFile)
			return response.OK(e, map[string]any{"id": rec.Id, "image": imgFile, "image_url": imgURL})
		}).BindFunc(requireAdmin)

		se.Router.POST(base, func(e *core.RequestEvent) error { return saveArticle(e, true) }).BindFunc(requireAdmin)
		se.Router.PATCH(base+"/{id}", func(e *core.RequestEvent) error { return saveArticle(e, false) }).BindFunc(requireAdmin)
		se.Router.DELETE(base+"/{id}", func(e *core.RequestEvent) error {
			rec, err := app.FindRecordById(colName, e.Request.PathValue("id"))
			if err != nil || rec == nil {
				return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "记录不存在")
			}
			rec.Set("deleted_at", time.Now().UTC().Format("2006-01-02 15:04:05.000Z"))
			if err := app.Save(rec); err != nil {
				return mapAdminSaveErr(e, err)
			}
			return response.OK(e, map[string]any{"id": rec.Id, "soft_deleted": true})
		}).BindFunc(requireAdmin)
	}
	registerArticleCRUD("cases")
	registerArticleCRUD("news")
}
