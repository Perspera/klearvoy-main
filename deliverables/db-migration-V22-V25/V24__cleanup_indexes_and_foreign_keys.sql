-- V24__cleanup_indexes_and_foreign_keys.sql
-- 目的：① 删冗余/无效索引；② 让 products 活跃行编码唯一（软删除后允许重建同编码）；
--   ③ 修正两处自相矛盾的外键删除策略。
-- 影响：**不删任何数据、不删任何列**，但含 `DROP INDEX` / `DROP FOREIGN KEY`，
--   会被 deploy/release.sh 的破坏性判据（`(^|[^[:alnum:]_])DROP\s+`）拦下。
--   ⚠️ 本次带 `--allow-destructive` 上线是**安全**的：判据不区分「删索引」与「删列」，
--   本脚本只动索引/外键定义 + 加一个生成列，行数据与业务列全部保留。
-- 回滚：见文末（索引可重建、外键可改回、生成列可删，均无数据丢失）。
--
-- 前置：V22 已执行（本脚本第 2 步依赖 V22 加的 `products.deleted_at` 列）。
--   V23（类型/collation/creator_id）与本脚本无依赖，但同属「第 2 次发布」之前的准备，
--   若 V23 尚未上线不影响本脚本执行。

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) 删冗余索引
-- ─────────────────────────────────────────────────────────────────────────────

-- 与唯一键完全同列的普通索引（唯一索引本身即可服务等值查询与排序）
ALTER TABLE `products` DROP INDEX `idx_products_company_code`;
ALTER TABLE `users`    DROP INDEX `idx_users_email`;

-- 与 uk_product_variants_product_size(product_id, size_text) 的最左前缀重复
-- ⚠️ 若将来删掉该唯一键，本索引需重建（届时另写迁移）
ALTER TABLE `product_variants` DROP INDEX `idx_product_variants_product`;

-- 9 张翻译表的单列 review_status 索引：值域只有 draft/reviewed 两个，
-- 且全仓**没有任何**按 review_status 过滤的查询方法（已 grep 确认）。
-- 属于纯写入成本。若将来要「待校对列表」，应建 (review_status, updated_at) 复合索引。
ALTER TABLE `product_translations`            DROP INDEX `idx_product_translations_review`;
ALTER TABLE `series_translations`             DROP INDEX `idx_series_translations_review`;
ALTER TABLE `news_translations`               DROP INDEX `idx_news_translations_review`;
ALTER TABLE `case_translations`               DROP INDEX `idx_case_translations_review`;
ALTER TABLE `product_category_translations`   DROP INDEX `idx_product_category_translations_review`;
ALTER TABLE `product_styles_translations`     DROP INDEX `idx_product_styles_translations_review`;
ALTER TABLE `surface_finish_translations`     DROP INDEX `idx_surface_finish_translations_review`;
ALTER TABLE `material_translations`           DROP INDEX `idx_material_translations_review`;
ALTER TABLE `installation_method_translations` DROP INDEX `idx_installation_method_translations_review`;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) products 活跃行编码唯一（软删除后允许重建同编码）
-- ─────────────────────────────────────────────────────────────────────────────
-- 背景：软删除后，被删产品仍占着 company_code 唯一键 ⇒ 无法重建同编码产品。
--
-- ⚠️ 不能简单改成 UNIQUE(company_code, deleted_at)：MySQL 复合唯一索引只要
--   任一列为 NULL 就视为「不重复」，而未删除行 deleted_at 恰为 NULL ⇒
--   两条 (同编码, NULL) 都能插入，**活跃编码唯一性反而失效**（已实测）。
--
-- 正确做法：生成列 active_company_code —— 活跃行取真实编码、已删行取 NULL，
--   再对该生成列建唯一索引。这样：
--   · 未删除行：active_company_code = company_code ⇒ 真正唯一；
--   · 已删除行：active_company_code = NULL ⇒ 允许多条同编码历史共存。
--   （与 V22 `product_images.cover_key` 同一套「生成列 + 唯一索引」手法）
--
-- ⚠️ 配套代码仍应保留 `AND p.deletedAt IS NULL`（ProductRepository#findByCompanyCode），
--   避免查询命中历史已删行。
ALTER TABLE `products` DROP INDEX `company_code`;
ALTER TABLE `products`
  ADD COLUMN `active_company_code` VARCHAR(50)
    GENERATED ALWAYS AS (IF(`deleted_at` IS NULL, `company_code`, NULL)) VIRTUAL,
  ADD UNIQUE KEY `uk_products_active_company_code` (`active_company_code`);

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
-- ⚠️ 改 products 外键前先确认没有孤儿（应为 0 行）：
--   SELECT COUNT(*) FROM products p
--    WHERE p.series_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM series s WHERE s.id = p.series_id);
--   注意：必须排除 series_id IS NULL —— 未分配系列的产品不算孤儿；
--   旧写法 `LEFT JOIN series … WHERE s.id IS NULL` 会把 NULL 也算进来，误报。
ALTER TABLE `products` DROP FOREIGN KEY `products_ibfk_1`;
ALTER TABLE `products`
  ADD CONSTRAINT `fk_products_series` FOREIGN KEY (`series_id`)
    REFERENCES `series` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- ⚠️ product_images 的外键名是 V14 建表时写死的 Hibernate 风格名。
--   若 information_schema 显示实际名不同（极少数环境由早期 ddl-auto 生成），
--   按下面查询结果替换 `FKqnq71xsohugpqwf3c9gxmsuy`：
--   SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
--    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_images'
--      AND COLUMN_NAME = 'product_id' AND REFERENCED_TABLE_NAME = 'products';
ALTER TABLE `product_images` DROP FOREIGN KEY `FKqnq71xsohugpqwf3c9gxmsuy`;
ALTER TABLE `product_images`
  ADD CONSTRAINT `fk_product_images_product` FOREIGN KEY (`product_id`)
    REFERENCES `products` (`id`) ON DELETE CASCADE;

-- ─────────────────────────────────────────────────────────────────────────────
-- 回滚（无数据丢失）：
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
