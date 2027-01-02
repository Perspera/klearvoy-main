package workflow

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"math"
	"net/mail"
	"strings"
	"sync/atomic"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/mailer"
	"klearvoy-server/internal/settings"
)

const (
	KindAdminNewUser = "ADMIN_NEW_USER"
	KindUserApproved = "USER_APPROVED"
	KindUserDisabled = "USER_DISABLED"
)

func DedupeHash(logicalKey string) string {
	sum := sha256.Sum256([]byte(logicalKey))
	return hex.EncodeToString(sum[:])
}

// EnqueueEmail inserts an email_outbox record idempotently using SHA-256(logicalKey).
// Errors are logged and never propagate to fail the caller's main business transaction.
func EnqueueEmail(app core.App, kind, recipient, subject, body, logicalKey string) bool {
	recipient = strings.TrimSpace(recipient)
	if recipient == "" {
		return false
	}
	col, err := app.FindCollectionByNameOrId("email_outbox")
	if err != nil || col == nil {
		app.Logger().Warn("email_outbox collection missing", "error", err)
		return false
	}
	dedupeKey := DedupeHash(logicalKey)
	if existing, err := app.FindFirstRecordByData(col, "dedupe_key", dedupeKey); err == nil && existing != nil {
		return false
	}
	rec := core.NewRecord(col)
	rec.Set("dedupe_key", dedupeKey)
	rec.Set("kind", kind)
	rec.Set("recipient", recipient)
	rec.Set("subject", subject)
	rec.Set("body", body)
	rec.Set("status", "PENDING")
	rec.Set("attempts", 0)
	rec.Set("next_attempt_at", time.Now().UTC().Format("2006-01-02 15:04:05.000Z"))
	if err := app.Save(rec); err != nil {
		app.Logger().Warn("failed to enqueue email", "kind", kind, "recipient", recipient, "error", err)
		return false
	}
	return true
}

func EnqueueNewUserNotification(app core.App, userRec *core.Record) {
	recipientsRaw := settings.Get(app, "MAIL_ADMIN_RECIPIENTS", "")
	if recipientsRaw == "" {
		return
	}
	email := userRec.GetString("email")
	name := userRec.GetString("name")
	company := userRec.GetString("company")
	subject := fmt.Sprintf("[Klearvoy] New trade buyer registration: %s", email)
	body := fmt.Sprintf("A new trade buyer registered and is pending review.\n\nName: %s\nEmail: %s\nCompany: %s\nUser ID: %s\n", name, email, company, userRec.Id)
	for _, r := range strings.Split(recipientsRaw, ",") {
		to := strings.TrimSpace(r)
		if to == "" {
			continue
		}
		logicalKey := fmt.Sprintf("%s:%s:%s", KindAdminNewUser, userRec.Id, strings.ToLower(to))
		EnqueueEmail(app, KindAdminNewUser, to, subject, body, logicalKey)
	}
}

func RegisterHooks(app core.App) {
	// Idempotent user enable/disable notification: compare against the persisted DB row
	// before execution so reused *core.Record pointers never emit duplicate emails.
	app.OnRecordUpdateExecute("users").BindFunc(func(e *core.RecordEvent) error {
		prev, err := e.App.FindRecordById("users", e.Record.Id)
		if err != nil || prev == nil {
			return e.Next()
		}
		oldEnabled := prev.GetBool("enabled")
		newEnabled := e.Record.GetBool("enabled")
		if err := e.Next(); err != nil {
			return err
		}
		if oldEnabled == newEnabled {
			return nil
		}

		email := e.Record.GetString("email")
		name := e.Record.GetString("name")
		updatedMarker := e.Record.GetString("updated")
		if !oldEnabled && newEnabled {
			EnqueueEmail(
				e.App,
				KindUserApproved,
				email,
				"Your Klearvoy Trade Account Has Been Approved",
				fmt.Sprintf("Hello %s,\n\nYour Klearvoy trade buyer account (%s) has been approved and is now active. You can sign in anytime.\n", name, email),
				fmt.Sprintf("%s:%s:%s", KindUserApproved, e.Record.Id, updatedMarker),
			)
		} else if oldEnabled && !newEnabled {
			EnqueueEmail(
				e.App,
				KindUserDisabled,
				email,
				"Your Klearvoy Trade Account Status Updated",
				fmt.Sprintf("Hello %s,\n\nYour Klearvoy trade buyer account (%s) has been disabled. Please contact info@klearvoy.com for assistance.\n", name, email),
				fmt.Sprintf("%s:%s:%s", KindUserDisabled, e.Record.Id, updatedMarker),
			)
		}
		return nil
	})

	// Contacts: auto-fill replied_at when admin_reply transitions to non-empty
	app.OnRecordUpdate("contacts").BindFunc(func(e *core.RecordEvent) error {
		prev, _ := e.App.FindRecordById("contacts", e.Record.Id)
		oldReply := ""
		if prev != nil {
			oldReply = strings.TrimSpace(prev.GetString("admin_reply"))
		}
		newReply := strings.TrimSpace(e.Record.GetString("admin_reply"))
		if newReply != "" && newReply != oldReply {
			e.Record.Set("replied_at", time.Now().UTC().Format("2006-01-02 15:04:05.000Z"))
			if e.Record.GetString("status") == "NEW" || e.Record.GetString("status") == "PROCESSING" {
				e.Record.Set("status", "REPLIED")
			}
		}
		return e.Next()
	})
}

// CheckContactExpectedUpdated enforces optimistic concurrency on contact updates.
// Returns (true, "") when safe to proceed, or (false, currentUpdated) on conflict.
func CheckContactExpectedUpdated(rec *core.Record, expectedUpdated string) (bool, string) {
	expected := strings.TrimSpace(expectedUpdated)
	current := strings.TrimSpace(rec.GetString("updated"))
	if expected == "" {
		return true, current
	}
	return expected == current, current
}

var dispatchRunning atomic.Bool

// DispatchPendingEmails sends due email_outbox entries via PocketBase native SMTP client.
func DispatchPendingEmails(app core.App) int {
	if !dispatchRunning.CompareAndSwap(false, true) {
		return 0
	}
	defer dispatchRunning.Store(false)

	if !settings.GetBool(app, "MAIL_ENABLED", false) {
		return 0
	}
	now := time.Now().UTC()
	nowStr := now.Format("2006-01-02 15:04:05.000Z")
	due, err := app.FindRecordsByFilter(
		"email_outbox",
		"status = 'PENDING' && attempts < 5 && (next_attempt_at = '' || next_attempt_at <= {:now})",
		"created",
		20,
		0,
		dbx.Params{"now": nowStr},
	)
	if err != nil || len(due) == 0 {
		return 0
	}

	smtpCfg := app.Settings().SMTP
	fromAddr := mail.Address{
		Address: strings.TrimSpace(app.Settings().Meta.SenderAddress),
		Name:    app.Settings().Meta.SenderName,
	}
	if !smtpCfg.Enabled {
		app.Logger().Warn("MAIL_ENABLED=true but PocketBase SMTP is disabled; skipping dispatch", "pending", len(due))
		return 0
	}
	if fromAddr.Address == "" {
		app.Logger().Warn("MAIL_ENABLED=true but SenderAddress is empty; skipping dispatch", "pending", len(due))
		return 0
	}

	client := app.NewMailClient()
	sentCount := 0
	batchDeadline := time.Now().UTC().Add(45 * time.Second)
	for _, rec := range due {
		if time.Now().UTC().After(batchDeadline) {
			break
		}
		attemptNow := time.Now().UTC()
		prevAttempts := rec.GetInt("attempts")
		if prevAttempts >= 5 {
			rec.Set("status", "FAILED")
			rec.Set("next_attempt_at", "")
			if saveErr := app.Save(rec); saveErr != nil {
				app.Logger().Warn("email_outbox quarantine save failed", "id", rec.Id, "error", saveErr)
			}
			continue
		}
		attempts := prevAttempts + 1
		// Advance attempts and lease window BEFORE sending so a post-send DB save error
		// cannot trigger infinite minute-by-minute resending.
		rec.Set("attempts", attempts)
		rec.Set("next_attempt_at", attemptNow.Add(5*time.Minute).Format("2006-01-02 15:04:05.000Z"))
		if err := app.Save(rec); err != nil {
			app.Logger().Warn("email_outbox lease save failed", "id", rec.Id, "error", err)
			continue
		}

		msg := &mailer.Message{
			From:    fromAddr,
			To:      []mail.Address{{Address: rec.GetString("recipient")}},
			Subject: rec.GetString("subject"),
			Text:    rec.GetString("body"),
		}
		if err := client.Send(msg); err != nil {
			errMsg := err.Error()
			if len(errMsg) > 900 {
				errMsg = errMsg[:900]
			}
			rec.Set("last_error", errMsg)
			if attempts >= 5 {
				rec.Set("status", "FAILED")
				rec.Set("next_attempt_at", "")
			} else {
				backoffMin := int(math.Pow(2, float64(attempts)))
				jitterSec := int(attemptNow.UnixNano() % 30)
				if jitterSec < 0 {
					jitterSec = -jitterSec
				}
				rec.Set("next_attempt_at", attemptNow.Add(time.Duration(backoffMin)*time.Minute+time.Duration(jitterSec)*time.Second).Format("2006-01-02 15:04:05.000Z"))
			}
			if saveErr := app.Save(rec); saveErr != nil {
				app.Logger().Warn("email_outbox failure update failed", "id", rec.Id, "error", saveErr)
			}
			continue
		}
		sentNowStr := time.Now().UTC().Format("2006-01-02 15:04:05.000Z")
		rec.Set("status", "SENT")
		rec.Set("sent_at", sentNowStr)
		rec.Set("next_attempt_at", "")
		rec.Set("last_error", "")
		if err := app.Save(rec); err != nil {
			app.Logger().Warn("email_outbox sent status save failed", "id", rec.Id, "error", err)
			continue
		}
		sentCount++
	}
	return sentCount
}
