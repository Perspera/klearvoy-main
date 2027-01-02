package adminapi

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
	"klearvoy-server/internal/media"
)

func TestAdminMediaOrphanScanAndCleanup(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	mux, token := buildAdminTestMux(t, app)

	// Unauthenticated requests rejected
	if r := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/media/orphans/scan", "", nil); r.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 unauth scan, got %d", r.Code)
	}
	if r := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/media/orphans/cleanup", "", nil); r.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 unauth cleanup, got %d", r.Code)
	}

	// Invalid min_age_hours rejected
	if r := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/media/orphans/scan", token, map[string]any{"min_age_hours": 999}); r.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on out-of-range min_age_hours, got %d: %s", r.Code, r.Body.String())
	}

	// Seed an orphan file inside the products collection prefix alongside one active record
	col, err := app.FindCollectionByNameOrId("products")
	if err != nil {
		t.Fatal(err)
	}
	seedActive, _ := app.FindRecordsByFilter("products", "1 = 1", "", 0, 1)
	if len(seedActive) == 0 {
		p := core.NewRecord(col)
		p.Set("company_code", "KV-ORPHAN-REF")
		p.Set("status", "ACTIVE")
		p.Set("i18n", map[string]any{"en": map[string]any{"name": "Orphan Ref", "review_status": "REVIEWED"}})
		if err := app.Save(p); err != nil {
			t.Fatal(err)
		}
	}
	fsys, err := app.NewFilesystem()
	if err != nil {
		t.Fatal(err)
	}
	defer fsys.Close()

	orphanKey := col.Id + "/missing123456789/stale.webp"
	if err := fsys.Upload([]byte("stale-orphan"), orphanKey); err != nil {
		t.Fatal(err)
	}

	// Non-dry-run cleanup rejects min_age_hours=0 (protects in-flight uploads)
	if r := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/media/orphans/cleanup", token, map[string]any{"min_age_hours": 0}); r.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 on cleanup min_age_hours=0, got %d: %s", r.Code, r.Body.String())
	}

	// Scan (dry-run) must allow min_age_hours=0 and report orphan WITHOUT deleting it
	scanRec := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/media/orphans/scan", token, map[string]any{"min_age_hours": 0})
	if scanRec.Code != http.StatusOK {
		t.Fatalf("expected 200 scan, got %d: %s", scanRec.Code, scanRec.Body.String())
	}
	var scanResp struct {
		Data media.OrphanCleanupReport `json:"data"`
	}
	if err := json.Unmarshal(scanRec.Body.Bytes(), &scanResp); err != nil {
		t.Fatal(err)
	}
	if !scanResp.Data.DryRun || scanResp.Data.OrphanCount != 1 || scanResp.Data.Deleted != 0 {
		t.Fatalf("unexpected scan report: %+v", scanResp.Data)
	}
	if ok, _ := fsys.Exists(orphanKey); !ok {
		t.Fatalf("dry-run scan must NOT delete %q", orphanKey)
	}

	// Cleanup with safe min_age_hours=1 succeeds and preserves fresh orphan
	cleanRec := doJSONReq(mux, http.MethodPost, "/api/klearvoy/admin/media/orphans/cleanup", token, map[string]any{"min_age_hours": 1})
	if cleanRec.Code != http.StatusOK {
		t.Fatalf("expected 200 cleanup, got %d: %s", cleanRec.Code, cleanRec.Body.String())
	}
	var cleanResp struct {
		Data media.OrphanCleanupReport `json:"data"`
	}
	if err := json.Unmarshal(cleanRec.Body.Bytes(), &cleanResp); err != nil {
		t.Fatal(err)
	}
	if cleanResp.Data.DryRun || cleanResp.Data.Deleted != 0 {
		t.Fatalf("fresh orphan must be spared by min_age_hours=1: %+v", cleanResp.Data)
	}
	if ok, _ := fsys.Exists(orphanKey); !ok {
		t.Fatalf("expected fresh orphan %q to remain under min_age_hours=1", orphanKey)
	}
}
