package i18n

import "testing"

func TestValidateI18n(t *testing.T) {
	valid := map[string]map[string]any{
		"en": {"name": "Handle", "review_status": "REVIEWED"},
		"zh": {"name": "拉手", "review_status": "DRAFT"},
	}
	if err := ValidateI18n(valid); err != nil {
		t.Fatalf("expected valid i18n, got error: %v", err)
	}

	unknownLang := map[string]map[string]any{
		"fr": {"name": "Poignée", "review_status": "REVIEWED"},
	}
	if err := ValidateI18n(unknownLang); err == nil {
		t.Fatalf("expected error for unsupported language fr")
	}

	badStatus := map[string]map[string]any{
		"en": {"name": "Handle", "review_status": "PUBLISHED"},
	}
	if err := ValidateI18n(badStatus); err == nil {
		t.Fatalf("expected error for invalid review_status")
	}
}

func TestResolvePublic(t *testing.T) {
	raw := map[string]map[string]any{
		"en": {"name": "Soft-Close Hinge", "review_status": "REVIEWED"},
		"zh": {"name": "阻尼铰链", "review_status": "DRAFT"},
		"ar": {"name": "مفصلة ناعمة", "review_status": "REVIEWED"},
	}

	// REVIEWED requested lang returned directly without review_status field
	got, lang, ok := ResolvePublic(raw, "ar")
	if !ok || lang != "ar" || got["name"] != "مفصلة ناعمة" {
		t.Fatalf("unexpected ar resolution: ok=%v lang=%s got=%v", ok, lang, got)
	}
	if _, leaked := got["review_status"]; leaked {
		t.Fatalf("review_status must not leak in public payload")
	}

	// DRAFT requested lang must fall back to REVIEWED en
	got, lang, ok = ResolvePublic(raw, "zh")
	if !ok || lang != "en" || got["name"] != "Soft-Close Hinge" {
		t.Fatalf("expected fallback to en for DRAFT zh, got ok=%v lang=%s got=%v", ok, lang, got)
	}

	// Record with DRAFT en only must not be returned publicly
	draftOnly := map[string]map[string]any{
		"en": {"name": "Secret Draft", "review_status": "DRAFT"},
		"zh": {"name": "草稿", "review_status": "DRAFT"},
	}
	if _, _, ok := ResolvePublic(draftOnly, "en"); ok {
		t.Fatalf("DRAFT-only record must never be exposed publicly")
	}
}

func TestOrderedAndRTL(t *testing.T) {
	if len(OrderedLangs) != 10 {
		t.Fatalf("expected 10 languages, got %d", len(OrderedLangs))
	}
	if !IsRTL("ar") || !IsRTL("he") || IsRTL("en") {
		t.Fatalf("RTL check failed")
	}
	if ResolveLang("xx") != DefaultLang {
		t.Fatalf("expected unknown lang to resolve to %s", DefaultLang)
	}
}
