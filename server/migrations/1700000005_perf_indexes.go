package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		stmts := []string{
			"CREATE INDEX IF NOT EXISTS idx_products_series ON products (series)",
			"CREATE INDEX IF NOT EXISTS idx_products_category ON products (category)",
			"CREATE INDEX IF NOT EXISTS idx_products_style ON products (style)",
			"CREATE INDEX IF NOT EXISTS idx_products_install_method ON products (install_method)",
			"CREATE INDEX IF NOT EXISTS idx_product_variants_length_mm ON product_variants (length_mm)",
			"CREATE INDEX IF NOT EXISTS idx_users_enabled ON users (enabled)",
			"CREATE INDEX IF NOT EXISTS idx_oplogs_action_target_created ON operation_logs (action, target_type, created DESC)",
		}
		for _, stmt := range stmts {
			if _, err := app.DB().NewQuery(stmt).Execute(); err != nil {
				return err
			}
		}
		return nil
	}, func(app core.App) error {
		stmts := []string{
			"DROP INDEX IF EXISTS idx_products_series",
			"DROP INDEX IF EXISTS idx_products_category",
			"DROP INDEX IF EXISTS idx_products_style",
			"DROP INDEX IF EXISTS idx_products_install_method",
			"DROP INDEX IF EXISTS idx_product_variants_length_mm",
			"DROP INDEX IF EXISTS idx_users_enabled",
			"DROP INDEX IF EXISTS idx_oplogs_action_target_created",
		}
		for _, stmt := range stmts {
			if _, err := app.DB().NewQuery(stmt).Execute(); err != nil {
				return err
			}
		}
		return nil
	})
}
