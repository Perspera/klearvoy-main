package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

type MigrationSummary struct {
	Settings int `json:"settings"`
	Dicts    int `json:"dictionaries"`
	Series   int `json:"series"`
	Users    int `json:"users"`
	Products int `json:"products"`
	Variants int `json:"product_variants"`
	Cases    int `json:"cases"`
	News     int `json:"news"`
	Contacts int `json:"contacts"`
	Files    int `json:"media_files"`
	Emails   int `json:"email_outbox"`
}

func nowPB() string {
	return time.Now().UTC().Format("2006-01-02 15:04:05.000Z")
}

func nullStr(ns sql.NullString) string {
	if ns.Valid {
		return ns.String
	}
	return ""
}

func nullFloat(nf sql.NullFloat64) float64 {
	if nf.Valid {
		return nf.Float64
	}
	return 0
}

func marshalJSON(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

func RunMigration(mysqlDB, pbDB *sql.DB) (*MigrationSummary, error) {
	sum := &MigrationSummary{}
	tx, err := pbDB.Begin()
	if err != nil {
		return nil, err
	}
	defer func() {
		if err != nil {
			_ = tx.Rollback()
		}
	}()

	// 1. system_settings
	if rows, qErr := mysqlDB.Query(`SELECT setting_key, COALESCE(setting_value,''), setting_group, COALESCE(label,''), COALESCE(description,'') FROM system_settings`); qErr == nil {
		defer rows.Close()
		for rows.Next() {
			var k, v, g, l, d string
			if scanErr := rows.Scan(&k, &v, &g, &l, &d); scanErr != nil {
				continue
			}
			group := strings.ToUpper(g)
			if group != "SITE" && group != "SECURITY" && group != "TRANSLATION" && group != "MAIL" {
				group = "SITE"
			}
			id := deterministicID("setting", int64(sum.Settings+1))
			_, err = tx.Exec(`INSERT INTO system_settings (id,key,value,"group",label,description,created,updated) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated=excluded.updated`,
				id, k, v, group, l, d, nowPB(), nowPB())
			if err != nil {
				return nil, fmt.Errorf("insert setting %s: %w", k, err)
			}
			sum.Settings++
		}
	}

	// 2. dictionaries (5 legacy tables + translations)
	dictSpecs := []struct {
		typ       string
		mainTable string
		trTable   string
		fkCol     string
		hasExtra  bool
	}{
		{"category", "product_categories", "product_category_translations", "category_id", false},
		{"style", "product_styles", "product_styles_translations", "style_id", true},
		{"finish", "surface_finishes", "surface_finish_translations", "finish_id", false},
		{"material", "materials", "material_translations", "material_id", false},
		{"install_method", "installation_methods", "installation_method_translations", "installation_method_id", false},
	}

	dictIDMap := map[string]string{}   // "type:legacyID" -> pbID
	dictCodeMap := map[string]string{} // "type:code" -> pbID
	for _, spec := range dictSpecs {
		selectMain := fmt.Sprintf(`SELECT id, code, 0 FROM %s`, spec.mainTable)
		if spec.typ == "category" || spec.typ == "style" || spec.typ == "finish" {
			selectMain = fmt.Sprintf(`SELECT id, code, sort_order FROM %s`, spec.mainTable)
		}
		rows, qErr := mysqlDB.Query(selectMain)
		if qErr != nil {
			continue
		}
		type rawDict struct {
			id   int64
			code string
			sort int
		}
		var list []rawDict
		for rows.Next() {
			var d rawDict
			if err := rows.Scan(&d.id, &d.code, &d.sort); err == nil {
				list = append(list, d)
			}
		}
		rows.Close()

		for _, d := range list {
			i18nMap := map[string]map[string]any{}
			var trRows *sql.Rows
			if spec.hasExtra {
				trRows, qErr = mysqlDB.Query(fmt.Sprintf(`SELECT lang, name, COALESCE(description,''), COALESCE(style_keywords,''), COALESCE(target_customers,''), COALESCE(price_positioning,''), COALESCE(design_features,''), review_status FROM %s WHERE %s = ?`, spec.trTable, spec.fkCol), d.id)
			} else {
				trRows, qErr = mysqlDB.Query(fmt.Sprintf(`SELECT lang, name, review_status FROM %s WHERE %s = ?`, spec.trTable, spec.fkCol), d.id)
			}
			if qErr == nil && trRows != nil {
				for trRows.Next() {
					if spec.hasExtra {
						var lang, name, desc, kw, target, price, feat, st string
						if err := trRows.Scan(&lang, &name, &desc, &kw, &target, &price, &feat, &st); err == nil {
							i18nMap[strings.ToLower(lang)] = map[string]any{
								"name": name, "description": desc, "style_keywords": kw,
								"target_customers": target, "price_positioning": price,
								"design_features": feat, "review_status": mapReviewStatus(st),
							}
						}
					} else {
						var lang, name, st string
						if err := trRows.Scan(&lang, &name, &st); err == nil {
							i18nMap[strings.ToLower(lang)] = map[string]any{
								"name": name, "review_status": mapReviewStatus(st),
							}
						}
					}
				}
				trRows.Close()
			}
			pbID := deterministicID("dict:"+spec.typ, d.id)
			dictIDMap[fmt.Sprintf("%s:%d", spec.typ, d.id)] = pbID
			dictCodeMap[fmt.Sprintf("%s:%s", spec.typ, d.code)] = pbID
			_, err = tx.Exec(`INSERT INTO dictionaries (id,type,code,sort_order,i18n,created,updated) VALUES (?,?,?,?,?,?,?) ON CONFLICT(type,code) DO UPDATE SET i18n=excluded.i18n, sort_order=excluded.sort_order, updated=excluded.updated`,
				pbID, spec.typ, d.code, d.sort, marshalJSON(i18nMap), nowPB(), nowPB())
			if err != nil {
				return nil, fmt.Errorf("insert dict %s:%s: %w", spec.typ, d.code, err)
			}
			sum.Dicts++
		}
	}

	// 3. series
	seriesIDMap := map[int64]string{}
	if rows, qErr := mysqlDB.Query(`SELECT id, slug FROM series`); qErr == nil {
		type rawSeries struct {
			id   int64
			slug string
		}
		var list []rawSeries
		for rows.Next() {
			var s rawSeries
			if err := rows.Scan(&s.id, &s.slug); err == nil {
				list = append(list, s)
			}
		}
		rows.Close()
		for _, s := range list {
			i18nMap := map[string]map[string]any{}
			if trRows, qErr := mysqlDB.Query(`SELECT lang, name, COALESCE(description,''), review_status FROM series_translations WHERE series_id = ?`, s.id); qErr == nil {
				for trRows.Next() {
					var lang, name, desc, st string
					if err := trRows.Scan(&lang, &name, &desc, &st); err == nil {
						i18nMap[strings.ToLower(lang)] = map[string]any{
							"name": name, "description": desc, "review_status": mapReviewStatus(st),
						}
					}
				}
				trRows.Close()
			}
			pbID := deterministicID("series", s.id)
			seriesIDMap[s.id] = pbID
			_, err = tx.Exec(`INSERT INTO series (id,slug,sort_order,i18n,created,updated) VALUES (?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET i18n=excluded.i18n, updated=excluded.updated`,
				pbID, s.slug, 0, marshalJSON(i18nMap), nowPB(), nowPB())
			if err != nil {
				return nil, fmt.Errorf("insert series %s: %w", s.slug, err)
			}
			sum.Series++
		}
	}

	// 4. users (preserve Spring Security $2a$ bcrypt hash directly)
	userIDMap := map[int64]string{}
	if rows, qErr := mysqlDB.Query(`SELECT id, email, password, name, COALESCE(phone,''), COALESCE(company,''), COALESCE(role,'USER'), enabled, COALESCE(country,''), COALESCE(position,''), COALESCE(source_channel,'') FROM users`); qErr == nil {
		defer rows.Close()
		for rows.Next() {
			var id int64
			var email, pw, name, phone, company, role, country, pos, src string
			var enabled bool
			if err := rows.Scan(&id, &email, &pw, &name, &phone, &company, &role, &enabled, &country, &pos, &src); err != nil {
				continue
			}
			pbID := deterministicID("user", id)
			userIDMap[id] = pbID
			tokenKey := deterministicID("tk", id) + deterministicID("tk2", id)
			normRole := "USER"
			if strings.EqualFold(role, "ADMIN") {
				normRole = "ADMIN"
			}
			_, err = tx.Exec(`INSERT INTO users (id,email,password,tokenKey,emailVisibility,verified,name,phone,company,country,position,source_channel,role,enabled,created,updated) VALUES (?,?,?,?,0,1,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email, password=excluded.password, role=excluded.role, enabled=excluded.enabled, updated=excluded.updated`,
				pbID, strings.ToLower(strings.TrimSpace(email)), pw, tokenKey, name, phone, company, country, pos, src, normRole, enabled, nowPB(), nowPB())
			if err != nil {
				return nil, fmt.Errorf("insert user %s: %w", email, err)
			}
			sum.Users++
		}
	}

	// 5. products
	prodIDMap := map[int64]string{}
	if rows, qErr := mysqlDB.Query(`SELECT id, company_code, sht_model, installation_method, series_id, category_id, style_id, subtype, status, needs_review, remark, creator_id, image_path, image_paths, deleted_at FROM products`); qErr == nil {
		type rawProd struct {
			id            int64
			code          string
			sht           sql.NullString
			installMethod sql.NullString
			seriesID      sql.NullInt64
			catID         sql.NullInt64
			styleID       sql.NullInt64
			subtype       sql.NullString
			status        string
			needsReview   bool
			remark        sql.NullString
			creatorID     sql.NullInt64
			imagePath     sql.NullString
			imagePaths    sql.NullString
			deletedAt     sql.NullString
		}
		var list []rawProd
		for rows.Next() {
			var p rawProd
			if err := rows.Scan(&p.id, &p.code, &p.sht, &p.installMethod, &p.seriesID, &p.catID, &p.styleID, &p.subtype, &p.status, &p.needsReview, &p.remark, &p.creatorID, &p.imagePath, &p.imagePaths, &p.deletedAt); err == nil {
				list = append(list, p)
			}
		}
		rows.Close()

		for _, p := range list {
			i18nMap := map[string]map[string]any{}
			if trRows, qErr := mysqlDB.Query(`SELECT lang, name, COALESCE(description,''), review_status FROM product_translations WHERE product_id = ?`, p.id); qErr == nil {
				for trRows.Next() {
					var lang, name, desc, st string
					if err := trRows.Scan(&lang, &name, &desc, &st); err == nil {
						i18nMap[strings.ToLower(lang)] = map[string]any{
							"name": name, "description": desc, "review_status": mapReviewStatus(st),
						}
					}
				}
				trRows.Close()
			}
			var mats []string
			if mRows, qErr := mysqlDB.Query(`SELECT material_id FROM product_materials WHERE product_id = ? ORDER BY sort_order`, p.id); qErr == nil {
				for mRows.Next() {
					var mid int64
					if err := mRows.Scan(&mid); err == nil {
						if pbMid := dictIDMap[fmt.Sprintf("material:%d", mid)]; pbMid != "" {
							mats = append(mats, pbMid)
						}
					}
				}
				mRows.Close()
			}
			var fins []string
			if fRows, qErr := mysqlDB.Query(`SELECT finish_id FROM product_finishes WHERE product_id = ? ORDER BY sort_order`, p.id); qErr == nil {
				for fRows.Next() {
					var fid int64
					if err := fRows.Scan(&fid); err == nil {
						if pbFid := dictIDMap[fmt.Sprintf("finish:%d", fid)]; pbFid != "" {
							fins = append(fins, pbFid)
						}
					}
				}
				fRows.Close()
			}
			var paths, alts []string
			var coverPath string
			if iRows, qErr := mysqlDB.Query(`SELECT image_path, COALESCE(alt_text,''), is_cover FROM product_images WHERE product_id = ? ORDER BY sort_order, id`, p.id); qErr == nil {
				for iRows.Next() {
					var ip, alt string
					var isCov bool
					if err := iRows.Scan(&ip, &alt, &isCov); err == nil {
						paths = append(paths, ip)
						alts = append(alts, alt)
						if isCov && coverPath == "" {
							coverPath = ip
						}
					}
				}
				iRows.Close()
			}
			if len(paths) == 0 {
				if p.imagePath.Valid && strings.TrimSpace(p.imagePath.String) != "" {
					paths = append(paths, strings.TrimSpace(p.imagePath.String))
					coverPath = strings.TrimSpace(p.imagePath.String)
				}
				if p.imagePaths.Valid && strings.TrimSpace(p.imagePaths.String) != "" {
					var arr []string
					if json.Unmarshal([]byte(p.imagePaths.String), &arr) == nil {
						paths = append(paths, arr...)
					}
				}
			}
			pbID := deterministicID("product", p.id)
			prodIDMap[p.id] = pbID
			sRef := ""
			if p.seriesID.Valid {
				sRef = seriesIDMap[p.seriesID.Int64]
			}
			cRef := ""
			if p.catID.Valid {
				cRef = dictIDMap[fmt.Sprintf("category:%d", p.catID.Int64)]
			}
			stRef := ""
			if p.styleID.Valid {
				stRef = dictIDMap[fmt.Sprintf("style:%d", p.styleID.Int64)]
			}
			imRef := ""
			if p.installMethod.Valid && strings.TrimSpace(p.installMethod.String) != "" {
				imRef = dictCodeMap["install_method:"+strings.TrimSpace(p.installMethod.String)]
			}
			creatorRef := ""
			if p.creatorID.Valid {
				creatorRef = userIDMap[p.creatorID.Int64]
			}
			legacyImgs := normalizeLegacyImages(paths, coverPath, alts)
			_, err = tx.Exec(`INSERT INTO products (id,company_code,sht_model,series,category,style,install_method,materials,finishes,subtype,status,needs_review,remark,legacy_images,creator,deleted_at,i18n,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET install_method=excluded.install_method, creator=excluded.creator, materials=excluded.materials, finishes=excluded.finishes, i18n=excluded.i18n, legacy_images=excluded.legacy_images, deleted_at=excluded.deleted_at, updated=excluded.updated`,
				pbID, p.code, nullStr(p.sht), sRef, cRef, stRef, imRef, marshalJSON(mats), marshalJSON(fins), nullStr(p.subtype),
				mapProductStatus(p.status), p.needsReview, nullStr(p.remark), marshalJSON(legacyImgs), creatorRef, nullStr(p.deletedAt), marshalJSON(i18nMap), nowPB(), nowPB())
			if err != nil {
				return nil, fmt.Errorf("insert product %s: %w", p.code, err)
			}
			sum.Products++
		}
	}

	// 6. product_variants
	if rows, qErr := mysqlDB.Query(`SELECT id, product_id, COALESCE(variant_code,''), COALESCE(size_text,''), length_mm, width_mm, height_mm, thickness_mm, COALESCE(install_method_code,''), is_default, needs_review, sort_order FROM product_variants`); qErr == nil {
		defer rows.Close()
		for rows.Next() {
			var id, pid int64
			var vc, st, imc string
			var l, w, h, th sql.NullFloat64
			var isDef, needsRev bool
			var sortOrder int
			if err := rows.Scan(&id, &pid, &vc, &st, &l, &w, &h, &th, &imc, &isDef, &needsRev, &sortOrder); err != nil {
				continue
			}
			pbPid := prodIDMap[pid]
			if pbPid == "" {
				continue
			}
			pbID := deterministicID("variant", id)
			_, err = tx.Exec(`INSERT INTO product_variants (id,product,variant_code,size_text,length_mm,width_mm,height_mm,thickness_mm,install_method_code,is_default,needs_review,sort_order,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
				pbID, pbPid, vc, st, nullFloat(l), nullFloat(w), nullFloat(h), nullFloat(th), imc, isDef, needsRev, sortOrder, nowPB(), nowPB())
			if err != nil {
				return nil, fmt.Errorf("insert variant %d: %w", id, err)
			}
			sum.Variants++
		}
	}

	// 7. cases
	if rows, qErr := mysqlDB.Query(`SELECT id, sector, COALESCE(image,''), status, sort_order, deleted_at FROM case_projects`); qErr == nil {
		type rawCase struct {
			id        int64
			sector    string
			image     string
			status    string
			sort      int
			deletedAt sql.NullString
		}
		var list []rawCase
		for rows.Next() {
			var c rawCase
			if err := rows.Scan(&c.id, &c.sector, &c.image, &c.status, &c.sort, &c.deletedAt); err == nil {
				list = append(list, c)
			}
		}
		rows.Close()
		for _, c := range list {
			i18nMap := map[string]map[string]any{}
			if trRows, qErr := mysqlDB.Query(`SELECT lang, title, COALESCE(description,''), review_status FROM case_translations WHERE case_id = ?`, c.id); qErr == nil {
				for trRows.Next() {
					var lang, title, desc, st string
					if err := trRows.Scan(&lang, &title, &desc, &st); err == nil {
						i18nMap[strings.ToLower(lang)] = map[string]any{
							"title": title, "description": desc, "review_status": mapReviewStatus(st),
						}
					}
				}
				trRows.Close()
			}
			pbID := deterministicID("case", c.id)
			_, err = tx.Exec(`INSERT INTO cases (id,sector,legacy_image,status,sort_order,deleted_at,i18n,created,updated) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET i18n=excluded.i18n, updated=excluded.updated`,
				pbID, c.sector, c.image, strings.ToUpper(c.status), c.sort, nullStr(c.deletedAt), marshalJSON(i18nMap), nowPB(), nowPB())
			if err != nil {
				return nil, fmt.Errorf("insert case %d: %w", c.id, err)
			}
			sum.Cases++
		}
	}

	// 8. news
	if rows, qErr := mysqlDB.Query(`SELECT id, category, COALESCE(image,''), status, featured, sort_order, published_at, deleted_at FROM news_articles`); qErr == nil {
		type rawNews struct {
			id          int64
			category    string
			image       string
			status      string
			featured    bool
			sort        int
			publishedAt sql.NullString
			deletedAt   sql.NullString
		}
		var list []rawNews
		for rows.Next() {
			var n rawNews
			if err := rows.Scan(&n.id, &n.category, &n.image, &n.status, &n.featured, &n.sort, &n.publishedAt, &n.deletedAt); err == nil {
				list = append(list, n)
			}
		}
		rows.Close()
		for _, n := range list {
			i18nMap := map[string]map[string]any{}
			if trRows, qErr := mysqlDB.Query(`SELECT lang, title, COALESCE(summary,''), COALESCE(content,''), review_status FROM news_translations WHERE news_id = ?`, n.id); qErr == nil {
				for trRows.Next() {
					var lang, title, summary, content, st string
					if err := trRows.Scan(&lang, &title, &summary, &content, &st); err == nil {
						i18nMap[strings.ToLower(lang)] = map[string]any{
							"title": title, "summary": summary, "content": content, "review_status": mapReviewStatus(st),
						}
					}
				}
				trRows.Close()
			}
			pbID := deterministicID("news", n.id)
			_, err = tx.Exec(`INSERT INTO news (id,category,legacy_image,status,featured,sort_order,published_at,deleted_at,i18n,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET i18n=excluded.i18n, updated=excluded.updated`,
				pbID, n.category, n.image, strings.ToUpper(n.status), n.featured, n.sort, nullStr(n.publishedAt), nullStr(n.deletedAt), marshalJSON(i18nMap), nowPB(), nowPB())
			if err != nil {
				return nil, fmt.Errorf("insert news %d: %w", n.id, err)
			}
			sum.News++
		}
	}

	// 9. contacts
	if rows, qErr := mysqlDB.Query(`SELECT id, name, email, COALESCE(phone,''), COALESCE(company,''), COALESCE(subject,''), message, COALESCE(status,'NEW'), COALESCE(admin_reply,''), COALESCE(CAST(replied_by AS CHAR),''), replied_at FROM contacts`); qErr == nil {
		defer rows.Close()
		for rows.Next() {
			var id int64
			var name, email, phone, company, subject, message, status, reply, repliedBy string
			var repliedAt sql.NullString
			if err := rows.Scan(&id, &name, &email, &phone, &company, &subject, &message, &status, &reply, &repliedBy, &repliedAt); err != nil {
				continue
			}
			st := strings.ToUpper(status)
			if st != "NEW" && st != "PROCESSING" && st != "REPLIED" && st != "CLOSED" {
				st = "NEW"
			}
			pbID := deterministicID("contact", id)
			_, err = tx.Exec(`INSERT INTO contacts (id,name,email,phone,company,subject,message,status,admin_reply,replied_by,replied_at,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
				pbID, name, email, phone, company, subject, message, st, reply, repliedBy, nullStr(repliedAt), nowPB(), nowPB())
			if err != nil {
				return nil, fmt.Errorf("insert contact %d: %w", id, err)
			}
			sum.Contacts++
		}
	}

	// 10. media_files
	if rows, qErr := mysqlDB.Query(`SELECT id, original_name, file_type, COALESCE(suffix,''), file_size, file_url, file_path, business_type, COALESCE(business_id,''), COALESCE(sensitive,0), COALESCE(CAST(uploader_id AS CHAR),''), COALESCE(uploader_name,'') FROM files`); qErr == nil {
		defer rows.Close()
		for rows.Next() {
			var id, fsize int64
			var oname, ftype, suffix, furl, fpath, btype, bid, uid, uname string
			var sensitive bool
			if err := rows.Scan(&id, &oname, &ftype, &suffix, &fsize, &furl, &fpath, &btype, &bid, &sensitive, &uid, &uname); err != nil {
				continue
			}
			pbID := deterministicID("file", id)
			_, err = tx.Exec(`INSERT INTO media_files (id,original_name,file_type,suffix,file_size,legacy_url,legacy_path,business_type,business_id,sensitive,uploader_id,uploader_name,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,
				pbID, oname, ftype, suffix, fsize, furl, fpath, btype, bid, sensitive, uid, uname, nowPB(), nowPB())
			if err != nil {
				return nil, fmt.Errorf("insert file %d: %w", id, err)
			}
			sum.Files++
		}
	}

	// 11. email_outbox
	if rows, qErr := mysqlDB.Query(`SELECT id, dedupe_key, kind, recipient, subject, body, status, attempts, COALESCE(last_error,''), COALESCE(next_attempt_at,''), sent_at FROM email_outbox`); qErr == nil {
		defer rows.Close()
		for rows.Next() {
			var id int64
			var dk, kind, rcpt, subj, body, st, lastErr, nextAt string
			var attempts int
			var sentAt sql.NullString
			if err := rows.Scan(&id, &dk, &kind, &rcpt, &subj, &body, &st, &attempts, &lastErr, &nextAt, &sentAt); err != nil {
				continue
			}
			pbID := deterministicID("email", id)
			_, err = tx.Exec(`INSERT INTO email_outbox (id,dedupe_key,kind,recipient,subject,body,status,attempts,last_error,next_attempt_at,sent_at,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(dedupe_key) DO NOTHING`,
				pbID, dk, mapEmailKind(kind), rcpt, subj, body, strings.ToUpper(st), attempts, lastErr, nextAt, nullStr(sentAt), nowPB(), nowPB())
			if err != nil {
				return nil, fmt.Errorf("insert email %d: %w", id, err)
			}
			sum.Emails++
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return sum, nil
}
