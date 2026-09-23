-- V8__migrate_product_names_to_translations.sql
-- 目的：把存量产品的名称（name_cn / name_en）搬进 product_translations 并标 reviewed，然后删除两列。
-- 背景：产品名此前是 name_cn / name_en 两个固定列（V1__baseline.sql:157-158，均 NOT NULL），
--   只能表达中英两套。多语言改用翻译表后，zh/en 名称必须成为翻译表里的两行（V7 已建表），
--   且不能再与旧列并存（双源迟早漂移，而漂移是静默的：页面显示一个、搜索命中另一个）。
-- 影响：products 表删除 name_cn / name_en 两列；product_translations 每个产品新增 2 行（zh/en，reviewed）。
--   ⚠️ 本迁移是**破坏性**的（DROP COLUMN，MySQL DDL 隐式提交、无法整体回滚）。
--      执行前请备份 products 表。删除前先跑下面的"人工校验查询"，结果必须为 0 行。
--   ⚠️ 幂等性取舍（V8~V11 统一口径）：**数据搬迁**（下面的 INSERT）已加 `WHERE NOT EXISTS` 守卫，
--      半途失败后（MySQL DDL 逐条隐式提交，INSERT 已落库、DROP 未执行）可安全重跑；
--      但 **DDL 刻意保持原样、不可重入** —— 列若意外缺失应当报错而不是被静默跳过（loud 优于 silent）。
--      半途失败的恢复步骤见 docs/handbook/迁移半途失败恢复手顺.md。
-- 回滚：
--   ALTER TABLE `products`
--     ADD COLUMN `name_cn` varchar(200) NOT NULL DEFAULT '' AFTER `company_code`,
--     ADD COLUMN `name_en` varchar(200) NOT NULL DEFAULT '' AFTER `name_cn`;
--   UPDATE `products` p JOIN `product_translations` tz ON tz.product_id = p.id AND tz.lang = 'zh' SET p.name_cn = tz.name;
--   UPDATE `products` p JOIN `product_translations` te ON te.product_id = p.id AND te.lang = 'en' SET p.name_en = te.name;
--   （再按需去掉 DEFAULT 与残留空串行）

-- ① 中文名称 → product_translations(zh)
--    products.name_cn 是 NOT NULL，不存在空值行，故不需要空值守卫。
--    WHERE NOT EXISTS 是**幂等守卫**：该产品已有 zh 行则跳过，半途失败后重跑不会撞
--    uk_product_translations_product_lang（1062）。
INSERT INTO `product_translations` (`product_id`, `lang`, `name`, `description`, `review_status`, `created_at`)
SELECT p.`id`, 'zh', p.`name_cn`, NULL, 'reviewed', NOW() FROM `products` p
WHERE NOT EXISTS (SELECT 1 FROM `product_translations` t
                  WHERE t.`product_id` = p.`id` AND t.`lang` = 'zh');

-- ② 英文名称 → product_translations(en)（幂等守卫同上）
INSERT INTO `product_translations` (`product_id`, `lang`, `name`, `description`, `review_status`, `created_at`)
SELECT p.`id`, 'en', p.`name_en`, NULL, 'reviewed', NOW() FROM `products` p
WHERE NOT EXISTS (SELECT 1 FROM `product_translations` t
                  WHERE t.`product_id` = p.`id` AND t.`lang` = 'en');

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
