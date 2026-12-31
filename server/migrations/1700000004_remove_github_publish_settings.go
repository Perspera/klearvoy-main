package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		col, err := app.FindCollectionByNameOrId("system_settings")
		if err != nil || col == nil {
			return nil
		}
		keys := []string{
			"GITHUB_REPO",
			"GITHUB_WORKFLOW_ID",
			"GITHUB_WORKFLOW_REF",
			"GITHUB_PUBLISH_TOKEN",
		}
		for _, k := range keys {
			rec, err := app.FindFirstRecordByData(col, "key", k)
			if err != nil || rec == nil {
				continue
			}
			if err := app.Delete(rec); err != nil {
				return err
			}
		}
		return nil
	}, func(app core.App) error {
		return nil
	})
}
