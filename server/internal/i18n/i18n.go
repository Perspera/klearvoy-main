package i18n

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

var OrderedLangs = []string{"en", "zh", "ru", "es", "pt", "ar", "he", "pl", "sr", "uk"}

const (
	DefaultLang    = "en"
	StatusDraft    = "DRAFT"
	StatusReviewed = "REVIEWED"
)

var langSet = func() map[string]bool {
	m := make(map[string]bool, len(OrderedLangs))
	for _, l := range OrderedLangs {
		m[l] = true
	}
	return m
}()

var rtlSet = map[string]bool{
	"ar": true,
	"he": true,
}

func IsSupportedLang(lang string) bool {
	return langSet[strings.TrimSpace(strings.ToLower(lang))]
}

func IsRTL(lang string) bool {
	return rtlSet[strings.TrimSpace(strings.ToLower(lang))]
}

func ResolveLang(lang string) string {
	clean := strings.TrimSpace(strings.ToLower(lang))
	if langSet[clean] {
		return clean
	}
	return DefaultLang
}

type I18nMap map[string]map[string]any

func ParseI18n(raw any) (I18nMap, error) {
	if raw == nil {
		return I18nMap{}, nil
	}
	var b []byte
	switch v := raw.(type) {
	case types.JSONRaw:
		b = []byte(v)
	case []byte:
		b = v
	case string:
		b = []byte(v)
	default:
		var err error
		b, err = json.Marshal(v)
		if err != nil {
			return nil, fmt.Errorf("invalid i18n payload: %w", err)
		}
	}
	trimmed := strings.TrimSpace(string(b))
	if trimmed == "" || trimmed == "null" {
		return I18nMap{}, nil
	}
	out := I18nMap{}
	if err := json.Unmarshal(b, &out); err != nil {
		return nil, fmt.Errorf("invalid i18n JSON: %w", err)
	}
	return out, nil
}

func ValidateI18n(raw any) error {
	m, err := ParseI18n(raw)
	if err != nil {
		return err
	}
	for lang, entry := range m {
		if !langSet[lang] {
			return fmt.Errorf("unsupported i18n language key: %q", lang)
		}
		if entry == nil {
			return fmt.Errorf("i18n entry for %q must be an object", lang)
		}
		if statusRaw, ok := entry["review_status"]; ok && statusRaw != nil {
			status, isStr := statusRaw.(string)
			if !isStr || (status != StatusDraft && status != StatusReviewed) {
				return fmt.Errorf("i18n[%s].review_status must be %q or %q", lang, StatusDraft, StatusReviewed)
			}
		}
	}
	return nil
}

// ResolvePublic returns the requested language ONLY if its review_status is REVIEWED,
// else falls back to en ONLY if en is REVIEWED, else returns ok=false.
// DRAFT translations are never exposed.
func ResolvePublic(raw any, requestedLang string) (map[string]any, string, bool) {
	m, err := ParseI18n(raw)
	if err != nil {
		return nil, "", false
	}
	lang := ResolveLang(requestedLang)
	if entry, ok := m[lang]; ok && isEntryReviewed(entry) {
		return cloneEntryWithoutInternal(entry), lang, true
	}
	if lang != DefaultLang {
		if entry, ok := m[DefaultLang]; ok && isEntryReviewed(entry) {
			return cloneEntryWithoutInternal(entry), DefaultLang, true
		}
	}
	return nil, "", false
}

func isEntryReviewed(entry map[string]any) bool {
	if entry == nil {
		return false
	}
	st, ok := entry["review_status"].(string)
	return ok && st == StatusReviewed
}

func cloneEntryWithoutInternal(entry map[string]any) map[string]any {
	out := make(map[string]any, len(entry))
	for k, v := range entry {
		if k == "review_status" {
			continue
		}
		out[k] = v
	}
	return out
}

func StringField(m map[string]any, key string) string {
	if m == nil {
		return ""
	}
	v, ok := m[key]
	if !ok || v == nil {
		return ""
	}
	s, _ := v.(string)
	return s
}

func RegisterHooks(app core.App) {
	i18nCollections := []string{"dictionaries", "series", "products", "cases", "news"}
	validateI18nHook := func(e *core.RecordEvent) error {
		if err := ValidateI18n(e.Record.Get("i18n")); err != nil {
			return fmt.Errorf("VALIDATION_ERROR: %w", err)
		}
		return e.Next()
	}
	app.OnRecordCreate(i18nCollections...).BindFunc(validateI18nHook)
	app.OnRecordUpdate(i18nCollections...).BindFunc(validateI18nHook)

	validateProductDictTypes := func(e *core.RecordEvent) error {
		singleChecks := map[string]string{
			"category":       "category",
			"style":          "style",
			"install_method": "install_method",
		}
		for field, expectedType := range singleChecks {
			id := e.Record.GetString(field)
			if id == "" {
				continue
			}
			rec, err := e.App.FindRecordById("dictionaries", id)
			if err != nil {
				return fmt.Errorf("VALIDATION_ERROR: %s references missing dictionary %q", field, id)
			}
			if rec.GetString("type") != expectedType {
				return fmt.Errorf("VALIDATION_ERROR: %s must reference dictionary type %q, got %q", field, expectedType, rec.GetString("type"))
			}
		}
		multiChecks := map[string]string{
			"materials": "material",
			"finishes":  "finish",
		}
		for field, expectedType := range multiChecks {
			ids := e.Record.GetStringSlice(field)
			for _, id := range ids {
				if id == "" {
					continue
				}
				rec, err := e.App.FindRecordById("dictionaries", id)
				if err != nil {
					return fmt.Errorf("VALIDATION_ERROR: %s references missing dictionary %q", field, id)
				}
				if rec.GetString("type") != expectedType {
					return fmt.Errorf("VALIDATION_ERROR: %s must reference dictionary type %q, got %q", field, expectedType, rec.GetString("type"))
				}
			}
		}
		return e.Next()
	}
	app.OnRecordCreate("products").BindFunc(validateProductDictTypes)
	app.OnRecordUpdate("products").BindFunc(validateProductDictTypes)
}
