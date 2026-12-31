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

		return nil
	}, func(app core.App) error {
		return nil
	})
}
