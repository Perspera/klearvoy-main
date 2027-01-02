package adminapi

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"klearvoy-server/internal/audit"
	"klearvoy-server/internal/media"
	"klearvoy-server/internal/response"
)

func parseMinAgeHours(e *core.RequestEvent, minAllowed int) (time.Duration, error) {
	var body struct {
		MinAgeHours *int `json:"min_age_hours"`
	}
	if err := e.BindBody(&body); err != nil && !errors.Is(err, io.EOF) {
		return 0, fmt.Errorf("请求体格式无效")
	}
	hours := 24
	if body.MinAgeHours != nil {
		hours = *body.MinAgeHours
	}
	if hours < minAllowed || hours > 720 {
		return 0, fmt.Errorf("min_age_hours 必须在 %d 到 720 之间", minAllowed)
	}
	return time.Duration(hours) * time.Hour, nil
}

func registerMediaOpsRoutes(app core.App, se *core.ServeEvent, requireAdmin func(*core.RequestEvent) error) {
	se.Router.POST("/api/klearvoy/admin/media/orphans/scan", func(e *core.RequestEvent) error {
		minAge, err := parseMinAgeHours(e, 0)
		if err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		}
		rep, err := media.RunOrphanCleanup(app, minAge, true)
		if err != nil {
			if errors.Is(err, media.ErrOrphanCleanupBusy) {
				return response.Fail(e, http.StatusConflict, "CONFLICT", "已有孤儿文件扫描或清理任务在运行，请稍后重试")
			}
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		return response.OK(e, rep)
	}).BindFunc(requireAdmin)

	se.Router.POST("/api/klearvoy/admin/media/orphans/cleanup", func(e *core.RequestEvent) error {
		minAge, err := parseMinAgeHours(e, 1)
		if err != nil {
			return response.Fail(e, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		}
		rep, err := media.RunOrphanCleanup(app, minAge, false)
		if err != nil {
			if errors.Is(err, media.ErrOrphanCleanupBusy) {
				return response.Fail(e, http.StatusConflict, "CONFLICT", "已有孤儿文件扫描或清理任务在运行，请稍后重试")
			}
			return response.Fail(e, http.StatusInternalServerError, "INTERNAL_ERROR", err.Error())
		}
		opID, opName := actorInfo(e)
		audit.LogAction(
			app,
			opID,
			opName,
			"PURGE",
			"media_orphans",
			"",
			fmt.Sprintf("%d deleted", rep.Deleted),
			fmt.Sprintf("scanned=%d orphans=%d min_age_hours=%d", rep.Scanned, rep.OrphanCount, rep.MinAgeHours),
			e.RealIP(),
		)
		return response.OK(e, rep)
	}).BindFunc(requireAdmin)
}
