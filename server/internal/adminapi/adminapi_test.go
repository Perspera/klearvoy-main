package adminapi

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
	"klearvoy-server/internal/i18n"
	_ "klearvoy-server/migrations"
)

func TestSafeCSVCellPreventsFormulaInjection(t *testing.T) {
	cases := map[string]string{
		"=CMD|' /C calc'!A0": "'=CMD|' /C calc'!A0",
		"+1+1":               "'+1+1",
		"-2+3":               "'-2+3",
		"@SUM(A1:A2)":        "'@SUM(A1:A2)",
		"\tfoo":              "'\tfoo",
		"\rbar":              "'\rbar",
		"Normal text":        "Normal text",
		"":                   "",
	}
	for in, want := range cases {
		if got := SafeCSVCell(in); got != want {
			t.Fatalf("SafeCSVCell(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestDashboardAndSoftDeleteLifecycle(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	i18n.RegisterHooks(app)

	prodCol, _ := app.FindCollectionByNameOrId("products")
	p := core.NewRecord(prodCol)
	p.Set("company_code", "ADM-001")
	p.Set("status", "ACTIVE")
	p.Set("i18n", map[string]map[string]any{
		"en": {"name": "Test Handle", "review_status": "REVIEWED"},
	})
	if err := app.Save(p); err != nil {
		t.Fatal(err)
	}
	if countRecords(app, "products", "deleted_at = '' && status = 'ACTIVE'") != 1 {
		t.Fatalf("expected 1 active product")
	}

	p.Set("deleted_at", "2026-12-01 00:00:00.000Z")
	if err := app.Save(p); err != nil {
		t.Fatal(err)
	}
	if countRecords(app, "products", "deleted_at != ''") != 1 {
		t.Fatalf("expected 1 soft-deleted product")
	}

	p.Set("deleted_at", "")
	if err := app.Save(p); err != nil {
		t.Fatal(err)
	}
	if countRecords(app, "products", "deleted_at = '' && status = 'ACTIVE'") != 1 {
		t.Fatalf("expected product restored")
	}
}
