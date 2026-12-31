package adminapi

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

func TestSafeCSVCellLeadingWhitespaceAndNewline(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"hello", "hello"},
		{"=SUM(A1)", "'=SUM(A1)"},
		{"  =CMD()", "'  =CMD()"},
		{"\n=1+1", "'\n=1+1"},
		{"\t+123", "'\t+123"},
		{" -2+3", "' -2+3"},
		{"\r\n@foo", "'\r\n@foo"},
		{"", ""},
	}
	for _, tc := range cases {
		if got := SafeCSVCell(tc.in); got != tc.want {
			t.Errorf("SafeCSVCell(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestBuildAdminProductImagesUnifiedCover(t *testing.T) {
	col := core.NewBaseCollection("products")
	col.Id = "pcol123"
	rec := core.NewRecord(col)
	rec.Id = "prod1"
	rec.Set("images", []string{"pb1.webp", "pb2.webp"})
	rec.Set("legacy_images", []map[string]any{
		{"url": "https://cdn.example.com/leg1.jpg", "is_cover": false},
		{"url": "https://cdn.example.com/leg2.jpg", "is_cover": true},
	})

	thumb, list := buildAdminProductImages(rec)
	if len(list) != 4 {
		t.Fatalf("expected 4 images, got %d", len(list))
	}
	coverCount := 0
	for _, it := range list {
		if ic, _ := it["is_cover"].(bool); ic {
			coverCount++
		}
	}
	if coverCount != 1 {
		t.Fatalf("expected exactly 1 cover image, got %d (%v)", coverCount, list)
	}
	if list[0]["url"] != "https://cdn.example.com/leg2.jpg" || thumb != "https://cdn.example.com/leg2.jpg" {
		t.Fatalf("expected legacy cover at index 0, got first=%v thumb=%q", list[0], thumb)
	}

	// Clearing legacy is_cover promotes PB image 0 to sole cover.
	rec.Set("legacy_images", []map[string]any{
		{"url": "https://cdn.example.com/leg1.jpg", "is_cover": false},
	})
	thumb, list = buildAdminProductImages(rec)
	coverCount = 0
	for _, it := range list {
		if ic, _ := it["is_cover"].(bool); ic {
			coverCount++
		}
	}
	if coverCount != 1 || list[0]["kind"] != "pb" || list[0]["name"] != "pb1.webp" {
		t.Fatalf("expected pb1.webp as sole cover, got thumb=%q list=%v", thumb, list)
	}
}
