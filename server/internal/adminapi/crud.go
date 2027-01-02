package adminapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/filesystem"
	"github.com/pocketbase/pocketbase/tools/types"
	"klearvoy-server/internal/audit"
	"klearvoy-server/internal/i18n"
	"klearvoy-server/internal/response"
)

func parseAdminPage(e *core.RequestEvent) (int, int) {
	page, _ := strconv.Atoi(e.Request.URL.Query().Get("page"))
	if page < 1 {
		page = 1
	}
	size, _ := strconv.Atoi(e.Request.URL.Query().Get("size"))
	if size < 1 {
		size = 20
	}
	if size > 200 {
		size = 200
	}
	return page, size
}

func paginateSlice[T any](items []T, page, size int) map[string]any {
	total := len(items)
	totalPages := (total + size - 1) / size
	start := (page - 1) * size
	if start > total {
		start = total
	}
	end := start + size
	if end > total {
		end = total
	}
	return map[string]any{
		"items":       items[start:end],
		"page":        page,
		"size":        size,
		"total":       total,
		"total_pages": totalPages,
	}
}

func mapAdminSaveErr(e *core.RequestEvent, err error) error {
	msg := err.Error()
	if strings.Contains(msg, "LAST_ADMIN_PROTECTED") {
		return response.Fail(e, http.StatusBadRequest, "LAST_ADMIN_PROTECTED", "不能禁用、降级或删除最后一个可用管理员")
	}
	if strings.Contains(strings.ToLower(msg), "unique") {
		return response.Fail(e, http.StatusConflict, "CONFLICT", msg)
	}
	return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", msg)
}

func variantDTO(v *core.Record) map[string]any {
	return map[string]any{
		"id":                  v.Id,
		"variant_code":        v.GetString("variant_code"),
		"size_text":           v.GetString("size_text"),
		"length_mm":           v.GetFloat("length_mm"),
		"width_mm":            v.GetFloat("width_mm"),
		"height_mm":           v.GetFloat("height_mm"),
		"thickness_mm":        v.GetFloat("thickness_mm"),
		"install_method_code": v.GetString("install_method_code"),
		"is_default":          v.GetBool("is_default"),
		"needs_review":        v.GetBool("needs_review"),
		"sort_order":          v.GetInt("sort_order"),
	}
}

func parseLegacyImagesList(r *core.Record) []map[string]any {
	raw := r.Get("legacy_images")
	if raw == nil {
		return []map[string]any{}
	}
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
	if trimmed == "" || trimmed == "null" {
		return []map[string]any{}
	}
	var out []map[string]any
	if err := json.Unmarshal(b, &out); err != nil {
		return []map[string]any{}
	}
	return out
}

func buildAdminProductImages(r *core.Record) (string, []map[string]any) {
	pb := []map[string]any{}
	for _, filename := range r.GetStringSlice("images") {
		if filename == "" {
			continue
		}
		url := fmt.Sprintf("/api/files/%s/%s/%s", r.Collection().Id, r.Id, filename)
		pb = append(pb, map[string]any{
			"kind":     "pb",
			"name":     filename,
			"url":      url,
			"thumb":    url + "?thumb=600x600f",
			"is_cover": false,
		})
	}
	legacy := []map[string]any{}
	for _, item := range parseLegacyImagesList(r) {
		u, _ := item["url"].(string)
		u = strings.TrimSpace(u)
		if u == "" {
			continue
		}
		isCover, _ := item["is_cover"].(bool)
		legacy = append(legacy, map[string]any{
			"kind":     "legacy",
			"name":     "",
			"url":      u,
			"thumb":    u,
			"is_cover": isCover,
		})
	}

	// Match publicapi cover precedence: if a legacy image explicitly sets is_cover=true,
	// it becomes index 0 and the sole cover; otherwise PB images come first and index 0 is cover.
	legacyCoverIdx := -1
	for i, it := range legacy {
		if ic, _ := it["is_cover"].(bool); ic {
			legacyCoverIdx = i
			break
		}
	}
	list := make([]map[string]any, 0, len(pb)+len(legacy))
	if legacyCoverIdx >= 0 {
		cover := legacy[legacyCoverIdx]
		cover["is_cover"] = true
		list = append(list, cover)
		list = append(list, pb...)
		for i, it := range legacy {
			if i == legacyCoverIdx {
				continue
			}
			it["is_cover"] = false
			list = append(list, it)
		}
	} else {
		list = append(list, pb...)
		for _, it := range legacy {
			it["is_cover"] = false
			list = append(list, it)
		}
		if len(list) > 0 {
			list[0]["is_cover"] = true
		}
	}

	thumb := ""
	if len(list) > 0 {
		thumb, _ = list[0]["thumb"].(string)
	}
	return thumb, list
}

func countRefsToDict(app core.App, id string) (int, error) {
	// Include soft-deleted products so restoring from Trash never loses taxonomy references.
	recs, err := app.FindRecordsByFilter("products", "1 = 1", "", 0, 0)
	if err != nil {
		return 0, err
	}
	n := 0
	for _, p := range recs {
		if p.GetString("category") == id || p.GetString("style") == id || p.GetString("install_method") == id {
			n++
			continue
		}
		matched := false
		for _, mid := range p.GetStringSlice("materials") {
			if mid == id {
				matched = true
				break
			}
		}
		if !matched {
			for _, fid := range p.GetStringSlice("finishes") {
				if fid == id {
					matched = true
					break
				}
			}
		}
		if matched {
			n++
		}
	}
	return n, nil
}

func countRefsToSeries(app core.App, id string) (int, error) {
	recs, err := app.FindRecordsByFilter("products", "series = {:id}", "", 0, 0, dbx.Params{"id": id})
	if err != nil {
		return 0, err
	}
	return len(recs), nil
}

// RegisterHooks enforces dictionary/series reference protection inside the DB transaction
// so deletes via PocketBase /_/ also cannot orphan product relations.
func RegisterHooks(app core.App) {
	app.OnRecordDeleteExecute("dictionaries").BindFunc(func(e *core.RecordEvent) error {
		refs, err := countRefsToDict(e.App, e.Record.Id)
		if err != nil {
			return err
		}
		if refs > 0 {
			return fmt.Errorf("CONFLICT: dictionary item is referenced by %d products", refs)
		}
		return e.Next()
	})
	app.OnRecordDeleteExecute("series").BindFunc(func(e *core.RecordEvent) error {
		refs, err := countRefsToSeries(e.App, e.Record.Id)
		if err != nil {
			return err
		}
		if refs > 0 {
			return fmt.Errorf("CONFLICT: series is referenced by %d products", refs)
		}
		return e.Next()
	})
}

func productAdminDTO(r *core.Record, variantsCount int) map[string]any {
	m, _ := i18n.ParseI18n(r.Get("i18n"))
	thumb, imgList := buildAdminProductImages(r)
	return map[string]any{
		"id":             r.Id,
		"company_code":   r.GetString("company_code"),
		"sht_model":      r.GetString("sht_model"),
		"series":         r.GetString("series"),
		"category":       r.GetString("category"),
		"style":          r.GetString("style"),
		"install_method": r.GetString("install_method"),
		"materials":      r.GetStringSlice("materials"),
		"finishes":       r.GetStringSlice("finishes"),
		"subtype":        r.GetString("subtype"),
		"status":         r.GetString("status"),
		"needs_review":   r.GetBool("needs_review"),
		"remark":         r.GetString("remark"),
		"images":         r.GetStringSlice("images"),
		"legacy_images":  r.Get("legacy_images"),
		"thumbnail":      thumb,
		"images_list":    imgList,
		"deleted_at":     r.GetString("deleted_at"),
		"i18n":           m,
		"variants_count": variantsCount,
		"created":        r.GetString("created"),
		"updated":        r.GetString("updated"),
	}
}

func syncProductVariants(txApp core.App, productID string, variants []map[string]any) error {
	varCol, err := txApp.FindCollectionByNameOrId("product_variants")
	if err != nil {
		return err
	}
	existing, err := txApp.FindRecordsByFilter("product_variants", "product = {:pid}", "", 0, 0, dbx.Params{"pid": productID})
	if err != nil {
		return err
	}
	existingByID := map[string]*core.Record{}
	for _, r := range existing {
		existingByID[r.Id] = r
	}
	keep := map[string]bool{}
	for idx, v := range variants {
		id, _ := v["id"].(string)
		var rec *core.Record
		if id != "" && existingByID[id] != nil {
			rec = existingByID[id]
			keep[id] = true
		} else {
			rec = core.NewRecord(varCol)
			rec.Set("product", productID)
		}
		setStr := func(k string) {
			if val, ok := v[k].(string); ok {
				rec.Set(k, strings.TrimSpace(val))
			}
		}
		setNum := func(k string) {
			raw, exists := v[k]
			if !exists {
				return
			}
			if raw == nil {
				rec.Set(k, 0)
				return
			}
			if val, ok := raw.(float64); ok && val >= 0 {
				rec.Set(k, val)
			}
		}
		setBool := func(k string) {
			if val, ok := v[k].(bool); ok {
				rec.Set(k, val)
			}
		}
		setStr("variant_code")
		setStr("size_text")
		setStr("install_method_code")
		setNum("length_mm")
		setNum("width_mm")
		setNum("height_mm")
		setNum("thickness_mm")
		setBool("is_default")
		setBool("needs_review")
		rec.Set("sort_order", idx)
		if err := txApp.Save(rec); err != nil {
			return err
		}
	}
	for id, r := range existingByID {
		if !keep[id] {
			if err := txApp.Delete(r); err != nil {
				return err
			}
		}
	}
	return nil
}

func registerCRUDRoutes(app core.App, se *core.ServeEvent, requireAdmin func(*core.RequestEvent) error) {
	// ==================== PRODUCTS ====================
	se.Router.GET("/api/klearvoy/admin/products", func(e *core.RequestEvent) error {
		qv := e.Request.URL.Query()
		q := strings.ToLower(strings.TrimSpace(qv.Get("q")))
		status := strings.ToUpper(strings.TrimSpace(qv.Get("status")))
		seriesFilter := strings.TrimSpace(qv.Get("series"))
		catFilter := strings.TrimSpace(qv.Get("category"))
		matFilter := strings.TrimSpace(qv.Get("material"))
		sortBy := strings.ToLower(strings.TrimSpace(qv.Get("sort")))
		deletedMode := strings.ToLower(strings.TrimSpace(qv.Get("deleted")))
		page, size := parseAdminPage(e)

		filter := "deleted_at = ''"
		if deletedMode == "only" {
			filter = "deleted_at != ''"
		} else if deletedMode == "all" {
			filter = "1 = 1"
		}
		records, err := app.FindRecordsByFilter("products", filter, "-updated,company_code", 0, 0)
		if err != nil {
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}

		// Bulk variant counts
		vCounts := map[string]int{}
		if vRows, vErr := app.FindRecordsByFilter("product_variants", "1 = 1", "", 0, 0); vErr == nil {
			for _, v := range vRows {
				vCounts[v.GetString("product")]++
			}
		}

		counts := map[string]int{"all": len(records), "ACTIVE": 0, "DRAFT": 0, "INACTIVE": 0}
		items := make([]map[string]any, 0, len(records))
		for _, r := range records {
			st := r.GetString("status")
			counts[st]++
			if status != "" && st != status {
				continue
			}
			if seriesFilter != "" && r.GetString("series") != seriesFilter {
				continue
			}
			if catFilter != "" && r.GetString("category") != catFilter {
				continue
			}
			if matFilter != "" {
				found := false
				for _, mid := range r.GetStringSlice("materials") {
					if mid == matFilter {
						found = true
						break
					}
				}
				if !found {
					continue
				}
			}
			if q != "" {
				m, _ := i18n.ParseI18n(r.Get("i18n"))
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
			items = append(items, productAdminDTO(r, vCounts[r.Id]))
		}
		switch sortBy {
		case "code_asc":
			sort.SliceStable(items, func(i, j int) bool {
				return strings.ToLower(fmt.Sprint(items[i]["company_code"])) < strings.ToLower(fmt.Sprint(items[j]["company_code"]))
			})
		case "code_desc":
			sort.SliceStable(items, func(i, j int) bool {
				return strings.ToLower(fmt.Sprint(items[i]["company_code"])) > strings.ToLower(fmt.Sprint(items[j]["company_code"]))
			})
		}
		res := paginateSlice(items, page, size)
		res["counts"] = counts
		return response.OK(e, res)
	}).BindFunc(requireAdmin)

	se.Router.GET("/api/klearvoy/admin/products/{id}", func(e *core.RequestEvent) error {
		id := e.Request.PathValue("id")
		rec, err := app.FindRecordById("products", id)
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "产品不存在")
		}
		vRows, _ := app.FindRecordsByFilter("product_variants", "product = {:pid}", "sort_order,created", 0, 0, map[string]any{"pid": id})
		variants := make([]map[string]any, 0, len(vRows))
		for _, v := range vRows {
			variants = append(variants, variantDTO(v))
		}
		dto := productAdminDTO(rec, len(variants))
		dto["variants"] = variants
		return response.OK(e, dto)
	}).BindFunc(requireAdmin)

	saveProduct := func(e *core.RequestEvent, isNew bool) error {
		var body struct {
			CompanyCode   *string          `json:"company_code"`
			ShtModel      *string          `json:"sht_model"`
			Series        *string          `json:"series"`
			Category      *string          `json:"category"`
			Style         *string          `json:"style"`
			InstallMethod *string          `json:"install_method"`
			Materials     []string         `json:"materials"`
			Finishes      []string         `json:"finishes"`
			Subtype       *string          `json:"subtype"`
			Status        *string          `json:"status"`
			NeedsReview   *bool            `json:"needs_review"`
			Remark        *string          `json:"remark"`
			LegacyImages  []map[string]any `json:"legacy_images"`
			I18n          map[string]any   `json:"i18n"`
			Variants      []map[string]any `json:"variants"`
			HasVariants   bool             `json:"-"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请求体格式无效")
		}
		var rec *core.Record
		if isNew {
			col, err := app.FindCollectionByNameOrId("products")
			if err != nil {
				return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
			}
			rec = core.NewRecord(col)
			if body.Status == nil {
				rec.Set("status", "DRAFT")
			}
			if body.I18n == nil {
				rec.Set("i18n", map[string]any{})
			}
		} else {
			id := e.Request.PathValue("id")
			found, err := app.FindRecordById("products", id)
			if err != nil || found == nil {
				return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "产品不存在")
			}
			rec = found
		}

		if body.CompanyCode != nil {
			rec.Set("company_code", strings.TrimSpace(*body.CompanyCode))
		}
		if body.ShtModel != nil {
			rec.Set("sht_model", strings.TrimSpace(*body.ShtModel))
		}
		if body.Series != nil {
			rec.Set("series", strings.TrimSpace(*body.Series))
		}
		if body.Category != nil {
			rec.Set("category", strings.TrimSpace(*body.Category))
		}
		if body.Style != nil {
			rec.Set("style", strings.TrimSpace(*body.Style))
		}
		if body.InstallMethod != nil {
			rec.Set("install_method", strings.TrimSpace(*body.InstallMethod))
		}
		if body.Materials != nil {
			rec.Set("materials", body.Materials)
		}
		if body.Finishes != nil {
			rec.Set("finishes", body.Finishes)
		}
		if body.Subtype != nil {
			rec.Set("subtype", strings.TrimSpace(*body.Subtype))
		}
		if body.Status != nil {
			rec.Set("status", strings.ToUpper(strings.TrimSpace(*body.Status)))
		}
		if body.NeedsReview != nil {
			rec.Set("needs_review", *body.NeedsReview)
		}
		if body.Remark != nil {
			rec.Set("remark", *body.Remark)
		}
		if body.LegacyImages != nil {
			for _, it := range body.LegacyImages {
				u, ok := it["url"].(string)
				if !ok || !isSafeMediaURL(u) {
					return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "图片链接格式或协议不受支持")
				}
			}
			rec.Set("legacy_images", body.LegacyImages)
		}
		if body.I18n != nil {
			rec.Set("i18n", body.I18n)
		}

		txErr := app.RunInTransaction(func(txApp core.App) error {
			if err := txApp.Save(rec); err != nil {
				return err
			}
			if body.Variants != nil {
				if err := syncProductVariants(txApp, rec.Id, body.Variants); err != nil {
					return err
				}
			}
			return nil
		})
		if txErr != nil {
			return mapAdminSaveErr(e, txErr)
		}
		vCount := countTableRows(app, "product_variants", "product = {:pid}", dbx.Params{"pid": rec.Id})
		if isNew {
			return response.Created(e, productAdminDTO(rec, vCount))
		}
		return response.OK(e, productAdminDTO(rec, vCount))
	}

	se.Router.POST("/api/klearvoy/admin/products", func(e *core.RequestEvent) error {
		return saveProduct(e, true)
	}).BindFunc(requireAdmin)

	se.Router.PATCH("/api/klearvoy/admin/products/{id}", func(e *core.RequestEvent) error {
		return saveProduct(e, false)
	}).BindFunc(requireAdmin)

	se.Router.DELETE("/api/klearvoy/admin/products/{id}", func(e *core.RequestEvent) error {
		id := e.Request.PathValue("id")
		rec, err := app.FindRecordById("products", id)
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "产品不存在")
		}
		rec.Set("deleted_at", time.Now().UTC().Format("2006-01-02 15:04:05.000Z"))
		if err := app.Save(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		return response.OK(e, map[string]any{"id": id, "soft_deleted": true})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/products/batch-status", func(e *core.RequestEvent) error {
		var body struct {
			IDs    []string `json:"ids"`
			Status string   `json:"status"`
		}
		if err := e.BindBody(&body); err != nil || len(body.IDs) == 0 {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请选择要操作的产品")
		}
		st := strings.ToUpper(strings.TrimSpace(body.Status))
		if st != "ACTIVE" && st != "DRAFT" && st != "INACTIVE" {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "无效的产品状态")
		}
		updated := 0
		failed := []map[string]string{}
		for _, id := range body.IDs {
			rec, err := app.FindRecordById("products", id)
			if err != nil || rec == nil {
				failed = append(failed, map[string]string{"id": id, "error": "产品不存在"})
				continue
			}
			if rec.GetString("deleted_at") != "" {
				failed = append(failed, map[string]string{"id": id, "error": "产品在回收站中"})
				continue
			}
			rec.Set("status", st)
			if err := app.Save(rec); err != nil {
				failed = append(failed, map[string]string{"id": id, "error": err.Error()})
				continue
			}
			updated++
		}
		opID, opName := actorInfo(e)
		audit.LogAction(app, opID, opName, "UPDATE", "products", "", fmt.Sprintf("%d items", updated), "batch status="+st, e.RealIP())
		return response.OK(e, map[string]any{"updated": updated, "status": st, "failed": failed})
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/products/{id}/images", func(e *core.RequestEvent) error {
		rec, err := app.FindRecordById("products", e.Request.PathValue("id"))
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "产品不存在")
		}
		if err := e.Request.ParseMultipartForm(16 << 20); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "图片表单解析失败")
		}
		if e.Request.MultipartForm != nil {
			defer e.Request.MultipartForm.RemoveAll()
		}
		fhs := e.Request.MultipartForm.File["images"]
		if len(fhs) == 0 {
			fhs = e.Request.MultipartForm.File["file"]
		}
		if len(fhs) == 0 {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请选择要上传的图片")
		}
		files := make([]*filesystem.File, 0, len(fhs))
		for _, fh := range fhs {
			pf, err := filesystem.NewFileFromMultipart(fh)
			if err != nil {
				return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
			}
			files = append(files, pf)
		}
		rec.Set("images+", files)
		if err := app.Save(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		vCount := countTableRows(app, "product_variants", "product = {:pid}", dbx.Params{"pid": rec.Id})
		return response.OK(e, productAdminDTO(rec, vCount))
	}).Bind(apis.BodyLimit(64 << 20)).BindFunc(requireAdmin)

	se.Router.DELETE("/api/klearvoy/admin/products/{id}/images", func(e *core.RequestEvent) error {
		rec, err := app.FindRecordById("products", e.Request.PathValue("id"))
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "产品不存在")
		}
		var body struct {
			Kind string `json:"kind"`
			Name string `json:"name"`
			URL  string `json:"url"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请求体格式无效")
		}
		if body.Kind == "pb" && body.Name != "" {
			rec.Set("images-", body.Name)
		} else if body.Kind == "legacy" && body.URL != "" {
			cur := parseLegacyImagesList(rec)
			kept := make([]map[string]any, 0, len(cur))
			for _, it := range cur {
				u, _ := it["url"].(string)
				if strings.TrimSpace(u) != strings.TrimSpace(body.URL) {
					kept = append(kept, it)
				}
			}
			rec.Set("legacy_images", kept)
		} else {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "缺少要删除的图片标识")
		}
		if err := app.Save(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		vCount := countTableRows(app, "product_variants", "product = {:pid}", dbx.Params{"pid": rec.Id})
		return response.OK(e, productAdminDTO(rec, vCount))
	}).BindFunc(requireAdmin)

	se.Router.PATCH("/api/klearvoy/admin/products/{id}/images/order", func(e *core.RequestEvent) error {
		rec, err := app.FindRecordById("products", e.Request.PathValue("id"))
		if err != nil || rec == nil {
			return response.Fail(e, http.StatusNotFound, "NOT_FOUND", "产品不存在")
		}
		var body struct {
			PBOrder      []string         `json:"pb_order"`
			LegacyImages []map[string]any `json:"legacy_images"`
			CoverKind    string           `json:"cover_kind"`
			CoverKey     string           `json:"cover_key"`
		}
		if err := e.BindBody(&body); err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "请求体格式无效")
		}
		curPB := rec.GetStringSlice("images")
		if body.PBOrder != nil {
			if len(body.PBOrder) != len(curPB) {
				return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "图片列表已变化，请刷新页面后重试")
			}
			curSet := make(map[string]int, len(curPB))
			for _, name := range curPB {
				curSet[name]++
			}
			for _, name := range body.PBOrder {
				if curSet[name] <= 0 {
					return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "图片排序包含无效或重复的文件名")
				}
				curSet[name]--
			}
			rec.Set("images", body.PBOrder)
		}
		if body.LegacyImages != nil {
			for _, it := range body.LegacyImages {
				u, ok := it["url"].(string)
				if !ok || !isSafeMediaURL(u) {
					return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "图片链接格式或协议不受支持")
				}
			}
			rec.Set("legacy_images", body.LegacyImages)
		}
		if body.CoverKind == "pb" && body.CoverKey != "" {
			cur := rec.GetStringSlice("images")
			found := false
			reordered := make([]string, 0, len(cur))
			reordered = append(reordered, body.CoverKey)
			for _, name := range cur {
				if name == body.CoverKey {
					found = true
					continue
				}
				reordered = append(reordered, name)
			}
			if !found {
				return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", "指定的主图不存在，请刷新后重试")
			}
			rec.Set("images", reordered)
			leg := parseLegacyImagesList(rec)
			for i := range leg {
				leg[i]["is_cover"] = false
			}
			rec.Set("legacy_images", leg)
		} else if body.CoverKind == "legacy" && body.CoverKey != "" {
			leg := parseLegacyImagesList(rec)
			for i := range leg {
				u, _ := leg[i]["url"].(string)
				leg[i]["is_cover"] = strings.TrimSpace(u) == strings.TrimSpace(body.CoverKey)
			}
			rec.Set("legacy_images", leg)
		}
		if err := app.Save(rec); err != nil {
			return mapAdminSaveErr(e, err)
		}
		vCount := countTableRows(app, "product_variants", "product = {:pid}", dbx.Params{"pid": rec.Id})
		return response.OK(e, productAdminDTO(rec, vCount))
	}).BindFunc(requireAdmin)

	registerContentCRUDRoutes(app, se, requireAdmin)
	registerOpsCRUDRoutes(app, se, requireAdmin)
}
