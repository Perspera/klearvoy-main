-- V8__migrate_product_names_to_translations.sql
-- 目的：把存量产品的名称（name_cn / name_en）搬进 product_translations 并标 reviewed，然后删除两列。
-- 背景：产品名此前是 name_cn / name_en 两个固定列（V1__baseline.sql:157-158，均 NOT NULL），
--   只能表达中英两套。多语言改用翻译表后，zh/en 名称必须成为翻译表里的两行（V7 已建表），
--   且不能再与旧列并存（双源迟早漂移，而漂移是静默的：页面显示一个、搜索命中另一个）。
-- 影响：products 表删除 name_cn / name_en 两列；product_translations 每个产品新增 2 行（zh/en，reviewed）。
--   ⚠️ 本迁移是**破坏性**的（DROP COLUMN，MySQL DDL 隐式提交、无法整体回滚）。
--      执行前请备份 products 表。删除前先跑下面的"人工校验查询"，结果必须为 0 行。
-- 回滚：
--   ALTER TABLE `products`
--     ADD COLUMN `name_cn` varchar(200) NOT NULL DEFAULT '' AFTER `company_code`,
--     ADD COLUMN `name_en` varchar(200) NOT NULL DEFAULT '' AFTER `name_cn`;
--   UPDATE `products` p JOIN `product_translations` tz ON tz.product_id = p.id AND tz.lang = 'zh' SET p.name_cn = tz.name;
--   UPDATE `products` p JOIN `product_translations` te ON te.product_id = p.id AND te.lang = 'en' SET p.name_en = te.name;
--   （再按需去掉 DEFAULT 与残留空串行）

-- ① 中文名称 → product_translations(zh)
--    products.name_cn 是 NOT NULL，不存在空值行，故不需要 WHERE。
INSERT INTO `product_translations` (`product_id`, `lang`, `name`, `description`, `review_status`, `created_at`)
SELECT `id`, 'zh', `name_cn`, NULL, 'reviewed', NOW() FROM `products`;

-- ② 英文名称 → product_translations(en)
INSERT INTO `product_translations` (`product_id`, `lang`, `name`, `description`, `review_status`, `created_at`)
SELECT `id`, 'en', `name_en`, NULL, 'reviewed', NOW() FROM `products`;

-- ③ 人工校验（在删列之前执行，结果应为 0 行）：
--   SELECT p.id FROM `products` p
--   LEFT JOIN `product_translations` tz ON tz.product_id = p.id AND tz.lang = 'zh'
--   LEFT JOIN `product_translations` te ON te.product_id = p.id AND te.lang = 'en'
--   WHERE tz.id IS NULL OR te.id IS NULL;

-- ④ 删除旧列（搬迁后翻译表即成为名称的唯一来源）
ALTER TABLE `products` DROP COLUMN `name_cn`, DROP COLUMN `name_en`;

-- 说明：不搬迁描述。被废弃的旧 V7（V7__add_product_description.sql）给 products 加过
--   description_cn / description_en，但它从未提交、从未上线，无描述数据可搬；
--   搬迁后 zh/en 的 description 为 NULL，与今天"没有描述"的表现一致。
