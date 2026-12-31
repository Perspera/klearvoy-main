package main

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"

	_ "github.com/go-sql-driver/mysql"
	_ "modernc.org/sqlite"
)

func main() {
	mysqlDSN := flag.String("mysql-dsn", os.Getenv("MYSQL_DSN"), "MySQL 8 DSN (read-only user recommended)")
	pbDir := flag.String("pb-dir", "../server/pb_data", "Target PocketBase pb_data directory")
	dryRun := flag.Bool("dry-run", false, "Inspect source counts without modifying SQLite")
	verify := flag.Bool("verify", false, "Run count verification after migration")
	onlyVerify := flag.Bool("only-verify", false, "Only compare counts between MySQL and PocketBase SQLite")
	flag.Parse()

	if *mysqlDSN == "" {
		log.Fatal("--mysql-dsn (or MYSQL_DSN env var) is required")
	}

	mysqlDB, err := sql.Open("mysql", *mysqlDSN)
	if err != nil {
		log.Fatalf("open mysql: %v", err)
	}
	defer mysqlDB.Close()

	if err := mysqlDB.Ping(); err != nil {
		log.Fatalf("ping mysql: %v", err)
	}

	pbSQLitePath := filepath.Join(*pbDir, "data.db")
	if *onlyVerify {
		pbDB, err := sql.Open("sqlite", pbSQLitePath)
		if err != nil {
			log.Fatalf("open sqlite: %v", err)
		}
		defer pbDB.Close()
		if err := VerifyCounts(mysqlDB, pbDB); err != nil {
			log.Fatalf("verification failed: %v", err)
		}
		fmt.Println("Verification PASSED: all counts match with 0 discrepancy.")
		return
	}

	if *dryRun {
		counts, err := ReadMySQLCounts(mysqlDB)
		if err != nil {
			log.Fatalf("read mysql counts: %v", err)
		}
		b, _ := json.MarshalIndent(counts, "", "  ")
		fmt.Printf("DRY RUN — Source MySQL counts:\n%s\n", string(b))
		return
	}

	pbDB, err := sql.Open("sqlite", pbSQLitePath)
	if err != nil {
		log.Fatalf("open sqlite %s: %v", pbSQLitePath, err)
	}
	defer pbDB.Close()

	summary, err := RunMigration(mysqlDB, pbDB)
	if err != nil {
		log.Fatalf("migration failed: %v", err)
	}
	b, _ := json.MarshalIndent(summary, "", "  ")
	fmt.Printf("Migration complete:\n%s\n", string(b))

	if *verify {
		if err := VerifyCounts(mysqlDB, pbDB); err != nil {
			log.Fatalf("post-migration verification failed: %v", err)
		}
		fmt.Println("Post-migration verification PASSED: 0 discrepancy.")
	}
}

// Helper utilities (also unit tested)
func mapProductStatus(cn string) string {
	switch strings.TrimSpace(cn) {
	case "正常", "ACTIVE":
		return "ACTIVE"
	case "停产", "INACTIVE":
		return "INACTIVE"
	default:
		return "DRAFT"
	}
}

func mapReviewStatus(raw string) string {
	if strings.EqualFold(strings.TrimSpace(raw), "reviewed") {
		return "REVIEWED"
	}
	return "DRAFT"
}

func mapEmailKind(raw string) string {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case "PENDING_REVIEW", "ADMIN_NEW_USER":
		return "ADMIN_NEW_USER"
	case "ACCOUNT_ENABLED", "USER_APPROVED":
		return "USER_APPROVED"
	case "ACCOUNT_DISABLED", "USER_DISABLED":
		return "USER_DISABLED"
	default:
		return "ADMIN_NEW_USER"
	}
}

func deterministicID(prefix string, legacyID int64) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s:%d", prefix, legacyID)))
	return hex.EncodeToString(sum[:])[:15]
}

func normalizeLegacyImages(paths []string, coverPath string, alts []string) []map[string]any {
	out := make([]map[string]any, 0, len(paths))
	seen := map[string]bool{}
	for idx, p := range paths {
		u := strings.TrimSpace(p)
		if u == "" || seen[u] {
			continue
		}
		seen[u] = true
		alt := ""
		if idx < len(alts) {
			alt = alts[idx]
		}
		out = append(out, map[string]any{
			"url":        u,
			"alt":        alt,
			"is_cover":   (coverPath != "" && u == coverPath) || (coverPath == "" && idx == 0),
			"sort_order": len(out),
		})
	}
	return out
}
