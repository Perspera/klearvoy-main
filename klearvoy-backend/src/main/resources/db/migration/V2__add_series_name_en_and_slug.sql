-- V2__add_series_name_en_and_slug.sql
-- 目的：系列主数据增加"英文名"与"URL 标识（slug）"两列。
--   背景：`series.name` 目前只有中文（实测 6 条：1条形 / 2条形 / Gola C型 / 旋钮 / 嵌入式 / 隐藏式），
--   于是英文、俄语等站点会直接露出中文系列名；首页磁贴的链接甚至是
--   `/products?series=1条形`（中文出现在 URL 里）。
--   加 name_en + slug 后：前台按 slug 过滤 URL、按语言显示名称。
-- 影响：series 表；旧数据 name_en / slug 为 NULL（前台会回退到 name，行为与今天一致）。
-- 回滚：ALTER TABLE `series` DROP INDEX `uk_series_slug`, DROP COLUMN `slug`, DROP COLUMN `name_en`;

ALTER TABLE `series`
  ADD COLUMN `name_en` varchar(100) DEFAULT NULL COMMENT '系列名称（英文）' AFTER `name`,
  ADD COLUMN `slug` varchar(100) DEFAULT NULL COMMENT 'URL 标识（小写字母/数字/连字符）' AFTER `name_en`;

-- slug 唯一；MySQL 的唯一索引允许多个 NULL，所以未填 slug 的行不会互相冲突。
ALTER TABLE `series`
  ADD UNIQUE KEY `uk_series_slug` (`slug`);

-- 数据修补：给已知的 6 条系列补上英文名与 slug（幂等：只在为空时写，重跑无副作用）。
-- 英文名是系列名的直译（1条形 = 单条型拉手系列，Gola C型 = Gola C 型拉手系列…），
-- 与后端 V1 基线里 series.description 的中文含义一一对应；运营可在后台字典页继续修改。
UPDATE `series` SET `name_en` = '1-Bar Handle Series', `slug` = 'one-bar'        WHERE `name` = '1条形'    AND (`name_en` IS NULL OR `name_en` = '');
UPDATE `series` SET `name_en` = '2-Bar Handle Series', `slug` = 'two-bar'        WHERE `name` = '2条形'    AND (`name_en` IS NULL OR `name_en` = '');
UPDATE `series` SET `name_en` = 'Gola C Handle Series', `slug` = 'gola-c'        WHERE `name` = 'Gola C型' AND (`name_en` IS NULL OR `name_en` = '');
UPDATE `series` SET `name_en` = 'Knob Handle Series',  `slug` = 'knob'          WHERE `name` = '旋钮'      AND (`name_en` IS NULL OR `name_en` = '');
UPDATE `series` SET `name_en` = 'Recessed Handle Series', `slug` = 'recessed'   WHERE `name` = '嵌入式'    AND (`name_en` IS NULL OR `name_en` = '');
UPDATE `series` SET `name_en` = 'Concealed Handle Series', `slug` = 'concealed' WHERE `name` = '隐藏式'    AND (`name_en` IS NULL OR `name_en` = '');
