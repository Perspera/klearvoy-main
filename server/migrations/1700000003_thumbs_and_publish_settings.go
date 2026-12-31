package migrations

import (
	"slices"

	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		// 1. Register 600x600f thumb size on image collections so pre-generated
		// WebP thumbnails align with PocketBase's native thumb naming scheme.
		targets := []struct {
			collection string
			field      string
		}{
			{"products", "images"},
			{"cases", "image"},
			{"news", "image"},
		}
		for _, t := range targets {
			col, err := app.FindCollectionByNameOrId(t.collection)
			if err != nil || col == nil {
				continue
			}
			f := col.Fields.GetByName(t.field)
			ff, ok := f.(*core.FileField)
			if !ok || ff == nil {
				continue
			}
			if !slices.Contains(ff.Thumbs, "600x600f") {
				ff.Thumbs = append(ff.Thumbs, "600x600f")
				if err := app.Save(col); err != nil {
					return err
				}
			}
		}

		// 2. Seed one-click publish settings idempotently
		settingsCol, err := app.FindCollectionByNameOrId("system_settings")
		if err != nil {
			return err
		}
		publishDefaults := []seedSetting{
			{"GITHUB_REPO", "Perspera/klearvoy-main", "SITE", "GitHub Publish Repo", "Owner/Repo for one-click Astro publish (e.g. Perspera/klearvoy-main)"},
			{"GITHUB_WORKFLOW_ID", "publish-web.yml", "SITE", "Publish Workflow File", "GitHub Actions workflow filename triggered on publish"},
			{"GITHUB_WORKFLOW_REF", "main", "SITE", "Publish Branch Ref", "Git branch/ref for workflow dispatch"},
			{"GITHUB_PUBLISH_TOKEN", "", "SITE", "GitHub Publish Token (PAT)", "Fine-Grained PAT with Actions: Read and write (optional if GITHUB_TOKEN is set in server env)"},
		}
		for _, item := range publishDefaults {
			if existing, err := app.FindFirstRecordByData(settingsCol, "key", item.Key); err == nil && existing != nil {
				continue
			}
			rec := core.NewRecord(settingsCol)
			rec.Set("key", item.Key)
			rec.Set("value", item.Value)
			rec.Set("group", item.Group)
			rec.Set("label", item.Label)
			rec.Set("description", item.Description)
			if err := app.Save(rec); err != nil {
				return err
			}
		}
		return nil
	}, func(app core.App) error {
		return nil
	})
}
