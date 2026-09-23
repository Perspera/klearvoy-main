-- V9__migrate_series_names_to_translations.sql
-- 目的：把存量系列的名称 / 英文名 / 描述搬进 series_translations 并标 reviewed，再把唯一键从 name
--   迁到 slug、删掉旧三列。
-- 背景：series.name 不只是显示名——它同时是 ①varchar(100) NOT NULL UNIQUE 的**唯一键**、
--   ②DictResponse.name 的必需字段、③ProductResponse.seriesName 的反规范化来源、④旧链接
--   `/series/1条形` 的回退键、⑤`?series=` 的筛选键（见设计文档 §3.4.1）。name 是中文单值，
--   无法承载 10 语言；多语言改用翻译表后，**语言无关的唯一键必须迁到 slug**，否则删 name 就断链。
-- 影响：series 表删除 name / name_en / description 三列、删除唯一索引 `name`、slug 升为 NOT NULL；
--   series_translations 每个系列新增 1~2 行（zh 必建、en 仅在有 name_en 时建），均标 reviewed。
--   ⚠️ 本迁移是**破坏性**的（DROP INDEX / DROP COLUMN，MySQL DDL 隐式提交、无法整体回滚）。
--      执行前请备份 series 表。删列前先跑下面的"人工校验查询"，结果必须为 0 行。
--   ⚠️ 幂等性取舍（V8~V11 统一口径）：**数据搬迁**（下面的 INSERT）已加 `WHERE NOT EXISTS` 守卫，
--      半途失败后可安全重跑；但 **DDL 刻意保持原样、不可重入**（列若意外缺失应当报错而不是被静默
--      跳过，loud 优于 silent）。半途失败的恢复步骤见 docs/handbook/迁移半途失败恢复手顺.md。
-- 回滚：
--   ALTER TABLE `series`
--     ADD COLUMN `name` varchar(100) NOT NULL DEFAULT '' AFTER `id`,
--     ADD COLUMN `name_en` varchar(100) DEFAULT NULL AFTER `name`,
--     ADD COLUMN `description` varchar(500) DEFAULT NULL AFTER `name_en`;
--   UPDATE `series` s JOIN `series_translations` tz ON tz.series_id = s.id AND tz.lang = 'zh'
--     SET s.name = tz.name, s.description = tz.description;
--   UPDATE `series` s JOIN `series_translations` te ON te.series_id = s.id AND te.lang = 'en'
--     SET s.name_en = te.name;
--   ALTER TABLE `series` ADD UNIQUE KEY `name` (`name`);
--   （再按需去掉 name 的 DEFAULT 与残留空串行）

-- ① 回填 slug（V2 已给 6 条种子系列 slug；此步只兜底历史/手工数据，用 id 兜底保证不撞 uk_series_slug）
UPDATE `series` SET `slug` = CONCAT('series-', `id`) WHERE `slug` IS NULL OR `slug` = '';

-- ② 人工校验（在改 NOT NULL 之前执行，结果应为 0 行）：
--   SELECT id FROM `series` WHERE `slug` IS NULL OR `slug` = '';

-- ③ slug 升级为唯一键（NOT NULL；uk_series_slug 索引保持不变）
ALTER TABLE `series` MODIFY COLUMN `slug` varchar(100) NOT NULL;

-- ④ 中文名称 + 中文描述 → series_translations(zh)
--    series.name 是 NOT NULL，不存在空值行，故不需要空值守卫。
--    series.description 是中文描述（varchar(500)），同样迁入 zh 行。
--    WHERE NOT EXISTS 是**幂等守卫**：该系列已有 zh 行则跳过，重跑不会撞
--    uk_series_translations_series_lang（1062）。
INSERT INTO `series_translations` (`series_id`, `lang`, `name`, `description`, `review_status`, `created_at`)
SELECT s.`id`, 'zh', s.`name`, s.`description`, 'reviewed', NOW() FROM `series` s
WHERE NOT EXISTS (SELECT 1 FROM `series_translations` t
                  WHERE t.`series_id` = s.`id` AND t.`lang` = 'zh');

-- ⑤ 英文名称 → series_translations(en)
--    ⚠️ name_en 可空，而 series_translations.name 是 NOT NULL：英文为空时**不建行**
--    （硬插 name=NULL 会被列约束拒绝、整个迁移失败）；英文缺失时前台走回退链 en→zh。
--    这里有两个 WHERE：前一个是**空值守卫**（无英文就不建行），后一个是**幂等守卫**（已有 en 行则跳过）。
INSERT INTO `series_translations` (`series_id`, `lang`, `name`, `description`, `review_status`, `created_at`)
SELECT s.`id`, 'en', s.`name_en`, NULL, 'reviewed', NOW() FROM `series` s
WHERE s.`name_en` IS NOT NULL AND s.`name_en` <> ''
  AND NOT EXISTS (SELECT 1 FROM `series_translations` t
                  WHERE t.`series_id` = s.`id` AND t.`lang` = 'en');

-- ⑥ 人工校验（在删列之前执行，结果应为 0 行）：每个系列都有 zh 翻译行
--   SELECT s.id FROM `series` s
--   LEFT JOIN `series_translations` tz ON tz.series_id = s.id AND tz.lang = 'zh'
--   WHERE tz.id IS NULL;

-- ⑦ 删除旧三列（V1 里 `name` 上的唯一索引名就叫 `name`，**不是** uk_series_name）
--    ⚠️ 合并为**一条** ALTER：删掉 `name` 列会连带自动删掉它上面的唯一索引 `name`，
--    所以不再需要单独的 `DROP INDEX \`name\``。合并后本迁移只剩这一条 DDL，
--    消掉了"索引已删、列未删"的中间态（半途失败时更好恢复，见 docs/handbook/迁移半途失败恢复手顺.md）。
ALTER TABLE `series` DROP COLUMN `name`, DROP COLUMN `name_en`, DROP COLUMN `description`;

-- 说明：不搬迁英文描述 —— series 表**没有** description_en 列，英文描述从来不存在，
--   en 行的 description 恒为 NULL（待机翻）。
