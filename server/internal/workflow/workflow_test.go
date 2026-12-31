package workflow

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
	_ "klearvoy-server/migrations"
)

func TestEmailOutboxIdempotencyAndUserApproval(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	RegisterHooks(app)

	usersCol, _ := app.FindCollectionByNameOrId("users")
	u := core.NewRecord(usersCol)
	u.Set("email", "pending@example.com")
	u.Set("name", "Pending Buyer")
	u.Set("role", "USER")
	u.Set("enabled", false)
	u.SetPassword("StrongPassword12345")
	if err := app.Save(u); err != nil {
		t.Fatal(err)
	}

	// No-op update (enabled stays false) must NOT enqueue email
	u.Set("company", "Updated Co")
	if err := app.Save(u); err != nil {
		t.Fatal(err)
	}
	outbox, _ := app.FindRecordsByFilter("email_outbox", "1 = 1", "", 0, 0)
	if len(outbox) != 0 {
		t.Fatalf("expected 0 outbox rows on no-op enabled update, got %d", len(outbox))
	}

	// Transition false -> true enqueues USER_APPROVED
	u.Set("enabled", true)
	if err := app.Save(u); err != nil {
		t.Fatal(err)
	}
	outbox, _ = app.FindRecordsByFilter("email_outbox", "kind = 'USER_APPROVED'", "", 0, 0)
	if len(outbox) != 1 {
		t.Fatalf("expected 1 USER_APPROVED email, got %d", len(outbox))
	}

	// Updating again with enabled still true must NOT enqueue another email
	u.Set("phone", "123456")
	if err := app.Save(u); err != nil {
		t.Fatal(err)
	}
	outbox, _ = app.FindRecordsByFilter("email_outbox", "kind = 'USER_APPROVED'", "", 0, 0)
	if len(outbox) != 1 {
		t.Fatalf("expected still 1 USER_APPROVED email, got %d", len(outbox))
	}

	// Direct duplicate logical key must be deduplicated
	if EnqueueEmail(app, KindAdminNewUser, "admin@example.com", "sub", "body", "dup-key-1") != true {
		t.Fatalf("expected first enqueue to succeed")
	}
	if EnqueueEmail(app, KindAdminNewUser, "admin@example.com", "sub", "body", "dup-key-1") != false {
		t.Fatalf("expected duplicate enqueue to be ignored")
	}
}

func TestContactOptimisticConcurrency(t *testing.T) {
	app, err := tests.NewTestApp()
	if err != nil {
		t.Fatal(err)
	}
	defer app.Cleanup()
	RegisterHooks(app)

	col, _ := app.FindCollectionByNameOrId("contacts")
	rec := core.NewRecord(col)
	rec.Set("name", "Alice")
	rec.Set("email", "alice@example.com")
	rec.Set("message", "Hello we need handles quote")
	rec.Set("status", "NEW")
	if err := app.Save(rec); err != nil {
		t.Fatal(err)
	}
	current := rec.GetString("updated")
	if ok, _ := CheckContactExpectedUpdated(rec, current); !ok {
		t.Fatalf("expected matching updated timestamp to pass")
	}
	if ok, _ := CheckContactExpectedUpdated(rec, "2020-01-01 00:00:00.000Z"); ok {
		t.Fatalf("expected stale updated timestamp to conflict")
	}
}
