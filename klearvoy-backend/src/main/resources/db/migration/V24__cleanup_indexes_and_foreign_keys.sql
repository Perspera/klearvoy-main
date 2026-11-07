-- V24__cleanup_indexes_and_foreign_keys.sql
-- 目的：① 删冗余/无效索引；② 让 products 活跃行编码唯一（软删除后允许重建同编码）；
--   ③ 修正两处自相矛盾的外键删除策略。
-- 影响：**不删任何数据、不删任何列**，但动态 SQL 里仍有 `DROP INDEX` / `DROP FOREIGN KEY`，
--   会被 deploy/release.sh 的破坏性判据（`(^|[^[:alnum:]_])DROP[[:space:]]+`）拦下。
--   ⚠️ 带 `--allow-destructive` 上线是**安全**的：判据不区分「删索引」与「删列」，
--   本脚本只动索引/外键定义 + 加一个生成列，行数据与业务列全部保留。
-- 回滚：见文末（索引可重建、外键可改回、生成列可删，均无数据丢失）。
--
-- 前置：V22 已执行（生成列依赖 `products.deleted_at`）。
--   V23（类型/collation/creator_id）与本脚本无依赖。
--
-- ─────────────────────────────────────────────────────────────────────────────
-- 为什么改这一支、而不另开 V27
-- ─────────────────────────────────────────────────────────────────────────────
-- 2026-11-07 现网 `klearvoy_db`（MySQL 8.4.11）跑到本脚本第一句即失败：
--   Error 1091  Can't DROP 'idx_products_company_code'; check that column/key exists
--   execution_time=71ms，success=0。MySQL DDL 逐条隐式提交，但这条是脚本的第一句，
--   失败时**没有任何**索引/列/外键被改掉。V22、V23 已 success=1，不会回滚。
--
-- 根因：`idx_products_company_code` 只出现在 `V1__baseline.sql`。现网 V1 是
--   baseline（只记账、不执行 SQL），这张表来自更早的 Hibernate `ddl-auto` /
--   手写 schema。`Product.companyCode` 只有 `@Column(unique = true)`，**不会**再建一条
--   同列普通索引。空库全量跑 V1 时索引在，所以本机/CI 能过；现网这条索引本来就不存在。
--   `idx_users_email` 同样只写在 V1，实体也没有，现网同样可能没有。
--   V7/V13/V14 真正在现网执行过，翻译表与 `product_variants` 上的索引多半还在；
--   仍按「目标可能缺失」处理，避免下一句再 1091。
--
-- 没有任何环境 success=1 跑过本脚本（失败行不能算已应用）。直接改 V24 不会造成
--   已成功环境的 checksum 失配。**不要**把失败行改成 success=1：DDL 没执行。
--   发版前删掉 `version='24' AND success=0` 那一行，再部署含本文件的新 jar。
--
-- 幂等写法：MySQL 8.4 Reference Manual 15.1.9 的 `ALTER TABLE` **没有**
--   `DROP INDEX IF EXISTS` / `DROP FOREIGN KEY IF EXISTS`（那是 MariaDB 语法；
--   8.0.46 上 `DROP INDEX IF EXISTS` 同样是 1064）。这里先查 information_schema，
--   对象在才 `PREPARE`/`EXECUTE` 对应的 ALTER（8.4 允许把 `ALTER TABLE` 当作预处理语句）。
--   从 information_schema 读到的名字只接受 `^[A-Za-z0-9_]+$`，否则调用失败过程，
--   不把意外字符拼进 DDL。
--
-- 顺序：先加 `active_company_code` 唯一键，再删 `company_code` 上的旧单列唯一索引。
--   加列失败时旧唯一键还在，不会出现「旧约束已删、新约束没建上」的窗口。
--   旧唯一索引按**列**找，不写死名字：V1 里叫 `company_code`，Hibernate 可能叫 `UK_…`。
--   漏删的话，软删除后仍然无法重建同编码，生成列等于没生效。
--   外键按「列 + 被引用表」找，不写死 `products_ibfk_1` / `FKqnq71xsohugpqwf3c9gxmsuy`
--   （baseline 与 V14 自愈建表的名字可能不同）。同列上先删光，再建成目标删除策略。

SET NAMES utf8mb4;

DROP PROCEDURE IF EXISTS `v24_fail_end_state`;
DROP PROCEDURE IF EXISTS `v24_fail_bad_identifier`;
CREATE PROCEDURE `v24_fail_end_state`()
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'V24 未达到目标结构：active_company_code 唯一键或外键删除策略未就位';
CREATE PROCEDURE `v24_fail_bad_identifier`()
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'V24 拒绝拼接非法的索引或外键名';

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) 删冗余索引（不存在则跳过）
-- ─────────────────────────────────────────────────────────────────────────────

-- 与唯一键完全同列的普通索引（唯一索引本身即可服务等值查询与排序）
SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `products` DROP INDEX `idx_products_company_code`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND INDEX_NAME = 'idx_products_company_code');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `users` DROP INDEX `idx_users_email`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'idx_users_email');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

-- 与 uk_product_variants_product_size(product_id, size_text) 的最左前缀重复。
-- ⚠️ 若将来删掉该唯一键，本索引需重建（届时另写迁移）。
SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `product_variants` DROP INDEX `idx_product_variants_product`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_variants' AND INDEX_NAME = 'idx_product_variants_product');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

-- 9 张翻译表的单列 review_status 索引：值域只有 draft/reviewed 两个，
-- 且全仓没有任何按 review_status 过滤的查询方法。属于纯写入成本。
-- 若将来要「待校对列表」，应建 (review_status, updated_at) 复合索引。
SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `product_translations` DROP INDEX `idx_product_translations_review`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_translations' AND INDEX_NAME = 'idx_product_translations_review');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `series_translations` DROP INDEX `idx_series_translations_review`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'series_translations' AND INDEX_NAME = 'idx_series_translations_review');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `news_translations` DROP INDEX `idx_news_translations_review`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'news_translations' AND INDEX_NAME = 'idx_news_translations_review');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `case_translations` DROP INDEX `idx_case_translations_review`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'case_translations' AND INDEX_NAME = 'idx_case_translations_review');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `product_category_translations` DROP INDEX `idx_product_category_translations_review`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_category_translations' AND INDEX_NAME = 'idx_product_category_translations_review');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `product_styles_translations` DROP INDEX `idx_product_styles_translations_review`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_styles_translations' AND INDEX_NAME = 'idx_product_styles_translations_review');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `surface_finish_translations` DROP INDEX `idx_surface_finish_translations_review`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'surface_finish_translations' AND INDEX_NAME = 'idx_surface_finish_translations_review');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `material_translations` DROP INDEX `idx_material_translations_review`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'material_translations' AND INDEX_NAME = 'idx_material_translations_review');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'DO 0', 'ALTER TABLE `installation_method_translations` DROP INDEX `idx_installation_method_translations_review`') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'installation_method_translations' AND INDEX_NAME = 'idx_installation_method_translations_review');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) products 活跃行编码唯一（软删除后允许重建同编码）
-- ─────────────────────────────────────────────────────────────────────────────
-- 背景：软删除后，被删产品仍占着 company_code 唯一键 ⇒ 无法重建同编码产品。
--
-- ⚠️ 不能简单改成 UNIQUE(company_code, deleted_at)：MySQL 复合唯一索引只要
--   任一列为 NULL 就视为「不重复」，而未删除行 deleted_at 恰为 NULL ⇒
--   两条 (同编码, NULL) 都能插入，活跃编码唯一性反而失效（已实测）。
--
-- 正确做法：生成列 active_company_code —— 活跃行取真实编码、已删行取 NULL，
--   再对该生成列建唯一索引。这样：
--   · 未删除行：active_company_code = company_code ⇒ 真正唯一；
--   · 已删除行：active_company_code = NULL ⇒ 允许多条同编码历史共存。
--   （与 V22 `product_images.cover_key` 同一套「生成列 + 唯一索引」手法）
--
-- ⚠️ 配套代码仍应保留 `AND p.deletedAt IS NULL`（ProductRepository#findByCompanyCode），
--   避免查询命中历史已删行。
--
-- 列已在（半途失败后重跑）则跳过 ADD；唯一键缺失则补上。两条 ALTER 都是
--   语句级原子的：加列加索引若因活跃编码重复失败，列不会留下。
SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `products` ADD COLUMN `active_company_code` VARCHAR(50) GENERATED ALWAYS AS (IF(`deleted_at` IS NULL, `company_code`, NULL)) VIRTUAL, ADD UNIQUE KEY `uk_products_active_company_code` (`active_company_code`)', 'DO 0') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'active_company_code');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_sql := (SELECT IF(COUNT(*) = 0, 'ALTER TABLE `products` ADD UNIQUE KEY `uk_products_active_company_code` (`active_company_code`)', 'DO 0') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND INDEX_NAME = 'uk_products_active_company_code');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

-- 删 company_code 上的单列唯一索引（名字不限）。最多两条，多出来的会让文末断言失败。
-- 非唯一的 idx_products_company_code 已在第 1 步处理，这里 NON_UNIQUE = 0。
SET @kv_idx := (
  SELECT s.INDEX_NAME
  FROM information_schema.STATISTICS s
  WHERE s.TABLE_SCHEMA = DATABASE()
    AND s.TABLE_NAME = 'products'
    AND s.NON_UNIQUE = 0
    AND s.INDEX_NAME <> 'PRIMARY'
    AND s.COLUMN_NAME = 'company_code'
    AND s.SEQ_IN_INDEX = 1
    AND NOT EXISTS (
      SELECT 1 FROM information_schema.STATISTICS s2
      WHERE s2.TABLE_SCHEMA = s.TABLE_SCHEMA
        AND s2.TABLE_NAME = s.TABLE_NAME
        AND s2.INDEX_NAME = s.INDEX_NAME
        AND s2.SEQ_IN_INDEX > 1
    )
  LIMIT 1
);
SET @kv_sql := IF(@kv_idx IS NULL, 'DO 0', IF(@kv_idx REGEXP '^[A-Za-z0-9_]+$', CONCAT('ALTER TABLE `products` DROP INDEX `', @kv_idx, '`'), 'CALL `v24_fail_bad_identifier`'));
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_idx := (
  SELECT s.INDEX_NAME
  FROM information_schema.STATISTICS s
  WHERE s.TABLE_SCHEMA = DATABASE()
    AND s.TABLE_NAME = 'products'
    AND s.NON_UNIQUE = 0
    AND s.INDEX_NAME <> 'PRIMARY'
    AND s.COLUMN_NAME = 'company_code'
    AND s.SEQ_IN_INDEX = 1
    AND NOT EXISTS (
      SELECT 1 FROM information_schema.STATISTICS s2
      WHERE s2.TABLE_SCHEMA = s.TABLE_SCHEMA
        AND s2.TABLE_NAME = s.TABLE_NAME
        AND s2.INDEX_NAME = s.INDEX_NAME
        AND s2.SEQ_IN_INDEX > 1
    )
  LIMIT 1
);
SET @kv_sql := IF(@kv_idx IS NULL, 'DO 0', IF(@kv_idx REGEXP '^[A-Za-z0-9_]+$', CONCAT('ALTER TABLE `products` DROP INDEX `', @kv_idx, '`'), 'CALL `v24_fail_bad_identifier`'));
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) 修正外键删除策略
-- ─────────────────────────────────────────────────────────────────────────────
-- 现状自相矛盾：
--   · products.series_id 可空 + ON DELETE CASCADE  → 删系列会级联删产品
--   · product_images.product_id 是默认 RESTRICT    → 删产品时若有图则报错
--   ⇒ 删一个系列：有图的产品让整条语句失败，没图的产品被静默物理删除。
--
-- 已确认的业务口径：**系列是主数据，有产品时禁止删除**（改 RESTRICT，把「删不掉」
--   变成显式业务错误，而不是靠外键报 500）。产品→图片是**从属**关系，应 CASCADE。
--
-- ⚠️ 改 products 外键前，库里不能有孤儿（ADD CONSTRAINT 会直接失败，本脚本不改数据）：
--   SELECT COUNT(*) FROM products p
--    WHERE p.series_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM series s WHERE s.id = p.series_id);
--   必须排除 series_id IS NULL —— 未分配系列的产品不算孤儿。
--
-- 每个关系最多清 3 条同列外键，再建成目标约束。不碰 products 上 category/style
-- 外键，也不碰 product_images.variant_id。

-- products.series_id → series.id
SET @kv_fk := (SELECT kcu.CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE kcu WHERE kcu.TABLE_SCHEMA = DATABASE() AND kcu.TABLE_NAME = 'products' AND kcu.COLUMN_NAME = 'series_id' AND kcu.REFERENCED_TABLE_NAME = 'series' AND kcu.REFERENCED_COLUMN_NAME = 'id' LIMIT 1);
SET @kv_sql := IF(@kv_fk IS NULL, 'DO 0', IF(@kv_fk REGEXP '^[A-Za-z0-9_]+$', CONCAT('ALTER TABLE `products` DROP FOREIGN KEY `', @kv_fk, '`'), 'CALL `v24_fail_bad_identifier`'));
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_fk := (SELECT kcu.CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE kcu WHERE kcu.TABLE_SCHEMA = DATABASE() AND kcu.TABLE_NAME = 'products' AND kcu.COLUMN_NAME = 'series_id' AND kcu.REFERENCED_TABLE_NAME = 'series' AND kcu.REFERENCED_COLUMN_NAME = 'id' LIMIT 1);
SET @kv_sql := IF(@kv_fk IS NULL, 'DO 0', IF(@kv_fk REGEXP '^[A-Za-z0-9_]+$', CONCAT('ALTER TABLE `products` DROP FOREIGN KEY `', @kv_fk, '`'), 'CALL `v24_fail_bad_identifier`'));
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_fk := (SELECT kcu.CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE kcu WHERE kcu.TABLE_SCHEMA = DATABASE() AND kcu.TABLE_NAME = 'products' AND kcu.COLUMN_NAME = 'series_id' AND kcu.REFERENCED_TABLE_NAME = 'series' AND kcu.REFERENCED_COLUMN_NAME = 'id' LIMIT 1);
SET @kv_sql := IF(@kv_fk IS NULL, 'DO 0', IF(@kv_fk REGEXP '^[A-Za-z0-9_]+$', CONCAT('ALTER TABLE `products` DROP FOREIGN KEY `', @kv_fk, '`'), 'CALL `v24_fail_bad_identifier`'));
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

ALTER TABLE `products`
  ADD CONSTRAINT `fk_products_series` FOREIGN KEY (`series_id`)
    REFERENCES `series` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- product_images.product_id → products.id
SET @kv_fk := (SELECT kcu.CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE kcu WHERE kcu.TABLE_SCHEMA = DATABASE() AND kcu.TABLE_NAME = 'product_images' AND kcu.COLUMN_NAME = 'product_id' AND kcu.REFERENCED_TABLE_NAME = 'products' AND kcu.REFERENCED_COLUMN_NAME = 'id' LIMIT 1);
SET @kv_sql := IF(@kv_fk IS NULL, 'DO 0', IF(@kv_fk REGEXP '^[A-Za-z0-9_]+$', CONCAT('ALTER TABLE `product_images` DROP FOREIGN KEY `', @kv_fk, '`'), 'CALL `v24_fail_bad_identifier`'));
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_fk := (SELECT kcu.CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE kcu WHERE kcu.TABLE_SCHEMA = DATABASE() AND kcu.TABLE_NAME = 'product_images' AND kcu.COLUMN_NAME = 'product_id' AND kcu.REFERENCED_TABLE_NAME = 'products' AND kcu.REFERENCED_COLUMN_NAME = 'id' LIMIT 1);
SET @kv_sql := IF(@kv_fk IS NULL, 'DO 0', IF(@kv_fk REGEXP '^[A-Za-z0-9_]+$', CONCAT('ALTER TABLE `product_images` DROP FOREIGN KEY `', @kv_fk, '`'), 'CALL `v24_fail_bad_identifier`'));
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

SET @kv_fk := (SELECT kcu.CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE kcu WHERE kcu.TABLE_SCHEMA = DATABASE() AND kcu.TABLE_NAME = 'product_images' AND kcu.COLUMN_NAME = 'product_id' AND kcu.REFERENCED_TABLE_NAME = 'products' AND kcu.REFERENCED_COLUMN_NAME = 'id' LIMIT 1);
SET @kv_sql := IF(@kv_fk IS NULL, 'DO 0', IF(@kv_fk REGEXP '^[A-Za-z0-9_]+$', CONCAT('ALTER TABLE `product_images` DROP FOREIGN KEY `', @kv_fk, '`'), 'CALL `v24_fail_bad_identifier`'));
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

ALTER TABLE `product_images`
  ADD CONSTRAINT `fk_product_images_product` FOREIGN KEY (`product_id`)
    REFERENCES `products` (`id`) ON DELETE CASCADE;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) 收尾断言：缺任何一项就失败，不能记 success=1
-- ─────────────────────────────────────────────────────────────────────────────
-- 重跑会先删掉刚刚建成的目标外键再按同样的规则加回去，所以断言看的是最终规则，
-- 不是「中途没动过」。
SET @kv_ok := (
  SELECT
    (SELECT EXTRA FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'active_company_code')
      LIKE '%GENERATED%'
    AND (SELECT COUNT(*) FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products'
        AND INDEX_NAME = 'uk_products_active_company_code' AND NON_UNIQUE = 0) >= 1
    AND (SELECT COUNT(*) FROM information_schema.STATISTICS s
      WHERE s.TABLE_SCHEMA = DATABASE() AND s.TABLE_NAME = 'products' AND s.NON_UNIQUE = 0
        AND s.INDEX_NAME <> 'PRIMARY' AND s.COLUMN_NAME = 'company_code' AND s.SEQ_IN_INDEX = 1
        AND NOT EXISTS (
          SELECT 1 FROM information_schema.STATISTICS s2
          WHERE s2.TABLE_SCHEMA = s.TABLE_SCHEMA AND s2.TABLE_NAME = s.TABLE_NAME
            AND s2.INDEX_NAME = s.INDEX_NAME AND s2.SEQ_IN_INDEX > 1
        )) = 0
    AND (SELECT COUNT(*) FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND (
           (TABLE_NAME = 'products' AND INDEX_NAME = 'idx_products_company_code')
        OR (TABLE_NAME = 'users' AND INDEX_NAME = 'idx_users_email')
        OR (TABLE_NAME = 'product_variants' AND INDEX_NAME = 'idx_product_variants_product')
        OR (TABLE_NAME = 'product_translations' AND INDEX_NAME = 'idx_product_translations_review')
        OR (TABLE_NAME = 'series_translations' AND INDEX_NAME = 'idx_series_translations_review')
        OR (TABLE_NAME = 'news_translations' AND INDEX_NAME = 'idx_news_translations_review')
        OR (TABLE_NAME = 'case_translations' AND INDEX_NAME = 'idx_case_translations_review')
        OR (TABLE_NAME = 'product_category_translations' AND INDEX_NAME = 'idx_product_category_translations_review')
        OR (TABLE_NAME = 'product_styles_translations' AND INDEX_NAME = 'idx_product_styles_translations_review')
        OR (TABLE_NAME = 'surface_finish_translations' AND INDEX_NAME = 'idx_surface_finish_translations_review')
        OR (TABLE_NAME = 'material_translations' AND INDEX_NAME = 'idx_material_translations_review')
        OR (TABLE_NAME = 'installation_method_translations' AND INDEX_NAME = 'idx_installation_method_translations_review')
      )) = 0
    AND (SELECT COUNT(DISTINCT CONSTRAINT_NAME) FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'series_id'
        AND REFERENCED_TABLE_NAME = 'series' AND REFERENCED_COLUMN_NAME = 'id') = 1
    AND (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND CONSTRAINT_NAME = 'fk_products_series'
        AND DELETE_RULE = 'RESTRICT' AND UPDATE_RULE = 'CASCADE' AND REFERENCED_TABLE_NAME = 'series') = 1
    AND (SELECT COUNT(DISTINCT CONSTRAINT_NAME) FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_images' AND COLUMN_NAME = 'product_id'
        AND REFERENCED_TABLE_NAME = 'products' AND REFERENCED_COLUMN_NAME = 'id') = 1
    AND (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'product_images'
        AND CONSTRAINT_NAME = 'fk_product_images_product'
        AND DELETE_RULE = 'CASCADE' AND REFERENCED_TABLE_NAME = 'products') = 1
);

SET @kv_sql := IF(@kv_ok = 1, 'DO 0', 'CALL `v24_fail_end_state`');
PREPARE kv_stmt FROM @kv_sql; EXECUTE kv_stmt; DEALLOCATE PREPARE kv_stmt;

DROP PROCEDURE IF EXISTS `v24_fail_end_state`;
DROP PROCEDURE IF EXISTS `v24_fail_bad_identifier`;

-- ─────────────────────────────────────────────────────────────────────────────
-- 回滚（无数据丢失；正向脚本已幂等，回滚仍是人工反向 DDL）：
--   ALTER TABLE `product_images` DROP FOREIGN KEY `fk_product_images_product`;
--   ALTER TABLE `product_images`
--     ADD CONSTRAINT `FKqnq71xsohugpqwf3c9gxmsuy` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`);
--   ALTER TABLE `products` DROP FOREIGN KEY `fk_products_series`;
--   ALTER TABLE `products`
--     ADD CONSTRAINT `products_ibfk_1` FOREIGN KEY (`series_id`) REFERENCES `series` (`id`) ON DELETE CASCADE;
--   ALTER TABLE `products` DROP INDEX `uk_products_active_company_code`;
--   ALTER TABLE `products` DROP COLUMN `active_company_code`;
--   ALTER TABLE `products` ADD UNIQUE KEY `company_code` (`company_code`);
--   （其余索引按 V1/V7/V13/V14 的原定义重建，逐条 ALTER TABLE ... ADD KEY ...）
