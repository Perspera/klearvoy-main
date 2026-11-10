-- 生产库上线前只读核对（V22/V23 第 1 次发布用；V24 的前置也一并列出）
-- 第 4 节是删产品遗留列草稿的只读核对，不是「去跑 V25」。
-- 已入库的 V25__add_contact_version.sql 只给 contacts 加 version，不会删这些列。
-- 不要 source 同目录的 draft-drop-legacy-product-columns.sql，也不要把它改回 Vnn__ 再执行。
-- 用途：在**生产库**执行，确认「存量数据不会让迁移失败 / 不会让产品消失」。
-- 跑法：mysql -uroot -p --default-character-set=utf8mb4 <生产库名> < 本文件
-- ⚠️ 只读：全部 SELECT，不含任何写操作。

-- ═════════════════════════════════════════════════════════════════════════════
-- 0. 环境基线（必须与 dev 对齐）
-- ═════════════════════════════════════════════════════════════════════════════
SELECT VERSION() AS mysql_version;                          -- 必须 >= 8.0.16（否则 CHECK 静默失效）
SHOW VARIABLES LIKE 'lower_case_table_names';               -- 应为 1
SHOW VARIABLES LIKE 'sql_mode';                             -- 确认无 ONLY_FULL_GROUP_BY（或与 dev 一致）
SELECT @@character_set_server, @@collation_server;

-- 当前已应用到哪个版本（V22/V23 待跑时应 <= 21）
SELECT MAX(CAST(version AS UNSIGNED)) AS current_max_version
  FROM flyway_schema_history WHERE version REGEXP '^[0-9]+$';

-- ═════════════════════════════════════════════════════════════════════════════
-- 1. V22 的 CHECK 前置：存量值必须落在约束允许范围内，否则 ALTER 会失败
-- ═════════════════════════════════════════════════════════════════════════════
-- 1a. products.status 必须 ⊆ ('正常','测试中','停产')
SELECT status, COUNT(*) AS cnt FROM products GROUP BY status ORDER BY cnt DESC;
-- 判据：只应出现 正常 / 测试中 / 停产。出现别的值 ⇒ 先修数据，否则 V22 加 CHECK 失败。

-- 1b. 负尺寸（应为 0）
SELECT COUNT(*) AS bad_variant_dims FROM product_variants
 WHERE length_mm < 0 OR width_mm < 0 OR height_mm < 0 OR thickness_mm < 0;

-- 1c. 负文件大小（应为 0）
SELECT COUNT(*) AS bad_file_size FROM files WHERE file_size < 0;

-- 1d. system_settings.setting_type 必须 ⊆ ('STRING','NUMBER','BOOLEAN','JSON')
SELECT setting_type, COUNT(*) AS cnt FROM system_settings GROUP BY setting_type;

-- ═════════════════════════════════════════════════════════════════════════════
-- 2. V23 材质回填前置（最关键：非 0 = 有产品会在材质筛选里消失）
-- ═════════════════════════════════════════════════════════════════════════════
-- 2a. 旧列有材质码、但关联表一行都没有（应为 0）
SELECT COUNT(*) AS A_legacy_without_link FROM products p
 WHERE p.material IS NOT NULL AND p.material <> ''
   AND NOT EXISTS (SELECT 1 FROM product_materials pm WHERE pm.product_id = p.id);

-- 2b. 旧列材质码不在新表字典里（应为 0）
SELECT COUNT(*) AS B_legacy_not_in_dict FROM products p
 WHERE p.material IS NOT NULL AND p.material <> ''
   AND NOT EXISTS (SELECT 1 FROM product_materials pm
                    JOIN materials m ON m.id = pm.material_id
                   WHERE pm.product_id = p.id AND m.code = p.material);

-- 2c. 具体是哪些产品（若 A/B 非 0，人工处理）
SELECT p.id, p.company_code, p.material FROM products p
 WHERE p.material IS NOT NULL AND p.material <> ''
   AND NOT EXISTS (SELECT 1 FROM product_materials pm WHERE pm.product_id = p.id)
 LIMIT 50;

-- ═════════════════════════════════════════════════════════════════════════════
-- 3. V24 前置：系列孤儿（应为 0；注意排除 series_id IS NULL 的未分配产品）
-- ═════════════════════════════════════════════════════════════════════════════
SELECT COUNT(*) AS series_orphans FROM products p
 WHERE p.series_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM series s WHERE s.id = p.series_id);

-- ═════════════════════════════════════════════════════════════════════════════
-- 4. 删列草稿的图片核对（只读，应为 0；不是去执行删列。dev 无旧图片数据，务必在 prod 再看一眼）
-- ═════════════════════════════════════════════════════════════════════════════
-- 4a. 旧列有路径、图库无行（应为 0）
SELECT COUNT(*) AS C_legacy_img_without_row FROM products p
 WHERE (p.image_path IS NOT NULL OR p.image_paths IS NOT NULL)
   AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id);

-- 4b. JSON 路径不在图库（应为 0）
SELECT COUNT(*) AS D_json_path_missing FROM products p
 JOIN JSON_TABLE(p.image_paths, '$[*]' COLUMNS (path VARCHAR(500) PATH '$')) jt
 WHERE p.image_paths IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM product_images pi
                    WHERE pi.product_id = p.id AND pi.image_path = jt.path);

-- 4c. users.password 是否仍为原名（删列草稿才会改名；已入库的 V25 不改这列。现在应仍是 password）
SELECT COLUMN_NAME FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
   AND COLUMN_NAME IN ('password','password_hash');

-- ═════════════════════════════════════════════════════════════════════════════
-- 判据汇总：
--   第 0 节：mysql_version >= 8.0.16；current_max_version <= 21
--   第 1 节：status 只含 正常/测试中/停产；bad_variant_dims=0；bad_file_size=0；setting_type 合法
--   第 2 节：A=0、B=0（否则先回填，别上 V23）
--   第 3 节：series_orphans=0
--   第 4 节：C=0、D=0；users.password 仍是 password（删列未排期，不要据此去 DROP）
-- ═════════════════════════════════════════════════════════════════════════════
