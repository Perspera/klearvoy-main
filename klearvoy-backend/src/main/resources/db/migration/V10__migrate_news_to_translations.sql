-- V10__migrate_news_to_translations.sql
-- 目的：把存量新闻的可译字段（标题 / 摘要 / 正文，中英各一套）搬进 news_translations 并标 reviewed，
--   然后删掉 news_articles 上的 6 个旧列。
-- 背景：news_articles 此前用 title/title_en、summary/summary_en、content/content_en 六列固定表达中英两套，
--   无法承载 10 语言。多语言改用翻译表后（V7 已建 news_translations），zh/en 必须成为翻译表里的行，
--   且不能再与旧列并存（双源迟早静默漂移）。
-- 影响：news_articles 删除 title / title_en / summary / summary_en / content / content_en 六列；
--   news_translations 每条新闻新增 1~2 行（zh 必建、en 仅在有 title_en 时建），均标 reviewed。
--   ⚠️ 本迁移是**破坏性**的（DROP COLUMN，MySQL DDL 隐式提交、无法整体回滚）。
--      执行前请备份 news_articles 表。删列前先跑下面的"人工校验查询"，结果必须为 0 行。
-- 回滚：
--   ALTER TABLE `news_articles`
--     ADD COLUMN `title` varchar(200) NOT NULL DEFAULT '' AFTER `id`,
--     ADD COLUMN `title_en` varchar(200) DEFAULT NULL AFTER `title`,
--     ADD COLUMN `summary` text DEFAULT NULL AFTER `title_en`,
--     ADD COLUMN `summary_en` text DEFAULT NULL AFTER `summary`,
--     ADD COLUMN `content` text DEFAULT NULL AFTER `summary_en`,
--     ADD COLUMN `content_en` text DEFAULT NULL AFTER `content`;
--   UPDATE `news_articles` n JOIN `news_translations` tz ON tz.news_id = n.id AND tz.lang = 'zh'
--     SET n.title = tz.title, n.summary = tz.summary, n.content = tz.content;
--   UPDATE `news_articles` n JOIN `news_translations` te ON te.news_id = n.id AND te.lang = 'en'
--     SET n.title_en = te.title, n.summary_en = te.summary, n.content_en = te.content;
--   ALTER TABLE `news_articles` ALTER COLUMN `title` DROP DEFAULT;
--   （再按需去掉 name 的 DEFAULT 与残留空串行；列顺序与 V1 基线不完全一致时按需调整）

-- ① ⚠️ 数据丢失风险预检（务必先跑，结果应为 0 行；非 0 → 停下人工处理，不要继续）：
--   news_translations.title 是 NOT NULL，而 title_en 可空 → 第 ③ 步只在 title_en 非空时建 en 行。
--   若某行 title_en 为空、但 summary_en 或 content_en **有值**，这些英文内容会被第 ③ 步静默跳过而丢失。
--   SELECT id FROM `news_articles`
--   WHERE (`title_en` IS NULL OR `title_en` = '')
--     AND ((`summary_en` IS NOT NULL AND `summary_en` <> '')
--       OR (`content_en` IS NOT NULL AND `content_en` <> ''));

-- ② 中文（标题 / 摘要 / 正文）→ news_translations(zh)
--    title 是 NOT NULL，不存在空值行，故不需要 WHERE。
INSERT INTO `news_translations` (`news_id`, `lang`, `title`, `summary`, `content`, `review_status`, `created_at`)
SELECT `id`, 'zh', `title`, `summary`, `content`, 'reviewed', NOW() FROM `news_articles`;

-- ③ 英文（标题 / 摘要 / 正文）→ news_translations(en)
--    ⚠️ title_en 可空，而 news_translations.title 是 NOT NULL：英文标题为空时**不建行**
--    （硬插 title=NULL 会被列约束拒绝、整个迁移失败）；英文缺失时前台走回退链 en→zh。
INSERT INTO `news_translations` (`news_id`, `lang`, `title`, `summary`, `content`, `review_status`, `created_at`)
SELECT `id`, 'en', `title_en`, `summary_en`, `content_en`, 'reviewed', NOW() FROM `news_articles`
WHERE `title_en` IS NOT NULL AND `title_en` <> '';

-- ④ 人工校验（删列前，结果应为 0 行）：每条新闻都有 zh 行
--   SELECT n.id FROM `news_articles` n
--   LEFT JOIN `news_translations` tz ON tz.news_id = n.id AND tz.lang = 'zh'
--   WHERE tz.id IS NULL;
-- ⑤ 人工校验（删列前，结果应为 0 行）：每个 title_en 非空的新闻都有 en 行
--   SELECT n.id FROM `news_articles` n
--   LEFT JOIN `news_translations` te ON te.news_id = n.id AND te.lang = 'en'
--   WHERE n.title_en IS NOT NULL AND n.title_en <> '' AND te.id IS NULL;

-- ⑥ 删除旧六列（搬迁后翻译表即成为可译内容的唯一来源）
ALTER TABLE `news_articles`
  DROP COLUMN `title`, DROP COLUMN `title_en`,
  DROP COLUMN `summary`, DROP COLUMN `summary_en`,
  DROP COLUMN `content`, DROP COLUMN `content_en`;
