package main

import (
	"testing"
)

func TestMappings(t *testing.T) {
	if mapProductStatus("正常") != "ACTIVE" {
		t.Fatal("expected 正常 -> ACTIVE")
	}
	if mapProductStatus("停产") != "INACTIVE" {
		t.Fatal("expected 停产 -> INACTIVE")
	}
	if mapProductStatus("测试中") != "DRAFT" {
		t.Fatal("expected 测试中 -> DRAFT")
	}
	if mapReviewStatus("reviewed") != "REVIEWED" || mapReviewStatus("draft") != "DRAFT" {
		t.Fatal("unexpected review status mapping")
	}
	if mapEmailKind("PENDING_REVIEW") != "ADMIN_NEW_USER" ||
		mapEmailKind("ACCOUNT_ENABLED") != "USER_APPROVED" ||
		mapEmailKind("ACCOUNT_DISABLED") != "USER_DISABLED" {
		t.Fatal("unexpected email kind mapping")
	}
}

func TestNormalizeLegacyImages(t *testing.T) {
	imgs := normalizeLegacyImages(
		[]string{"https://oss/a.jpg", "https://oss/b.jpg", "https://oss/a.jpg", ""},
		"https://oss/b.jpg",
		[]string{"A", "B"},
	)
	if len(imgs) != 2 {
		t.Fatalf("expected 2 deduplicated images, got %d", len(imgs))
	}
	if imgs[0]["is_cover"] != false || imgs[1]["is_cover"] != true {
		t.Fatalf("expected b.jpg as cover, got %+v", imgs)
	}
}

func TestDiffCounts(t *testing.T) {
	a := CountSnapshot{ActiveProducts: 10, Variants: 20, Dictionaries: 54, ProductReviewedTr: 20, SeriesReviewedTr: 6, PendingUsers: 2}
	b := CountSnapshot{ActiveProducts: 10, Variants: 19, Dictionaries: 54, ProductReviewedTr: 20, SeriesReviewedTr: 6, PendingUsers: 2}
	diffs := DiffCounts(a, b)
	if len(diffs) != 1 {
		t.Fatalf("expected 1 diff, got %v", diffs)
	}
	c := a
	c.ProductReviewedTr = 19
	if len(DiffCounts(a, c)) != 1 {
		t.Fatalf("expected 1 translation diff")
	}
}
