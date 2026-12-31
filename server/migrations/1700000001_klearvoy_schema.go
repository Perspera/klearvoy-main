package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func floatPtr(v float64) *float64 { return &v }

func saveOrSkip(app core.App, name string, build func() (*core.Collection, error)) (*core.Collection, error) {
	if existing, err := app.FindCollectionByNameOrId(name); err == nil && existing != nil {
		return existing, nil
	}
	col, err := build()
	if err != nil {
		return nil, err
	}
	if err := app.Save(col); err != nil {
		return nil, err
	}
	return col, nil
}

func init() {
	m.Register(func(app core.App) error {
		// 1. dictionaries
		dictCol, err := saveOrSkip(app, "dictionaries", func() (*core.Collection, error) {
			col := core.NewBaseCollection("dictionaries")
			col.Fields.Add(
				&core.SelectField{Name: "type", Values: []string{"category", "style", "finish", "material", "install_method"}, Required: true, MaxSelect: 1},
				&core.TextField{Name: "code", Required: true, Max: 100},
				&core.NumberField{Name: "sort_order"},
				&core.JSONField{Name: "i18n", Required: true, MaxSize: 2 * 1024 * 1024},
				&core.AutodateField{Name: "created", OnCreate: true},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			col.Indexes = types.JSONArray[string]{
				"CREATE UNIQUE INDEX idx_dictionaries_type_code ON dictionaries (type, code)",
				"CREATE INDEX idx_dictionaries_type_sort ON dictionaries (type, sort_order)",
			}
			return col, nil
		})
		if err != nil {
			return err
		}

		// 2. series
		seriesCol, err := saveOrSkip(app, "series", func() (*core.Collection, error) {
			col := core.NewBaseCollection("series")
			col.Fields.Add(
				&core.TextField{Name: "slug", Required: true, Max: 120},
				&core.NumberField{Name: "sort_order"},
				&core.JSONField{Name: "i18n", Required: true, MaxSize: 2 * 1024 * 1024},
				&core.AutodateField{Name: "created", OnCreate: true},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			col.Indexes = types.JSONArray[string]{
				"CREATE UNIQUE INDEX idx_series_slug ON series (slug)",
			}
			return col, nil
		})
		if err != nil {
			return err
		}

		// 3. Extend built-in users auth collection (lock rules to superusers only)
		usersCol, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			usersCol = core.NewAuthCollection("users")
		}
		ensureField := func(f core.Field) {
			if usersCol.Fields.GetByName(f.GetName()) == nil {
				usersCol.Fields.Add(f)
			}
		}
		ensureField(&core.TextField{Name: "name", Max: 120})
		ensureField(&core.TextField{Name: "phone", Max: 50})
		ensureField(&core.TextField{Name: "company", Max: 255})
		ensureField(&core.TextField{Name: "country", Max: 120})
		ensureField(&core.TextField{Name: "position", Max: 120})
		ensureField(&core.TextField{Name: "source_channel", Max: 120})
		ensureField(&core.SelectField{Name: "role", Values: []string{"USER", "ADMIN"}, MaxSelect: 1})
		ensureField(&core.BoolField{Name: "enabled"})
		ensureField(&core.AutodateField{Name: "created", OnCreate: true})
		ensureField(&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true})
		// Lock down built-in API rules so all auth flows go through /api/klearvoy/auth/*
		usersCol.ListRule = nil
		usersCol.ViewRule = nil
		usersCol.CreateRule = nil
		usersCol.UpdateRule = nil
		usersCol.DeleteRule = nil
		usersCol.AuthRule = nil
		if err := app.Save(usersCol); err != nil {
			return err
		}

		// 4. products
		productsCol, err := saveOrSkip(app, "products", func() (*core.Collection, error) {
			col := core.NewBaseCollection("products")
			col.Fields.Add(
				&core.TextField{Name: "company_code", Required: true, Max: 100},
				&core.TextField{Name: "sht_model", Max: 100},
				&core.RelationField{Name: "series", CollectionId: seriesCol.Id, MaxSelect: 1},
				&core.RelationField{Name: "category", CollectionId: dictCol.Id, MaxSelect: 1},
				&core.RelationField{Name: "style", CollectionId: dictCol.Id, MaxSelect: 1},
				&core.RelationField{Name: "install_method", CollectionId: dictCol.Id, MaxSelect: 1},
				&core.RelationField{Name: "materials", CollectionId: dictCol.Id, MaxSelect: 50},
				&core.RelationField{Name: "finishes", CollectionId: dictCol.Id, MaxSelect: 50},
				&core.TextField{Name: "subtype", Max: 100},
				&core.SelectField{Name: "status", Values: []string{"ACTIVE", "INACTIVE", "DRAFT"}, Required: true, MaxSelect: 1},
				&core.BoolField{Name: "needs_review"},
				&core.TextField{Name: "remark", Max: 5000},
				&core.FileField{Name: "images", MaxSelect: 20, MaxSize: 20 * 1024 * 1024},
				&core.JSONField{Name: "legacy_images", MaxSize: 2 * 1024 * 1024},
				&core.RelationField{Name: "creator", CollectionId: usersCol.Id, MaxSelect: 1},
				&core.DateField{Name: "deleted_at"},
				&core.JSONField{Name: "i18n", Required: true, MaxSize: 4 * 1024 * 1024},
				&core.AutodateField{Name: "created", OnCreate: true},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			col.Indexes = types.JSONArray[string]{
				"CREATE UNIQUE INDEX idx_products_company_code_active ON products (company_code) WHERE deleted_at = ''",
				"CREATE INDEX idx_products_status_deleted ON products (status, deleted_at)",
			}
			return col, nil
		})
		if err != nil {
			return err
		}

		// 5. product_variants
		if _, err := saveOrSkip(app, "product_variants", func() (*core.Collection, error) {
			col := core.NewBaseCollection("product_variants")
			col.Fields.Add(
				&core.RelationField{Name: "product", CollectionId: productsCol.Id, Required: true, CascadeDelete: true, MaxSelect: 1},
				&core.TextField{Name: "variant_code", Max: 100},
				&core.TextField{Name: "size_text", Max: 255},
				&core.NumberField{Name: "length_mm", Min: floatPtr(0)},
				&core.NumberField{Name: "width_mm", Min: floatPtr(0)},
				&core.NumberField{Name: "height_mm", Min: floatPtr(0)},
				&core.NumberField{Name: "thickness_mm", Min: floatPtr(0)},
				&core.TextField{Name: "install_method_code", Max: 50},
				&core.BoolField{Name: "is_default"},
				&core.BoolField{Name: "needs_review"},
				&core.NumberField{Name: "sort_order"},
				&core.AutodateField{Name: "created", OnCreate: true},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			col.Indexes = types.JSONArray[string]{
				"CREATE INDEX idx_variants_product_sort ON product_variants (product, sort_order)",
			}
			return col, nil
		}); err != nil {
			return err
		}

		// 6. cases
		if _, err := saveOrSkip(app, "cases", func() (*core.Collection, error) {
			col := core.NewBaseCollection("cases")
			col.Fields.Add(
				&core.TextField{Name: "sector", Max: 80},
				&core.FileField{Name: "image", MaxSelect: 1, MaxSize: 20 * 1024 * 1024},
				&core.TextField{Name: "legacy_image", Max: 1000},
				&core.SelectField{Name: "status", Values: []string{"PUBLISHED", "DRAFT"}, Required: true, MaxSelect: 1},
				&core.NumberField{Name: "sort_order"},
				&core.DateField{Name: "deleted_at"},
				&core.JSONField{Name: "i18n", Required: true, MaxSize: 4 * 1024 * 1024},
				&core.AutodateField{Name: "created", OnCreate: true},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			col.Indexes = types.JSONArray[string]{
				"CREATE INDEX idx_cases_status_deleted ON cases (status, deleted_at)",
			}
			return col, nil
		}); err != nil {
			return err
		}

		// 7. news
		if _, err := saveOrSkip(app, "news", func() (*core.Collection, error) {
			col := core.NewBaseCollection("news")
			col.Fields.Add(
				&core.TextField{Name: "category", Max: 80},
				&core.FileField{Name: "image", MaxSelect: 1, MaxSize: 20 * 1024 * 1024},
				&core.TextField{Name: "legacy_image", Max: 1000},
				&core.SelectField{Name: "status", Values: []string{"PUBLISHED", "DRAFT"}, Required: true, MaxSelect: 1},
				&core.BoolField{Name: "featured"},
				&core.NumberField{Name: "sort_order"},
				&core.DateField{Name: "published_at"},
				&core.DateField{Name: "deleted_at"},
				&core.JSONField{Name: "i18n", Required: true, MaxSize: 4 * 1024 * 1024},
				&core.AutodateField{Name: "created", OnCreate: true},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			col.Indexes = types.JSONArray[string]{
				"CREATE INDEX idx_news_status_deleted ON news (status, deleted_at)",
			}
			return col, nil
		}); err != nil {
			return err
		}

		// 8. contacts
		if _, err := saveOrSkip(app, "contacts", func() (*core.Collection, error) {
			col := core.NewBaseCollection("contacts")
			col.Fields.Add(
				&core.TextField{Name: "name", Required: true, Max: 120},
				&core.EmailField{Name: "email", Required: true},
				&core.TextField{Name: "phone", Max: 60},
				&core.TextField{Name: "company", Max: 255},
				&core.TextField{Name: "subject", Max: 500},
				&core.TextField{Name: "message", Required: true, Max: 10000},
				&core.SelectField{Name: "status", Values: []string{"NEW", "PROCESSING", "REPLIED", "CLOSED"}, Required: true, MaxSelect: 1},
				&core.TextField{Name: "admin_reply", Max: 10000},
				&core.TextField{Name: "replied_by", Max: 200},
				&core.DateField{Name: "replied_at"},
				&core.AutodateField{Name: "created", OnCreate: true},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			col.Indexes = types.JSONArray[string]{
				"CREATE INDEX idx_contacts_status_created ON contacts (status, created DESC)",
			}
			return col, nil
		}); err != nil {
			return err
		}

		// 9. media_files
		if _, err := saveOrSkip(app, "media_files", func() (*core.Collection, error) {
			col := core.NewBaseCollection("media_files")
			col.Fields.Add(
				&core.TextField{Name: "original_name", Required: true, Max: 500},
				&core.TextField{Name: "file_type", Max: 120},
				&core.TextField{Name: "suffix", Max: 30},
				&core.NumberField{Name: "file_size", Min: floatPtr(0)},
				&core.FileField{Name: "file", MaxSelect: 1, MaxSize: 500 * 1024 * 1024},
				&core.TextField{Name: "legacy_url", Max: 1000},
				&core.TextField{Name: "legacy_path", Max: 1000},
				&core.TextField{Name: "business_type", Max: 80},
				&core.TextField{Name: "business_id", Max: 120},
				&core.BoolField{Name: "sensitive"},
				&core.TextField{Name: "uploader_id", Max: 120},
				&core.TextField{Name: "uploader_name", Max: 120},
				&core.AutodateField{Name: "created", OnCreate: true},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			col.Indexes = types.JSONArray[string]{
				"CREATE INDEX idx_media_files_business ON media_files (business_type, business_id)",
			}
			return col, nil
		}); err != nil {
			return err
		}

		// 10. system_settings
		if _, err := saveOrSkip(app, "system_settings", func() (*core.Collection, error) {
			col := core.NewBaseCollection("system_settings")
			col.Fields.Add(
				&core.TextField{Name: "key", Required: true, Max: 120},
				&core.TextField{Name: "value", Max: 10000},
				&core.SelectField{Name: "group", Values: []string{"SITE", "SECURITY", "TRANSLATION", "MAIL"}, Required: true, MaxSelect: 1},
				&core.TextField{Name: "label", Max: 255},
				&core.TextField{Name: "description", Max: 1000},
				&core.AutodateField{Name: "created", OnCreate: true},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			col.Indexes = types.JSONArray[string]{
				"CREATE UNIQUE INDEX idx_system_settings_key ON system_settings (key)",
			}
			return col, nil
		}); err != nil {
			return err
		}

		// 11. operation_logs
		if _, err := saveOrSkip(app, "operation_logs", func() (*core.Collection, error) {
			col := core.NewBaseCollection("operation_logs")
			col.Fields.Add(
				&core.TextField{Name: "operator_id", Max: 120},
				&core.TextField{Name: "operator_name", Max: 150},
				&core.SelectField{Name: "action", Values: []string{"CREATE", "UPDATE", "DELETE", "RESTORE", "PURGE", "LOGIN", "TRANSLATE", "EXPORT"}, Required: true, MaxSelect: 1},
				&core.TextField{Name: "target_type", Max: 80},
				&core.TextField{Name: "target_id", Max: 120},
				&core.TextField{Name: "target_name", Max: 500},
				&core.TextField{Name: "detail", Max: 10000},
				&core.TextField{Name: "ip", Max: 80},
				&core.AutodateField{Name: "created", OnCreate: true},
			)
			col.Indexes = types.JSONArray[string]{
				"CREATE INDEX idx_oplogs_created ON operation_logs (created DESC)",
			}
			return col, nil
		}); err != nil {
			return err
		}

		// 12. email_outbox
		if _, err := saveOrSkip(app, "email_outbox", func() (*core.Collection, error) {
			col := core.NewBaseCollection("email_outbox")
			col.Fields.Add(
				&core.TextField{Name: "dedupe_key", Required: true, Max: 128},
				&core.SelectField{Name: "kind", Values: []string{"ADMIN_NEW_USER", "USER_APPROVED", "USER_DISABLED"}, Required: true, MaxSelect: 1},
				&core.TextField{Name: "recipient", Required: true, Max: 255},
				&core.TextField{Name: "subject", Required: true, Max: 500},
				&core.TextField{Name: "body", Required: true, Max: 20000},
				&core.SelectField{Name: "status", Values: []string{"PENDING", "SENT", "FAILED"}, Required: true, MaxSelect: 1},
				&core.NumberField{Name: "attempts", Min: floatPtr(0)},
				&core.TextField{Name: "last_error", Max: 1000},
				&core.DateField{Name: "next_attempt_at"},
				&core.DateField{Name: "sent_at"},
				&core.AutodateField{Name: "created", OnCreate: true},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			col.Indexes = types.JSONArray[string]{
				"CREATE UNIQUE INDEX idx_email_outbox_dedupe ON email_outbox (dedupe_key)",
				"CREATE INDEX idx_email_outbox_due ON email_outbox (status, next_attempt_at)",
			}
			return col, nil
		}); err != nil {
			return err
		}

		return nil
	}, func(app core.App) error {
		names := []string{
			"email_outbox",
			"operation_logs",
			"system_settings",
			"media_files",
			"contacts",
			"news",
			"cases",
			"product_variants",
			"products",
			"series",
			"dictionaries",
		}
		for _, name := range names {
			if col, err := app.FindCollectionByNameOrId(name); err == nil && col != nil {
				if err := app.Delete(col); err != nil {
					return err
				}
			}
		}
		return nil
	})
}
