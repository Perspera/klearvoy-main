-- V11__migrate_cases_to_translations.sql
-- 目的：把存量案例的可译字段（标题 / 描述，中英各一套）搬进 case_translations 并标 reviewed，
--   然后删掉 case_projects 上的 4 个旧列。
-- 背景：case_projects 此前用 title/title_en、description/description_en 四列固定表达中英两套，
--   无法承载 10 语言。多语言改用翻译表后（V7 已建 case_translations），zh/en 必须成为翻译表里的行，
--   且不能再与旧列并存（双源迟早静默漂移）。
-- 影响：case_projects 删除 title / title_en / description / description_en 四列；
--   case_translations 每个案例新增 1~2 行（zh 必建、en 仅在有 title_en 时建），均标 reviewed。
--   ⚠️ 本迁移是**破坏性**的（DROP COLUMN，MySQL DDL 隐式提交、无法整体回滚）。
--      执行前请备份 case_projects 表。删列前先跑下面的"人工校验查询"，结果必须为 0 行。
--   ⚠️ 幂等性取舍（V8~V11 统一口径）：**数据搬迁**（下面的 INSERT）已加 `WHERE NOT EXISTS` 守卫，
--      半途失败后可安全重跑；但 **DDL 刻意保持原样、不可重入**（列若意外缺失应当报错而不是被静默
--      跳过，loud 优于 silent）。半途失败的恢复步骤见 docs/handbook/迁移半途失败恢复手顺.md。
-- 回滚：
--   ALTER TABLE `case_projects`
--     ADD COLUMN `title` varchar(200) NOT NULL DEFAULT '' AFTER `id`,
--     ADD COLUMN `title_en` varchar(200) DEFAULT NULL AFTER `title`,
--     ADD COLUMN `description` text DEFAULT NULL AFTER `title_en`,
--     ADD COLUMN `description_en` text DEFAULT NULL AFTER `description`;
--   UPDATE `case_projects` c JOIN `case_translations` tz ON tz.case_id = c.id AND tz.lang = 'zh'
--     SET c.title = tz.title, c.description = tz.description;
--   UPDATE `case_projects` c JOIN `case_translations` te ON te.case_id = c.id AND te.lang = 'en'
--     SET c.title_en = te.title, c.description_en = te.description;
--   ALTER TABLE `case_projects` ALTER COLUMN `title` DROP DEFAULT;
--   （再按需去掉 name 的 DEFAULT 与残留空串行；列顺序与 V1 基线不完全一致时按需调整）

-- ① ⚠️ 数据丢失风险预检（务必先跑，结果应为 0 行；非 0 → 停下人工处理，不要继续）：
--   case_translations.title 是 NOT NULL，而 title_en 可空 → 第 ③ 步只在 title_en 非空时建 en 行。
--   若某行 title_en 为空、但 description_en **有值**，该英文描述会被第 ③ 步静默跳过而丢失。
--   SELECT id FROM `case_projects`
--   WHERE (`title_en` IS NULL OR `title_en` = '')
--     AND (`description_en` IS NOT NULL AND `description_en` <> '');

-- ② 中文（标题 / 描述）→ case_translations(zh)
--    title 是 NOT NULL，不存在空值行，故不需要空值守卫。
--    WHERE NOT EXISTS 是**幂等守卫**：该案例已有 zh 行则跳过，重跑不会撞
--    uk_case_translations_case_lang（1062）。
INSERT INTO `case_translations` (`case_id`, `lang`, `title`, `description`, `review_status`, `created_at`)
SELECT c.`id`, 'zh', c.`title`, c.`description`, 'reviewed', NOW() FROM `case_projects` c
WHERE NOT EXISTS (SELECT 1 FROM `case_translations` t
                  WHERE t.`case_id` = c.`id` AND t.`lang` = 'zh');

-- ③ 英文（标题 / 描述）→ case_translations(en)
--    ⚠️ title_en 可空，而 case_translations.title 是 NOT NULL：英文标题为空时**不建行**
--    （硬插 title=NULL 会被列约束拒绝、整个迁移失败）；英文缺失时前台走回退链 en→zh。
--    两个 WHERE：前一个是**空值守卫**，后一个是**幂等守卫**（已有 en 行则跳过）。
INSERT INTO `case_translations` (`case_id`, `lang`, `title`, `description`, `review_status`, `created_at`)
SELECT c.`id`, 'en', c.`title_en`, c.`description_en`, 'reviewed', NOW() FROM `case_projects` c
WHERE c.`title_en` IS NOT NULL AND c.`title_en` <> ''
  AND NOT EXISTS (SELECT 1 FROM `case_translations` t
                  WHERE t.`case_id` = c.`id` AND t.`lang` = 'en');

-- ④ 人工校验（删列前，结果应为 0 行）：每个案例都有 zh 行
--   SELECT c.id FROM `case_projects` c
--   LEFT JOIN `case_translations` tz ON tz.case_id = c.id AND tz.lang = 'zh'
--   WHERE tz.id IS NULL;
-- ⑤ 人工校验（删列前，结果应为 0 行）：每个 title_en 非空的案例都有 en 行
--   SELECT c.id FROM `case_projects` c
--   LEFT JOIN `case_translations` te ON te.case_id = c.id AND te.lang = 'en'
--   WHERE c.title_en IS NOT NULL AND c.title_en <> '' AND te.id IS NULL;

-- ⑥ 删除旧四列（搬迁后翻译表即成为可译内容的唯一来源）
ALTER TABLE `case_projects`
  DROP COLUMN `title`, DROP COLUMN `title_en`,
  DROP COLUMN `description`, DROP COLUMN `description_en`;
