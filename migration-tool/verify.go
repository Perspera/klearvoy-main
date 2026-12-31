package main

import (
	"database/sql"
	"fmt"
	"strings"
)

type CountSnapshot struct {
	ActiveProducts    int `json:"active_products"`
	Variants          int `json:"product_variants"`
	Dictionaries      int `json:"dictionaries"`
	ProductReviewedTr int `json:"product_reviewed_tr"`
	ProductDraftTr    int `json:"product_draft_tr"`
	SeriesReviewedTr  int `json:"series_reviewed_tr"`
	PendingUsers      int `json:"pending_users"`
	Contacts          int `json:"contacts"`
	Cases             int `json:"cases"`
	News              int `json:"news"`
	Series            int `json:"series"`
}

func queryCount(db *sql.DB, q string) (int, error) {
	var c int
	if err := db.QueryRow(q).Scan(&c); err != nil {
		return 0, err
	}
	return c, nil
}

func ReadMySQLCounts(db *sql.DB) (CountSnapshot, error) {
	var s CountSnapshot
	var err error
	if s.ActiveProducts, err = queryCount(db, `SELECT COUNT(*) FROM products WHERE deleted_at IS NULL`); err != nil {
		return s, err
	}
	if s.Variants, err = queryCount(db, `SELECT COUNT(*) FROM product_variants`); err != nil {
		return s, err
	}
	if s.Dictionaries, err = queryCount(db, `
		SELECT
			(SELECT COUNT(*) FROM product_categories) +
			(SELECT COUNT(*) FROM product_styles) +
			(SELECT COUNT(*) FROM surface_finishes) +
			(SELECT COUNT(*) FROM materials) +
			(SELECT COUNT(*) FROM installation_methods)`); err != nil {
		return s, err
	}
	if s.ProductReviewedTr, err = queryCount(db, `SELECT COUNT(*) FROM product_translations WHERE LOWER(review_status) = 'reviewed'`); err != nil {
		return s, err
	}
	if s.ProductDraftTr, err = queryCount(db, `SELECT COUNT(*) FROM product_translations WHERE LOWER(review_status) = 'draft'`); err != nil {
		return s, err
	}
	if s.SeriesReviewedTr, err = queryCount(db, `SELECT COUNT(*) FROM series_translations WHERE LOWER(review_status) = 'reviewed'`); err != nil {
		return s, err
	}
	if s.PendingUsers, err = queryCount(db, `SELECT COUNT(*) FROM users WHERE enabled = 0`); err != nil {
		return s, err
	}
	if s.Contacts, err = queryCount(db, `SELECT COUNT(*) FROM contacts`); err != nil {
		return s, err
	}
	if s.Cases, err = queryCount(db, `SELECT COUNT(*) FROM case_projects WHERE deleted_at IS NULL`); err != nil {
		return s, err
	}
	if s.News, err = queryCount(db, `SELECT COUNT(*) FROM news_articles WHERE deleted_at IS NULL`); err != nil {
		return s, err
	}
	if s.Series, err = queryCount(db, `SELECT COUNT(*) FROM series`); err != nil {
		return s, err
	}
	return s, nil
}

func ReadSQLiteCounts(db *sql.DB) (CountSnapshot, error) {
	var s CountSnapshot
	var err error
	if s.ActiveProducts, err = queryCount(db, `SELECT COUNT(*) FROM products WHERE deleted_at = ''`); err != nil {
		return s, err
	}
	if s.Variants, err = queryCount(db, `SELECT COUNT(*) FROM product_variants`); err != nil {
		return s, err
	}
	if s.Dictionaries, err = queryCount(db, `SELECT COUNT(*) FROM dictionaries`); err != nil {
		return s, err
	}
	if s.ProductReviewedTr, err = queryCount(db, `SELECT COUNT(*) FROM products, json_each(i18n) WHERE json_extract(value, '$.review_status') = 'REVIEWED'`); err != nil {
		return s, err
	}
	if s.ProductDraftTr, err = queryCount(db, `SELECT COUNT(*) FROM products, json_each(i18n) WHERE json_extract(value, '$.review_status') = 'DRAFT'`); err != nil {
		return s, err
	}
	if s.SeriesReviewedTr, err = queryCount(db, `SELECT COUNT(*) FROM series, json_each(i18n) WHERE json_extract(value, '$.review_status') = 'REVIEWED'`); err != nil {
		return s, err
	}
	if s.PendingUsers, err = queryCount(db, `SELECT COUNT(*) FROM users WHERE enabled = 0`); err != nil {
		return s, err
	}
	if s.Contacts, err = queryCount(db, `SELECT COUNT(*) FROM contacts`); err != nil {
		return s, err
	}
	if s.Cases, err = queryCount(db, `SELECT COUNT(*) FROM cases WHERE deleted_at = ''`); err != nil {
		return s, err
	}
	if s.News, err = queryCount(db, `SELECT COUNT(*) FROM news WHERE deleted_at = ''`); err != nil {
		return s, err
	}
	if s.Series, err = queryCount(db, `SELECT COUNT(*) FROM series`); err != nil {
		return s, err
	}
	return s, nil
}

func DiffCounts(src, dst CountSnapshot) []string {
	var diffs []string
	check := func(label string, a, b int) {
		if a != b {
			diffs = append(diffs, fmt.Sprintf("%s mismatch: mysql=%d sqlite=%d", label, a, b))
		}
	}
	check("active_products", src.ActiveProducts, dst.ActiveProducts)
	check("product_variants", src.Variants, dst.Variants)
	check("dictionaries", src.Dictionaries, dst.Dictionaries)
	check("product_reviewed_tr", src.ProductReviewedTr, dst.ProductReviewedTr)
	check("product_draft_tr", src.ProductDraftTr, dst.ProductDraftTr)
	check("series_reviewed_tr", src.SeriesReviewedTr, dst.SeriesReviewedTr)
	check("pending_users", src.PendingUsers, dst.PendingUsers)
	check("contacts", src.Contacts, dst.Contacts)
	check("cases", src.Cases, dst.Cases)
	check("news", src.News, dst.News)
	check("series", src.Series, dst.Series)
	return diffs
}

func VerifyCounts(mysqlDB, pbDB *sql.DB) error {
	src, err := ReadMySQLCounts(mysqlDB)
	if err != nil {
		return fmt.Errorf("read mysql: %w", err)
	}
	dst, err := ReadSQLiteCounts(pbDB)
	if err != nil {
		return fmt.Errorf("read sqlite: %w", err)
	}
	fmt.Printf("SOURCE(mysql):  %+v\nTARGET(sqlite): %+v\n", src, dst)
	diffs := DiffCounts(src, dst)
	if len(diffs) > 0 {
		return fmt.Errorf("count mismatches: %s", strings.Join(diffs, "; "))
	}
	return nil
}
