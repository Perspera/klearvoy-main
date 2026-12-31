package settings

import (
	"os"
	"strings"

	"github.com/pocketbase/pocketbase/core"
)

var secretKeys = map[string]bool{
	"TRANSLATION_API_KEY":  true,
	"SMTP_PASSWORD":        true,
	"GITHUB_PUBLISH_TOKEN": true,
	"GITHUB_TOKEN":         true,
}

func IsSecretKey(key string) bool {
	return secretKeys[key]
}

func MaskValue(key, value string) string {
	if IsSecretKey(key) && strings.TrimSpace(value) != "" {
		return "***"
	}
	return value
}

func Get(app core.App, key, fallback string) string {
	col, err := app.FindCollectionByNameOrId("system_settings")
	if err == nil && col != nil {
		if rec, err := app.FindFirstRecordByData(col, "key", key); err == nil && rec != nil {
			if val := strings.TrimSpace(rec.GetString("value")); val != "" {
				return val
			}
		}
	}
	if env := strings.TrimSpace(os.Getenv(key)); env != "" {
		return env
	}
	return fallback
}

func GetBool(app core.App, key string, fallback bool) bool {
	def := "false"
	if fallback {
		def = "true"
	}
	val := strings.ToLower(strings.TrimSpace(Get(app, key, def)))
	switch val {
	case "true", "1", "yes":
		return true
	case "false", "0", "no":
		return false
	default:
		return fallback
	}
}

func GetPublicSiteSettings(app core.App) map[string]string {
	return map[string]string{
		"site_name":       Get(app, "site_name", "Klearvoy"),
		"contact_email":   Get(app, "contact_email", "info@klearvoy.com"),
		"contact_phone":   Get(app, "contact_phone", "+86 198 7859 9413"),
		"contact_address": Get(app, "contact_address", "Block B, No.168, Yihe Industrial Zone, Lishui Town, Nanhai District, Foshan"),
	}
}
