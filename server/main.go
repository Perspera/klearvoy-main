package main

import (
	"log"
	"net/http"
	"os"

	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/plugins/migratecmd"
	"klearvoy-server/internal/adminapi"
	"klearvoy-server/internal/audit"
	"klearvoy-server/internal/auth"
	"klearvoy-server/internal/i18n"
	"klearvoy-server/internal/media"
	"klearvoy-server/internal/publicapi"
	"klearvoy-server/internal/workflow"
	_ "klearvoy-server/migrations"
)

func main() {
	app := pocketbase.New()

	migratecmd.MustRegister(app, app.RootCmd, migratecmd.Config{
		Automigrate: false,
	})
	app.RootCmd.AddCommand(newBootstrapConfigCmd(app))

	// 1. Register global hooks
	i18n.RegisterHooks(app)
	media.RegisterHooks(app)
	audit.RegisterHooks(app)
	workflow.RegisterHooks(app)
	auth.RegisterHooks(app)
	publicapi.RegisterHooks(app)
	adminapi.RegisterHooks(app)

	// 2. Register scheduled cron jobs (disabled during isolated restore drills)
	if os.Getenv("KLEARVOY_DISABLE_CRON") != "1" {
		app.Cron().MustAdd("email_outbox_dispatch", "*/1 * * * *", func() {
			workflow.DispatchPendingEmails(app)
		})
		app.Cron().MustAdd("oss_orphan_cleanup", "0 3 * * 0", func() {
			media.CleanupOrphanFiles(app)
		})
		app.Cron().MustAdd("audit_log_archive", "0 4 1 * *", func() {
			audit.ArchiveOldLogsToOSS(app)
		})
	}

	// 3. Register API routes and legacy /workbench redirect
	app.OnServe().BindFunc(func(se *core.ServeEvent) error {
		publicapi.RegisterRoutes(app, se)
		auth.RegisterRoutes(app, se)
		adminapi.RegisterRoutes(app, se)

		se.Router.GET("/workbench", func(e *core.RequestEvent) error {
			return e.Redirect(http.StatusMovedPermanently, "/admin/")
		})
		se.Router.GET("/workbench/{path...}", func(e *core.RequestEvent) error {
			return e.Redirect(http.StatusMovedPermanently, "/admin/")
		})
		return se.Next()
	})

	if err := app.Start(); err != nil {
		log.Fatal(err)
	}
}
