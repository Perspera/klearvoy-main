package audit

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

func LogAction(app core.App, operatorID, operatorName, action, targetType, targetID, targetName, detail, ip string) {
	col, err := app.FindCollectionByNameOrId("operation_logs")
	if err != nil || col == nil {
		return
	}
	rec := core.NewRecord(col)
	rec.Set("operator_id", operatorID)
	rec.Set("operator_name", operatorName)
	rec.Set("action", action)
	rec.Set("target_type", targetType)
	rec.Set("target_id", targetID)
	rec.Set("target_name", targetName)
	rec.Set("detail", detail)
	rec.Set("ip", ip)
	if err := app.Save(rec); err != nil {
		app.Logger().Warn("failed to write audit log", "error", err, "action", action, "target_type", targetType)
	}
}

func targetLabel(rec *core.Record) string {
	for _, key := range []string{"company_code", "slug", "code", "email", "key", "original_name", "name"} {
		if v := strings.TrimSpace(rec.GetString(key)); v != "" {
			return v
		}
	}
	return rec.Id
}

func summarizeChanges(rec *core.Record, action string) string {
	if rec == nil {
		return ""
	}
	colName := rec.Collection().Name
	if colName == "system_settings" {
		key := rec.GetString("key")
		return fmt.Sprintf("setting=%s", key)
	}
	if action == "UPDATE" {
		orig := rec.Original()
		if orig != nil {
			var changed []string
			for _, f := range rec.Collection().Fields {
				name := f.GetName()
				if name == "updated" || name == "password" || name == "tokenKey" {
					continue
				}
				oldVal := fmt.Sprintf("%v", orig.Get(name))
				newVal := fmt.Sprintf("%v", rec.Get(name))
				if oldVal != newVal {
					changed = append(changed, name)
				}
			}
			if len(changed) == 0 {
				return ""
			}
			return "changed=" + strings.Join(changed, ",")
		}
	}
	return fmt.Sprintf("%s %s", action, colName)
}

func RegisterHooks(app core.App) {
	watched := []string{
		"products",
		"product_variants",
		"dictionaries",
		"series",
		"cases",
		"news",
		"contacts",
		"users",
		"media_files",
		"system_settings",
	}

	app.OnRecordAfterCreateSuccess(watched...).BindFunc(func(e *core.RecordEvent) error {
		detail := summarizeChanges(e.Record, "CREATE")
		LogAction(e.App, "", "system", "CREATE", e.Record.Collection().Name, e.Record.Id, targetLabel(e.Record), detail, "")
		return e.Next()
	})

	app.OnRecordAfterUpdateSuccess(watched...).BindFunc(func(e *core.RecordEvent) error {
		// Skip logging no-op updates (prevents noise and satisfies idempotency invariant)
		detail := summarizeChanges(e.Record, "UPDATE")
		if detail == "" {
			return e.Next()
		}
		LogAction(e.App, "", "system", "UPDATE", e.Record.Collection().Name, e.Record.Id, targetLabel(e.Record), detail, "")
		return e.Next()
	})

	app.OnRecordAfterDeleteSuccess(watched...).BindFunc(func(e *core.RecordEvent) error {
		LogAction(e.App, "", "system", "DELETE", e.Record.Collection().Name, e.Record.Id, targetLabel(e.Record), "deleted", "")
		return e.Next()
	})
}

// ArchiveOldLogsToOSS exports operation_logs older than 12 months to object storage (S3/OSS or local fs)
// and deletes archived rows only after upload succeeds.
func ArchiveOldLogsToOSS(app core.App) {
	now := time.Now().UTC()
	cutoff := now.AddDate(-1, 0, 0).Format("2006-01-02 15:04:05.000Z")

	fsys, err := app.NewFilesystem()
	if err != nil {
		app.Logger().Error("audit archive filesystem init failed", "error", err)
		return
	}
	defer fsys.Close()

	const maxBatches = 20
	for batch := 1; batch <= maxBatches; batch++ {
		records, err := app.FindRecordsByFilter(
			"operation_logs",
			"created < {:cutoff}",
			"created",
			500,
			0,
			dbx.Params{"cutoff": cutoff},
		)
		if err != nil || len(records) == 0 {
			return
		}

		rows := make([]map[string]any, 0, len(records))
		for _, r := range records {
			rows = append(rows, map[string]any{
				"id":            r.Id,
				"operator_id":   r.GetString("operator_id"),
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
		payload, err := json.MarshalIndent(rows, "", "  ")
		if err != nil {
			app.Logger().Error("audit archive marshal failed", "error", err)
			return
		}

		key := fmt.Sprintf("archives/audit/%s/%s-%d.json", now.Format("2006-01"), now.Format("20060102T150405Z"), batch)
		if err := fsys.Upload(payload, key); err != nil {
			app.Logger().Error("audit archive upload failed", "error", err, "key", key)
			return
		}

		if err := app.RunInTransaction(func(txApp core.App) error {
			placeholders := make([]string, len(records))
			params := dbx.Params{}
			for i, r := range records {
				k := fmt.Sprintf("id%d", i)
				placeholders[i] = "{:" + k + "}"
				params[k] = r.Id
			}
			q := "DELETE FROM operation_logs WHERE id IN (" + strings.Join(placeholders, ",") + ")"
			_, err := txApp.DB().NewQuery(q).Bind(params).Execute()
			return err
		}); err != nil {
			app.Logger().Error("audit archive bulk delete failed", "key", key, "error", err)
			return
		}
		if len(records) < 500 {
			return
		}
	}
}
