package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

type seedSetting struct {
	Key         string
	Value       string
	Group       string
	Label       string
	Description string
}

func init() {
	m.Register(func(app core.App) error {
		col, err := app.FindCollectionByNameOrId("system_settings")
		if err != nil {
			return err
		}
		defaults := []seedSetting{
			{"site_name", "Klearvoy", "SITE", "Site Name", "Public site display name"},
			{"contact_email", "info@klearvoy.com", "SITE", "Contact Email", "Public inquiry email address"},
			{"contact_phone", "+86 198 7859 9413", "SITE", "Contact Phone", "Public WhatsApp / phone number"},
			{"contact_address", "Block B, No.168, Yihe Industrial Zone, Lishui Town, Nanhai District, Foshan", "SITE", "Contact Address", "Factory address"},
			{"registration_approval", "true", "SECURITY", "Registration Approval", "Require admin approval before newly registered buyers can sign in"},
			{"TRANSLATION_ENABLED", "false", "TRANSLATION", "AI Translation Enabled", "Enable OpenAI-compatible machine translation"},
			{"TRANSLATION_BASE_URL", "", "TRANSLATION", "Translation Base URL", "Public HTTPS OpenAI-compatible endpoint URL"},
			{"TRANSLATION_MODEL", "gpt-4o-mini", "TRANSLATION", "Translation Model", "Model name for translation requests"},
			{"TRANSLATION_API_KEY", "", "TRANSLATION", "Translation API Key", "Secret API key (masked in admin responses)"},
			{"MAIL_ENABLED", "false", "MAIL", "Approval Mail Enabled", "Enable async email_outbox dispatching via PocketBase SMTP"},
			{"MAIL_ADMIN_RECIPIENTS", "", "MAIL", "Admin Mail Recipients", "Comma-separated recipient emails for new buyer registrations"},
		}
		for _, item := range defaults {
			if existing, err := app.FindFirstRecordByData(col, "key", item.Key); err == nil && existing != nil {
				continue
			}
			rec := core.NewRecord(col)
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
