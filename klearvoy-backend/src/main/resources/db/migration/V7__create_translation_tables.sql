-- V7__create_translation_tables.sql
-- 目的：为 products / series / news_articles / case_projects 各建一张多语言内容表。
--   名称/描述（或标题/摘要/正文）按语言各存一行，带 review_status（机翻草稿 vs 已校对）。
--   四张表本次全部启用：product / series / news / case 各走完整链路（见设计文档 §5）。
-- 背景：目标要让 10 种语言的访客各看到自己语言的文案，而现状只有中英两套固定列
--   （lib/catalog.ts#productDisplayName 对除 zh 外 9 种语言一律回退英文）。
--   选翻译表而非继续加列：加语言 = 加一行，不动 DDL、不动 DTO。
--   迁移拆成 V7（建表，本文件）+ V8/V9/V10/V11（四实体各自搬迁并删旧列），
--   便于逐个验证、逐个回滚，降低破坏性迁移的线上风险。
-- 影响：新增 4 张空表；四实体的存量中英内容由后续迁移各自搬入并标 reviewed。
-- 回滚：DROP TABLE `product_translations`, `series_translations`, `news_translations`, `case_translations`;
--   （若已执行过对应搬迁迁移，需先按各搬迁迁移头部的回滚脚本恢复旧列）
--
-- ⚠️ review_status 不能叫 status：news_articles.status / case_projects.status 已是"发布状态"，
--   翻译表的字段是"校对状态"，两者语义不同，命名必须区分。
-- ⚠️ name/title 是 NOT NULL：该语言"存在一行"即"有标题"；description/content 可空（空描述是合法状态）。
-- ⚠️ 与内部备注 remark 是两件事：remark 是 text 列、被 stripInternal 抹除、有测试锁死"公开接口不含 remark"。
--   本表的 name/description 是**对外公开**字段，公开接口照常返回，但只返回 review_status='reviewed' 的行。

CREATE TABLE `product_translations` (
  `id`            bigint(20)   NOT NULL AUTO_INCREMENT,
  `product_id`    bigint(20)   NOT NULL,
  `lang`          varchar(10)  NOT NULL COMMENT '语言代码，仅限 en/zh/ru/es/pt/ar/he/pl/sr/uk',
  `name`          varchar(200) NOT NULL COMMENT '产品名称（该语言）',
  `description`   text         DEFAULT NULL COMMENT '产品描述（该语言，对外展示与 SEO）',
  `review_status` varchar(20)  NOT NULL DEFAULT 'draft' COMMENT '校对状态：draft=机翻草稿待校对 / reviewed=已校对可对外展示',
  `created_at`    datetime     NOT NULL,
  `updated_at`    datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_translations_product_lang` (`product_id`, `lang`),
  KEY `idx_product_translations_review` (`review_status`),
  CONSTRAINT `product_translations_ibfk_1` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品多语言内容表（名称+描述+校对状态）';

CREATE TABLE `series_translations` (
  `id`            bigint(20)   NOT NULL AUTO_INCREMENT,
  `series_id`     bigint(20)   NOT NULL,
  `lang`          varchar(10)  NOT NULL,
  `name`          varchar(100) NOT NULL COMMENT '系列名称（该语言）',
  `description`   varchar(500) DEFAULT NULL,
  `review_status` varchar(20)  NOT NULL DEFAULT 'draft',
  `created_at`    datetime     NOT NULL,
  `updated_at`    datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_series_translations_series_lang` (`series_id`, `lang`),
  KEY `idx_series_translations_review` (`review_status`),
  CONSTRAINT `series_translations_ibfk_1` FOREIGN KEY (`series_id`) REFERENCES `series` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='系列多语言内容表（名称+描述+校对状态）';

CREATE TABLE `news_translations` (
  `id`            bigint(20)   NOT NULL AUTO_INCREMENT,
  `news_id`       bigint(20)   NOT NULL,
  `lang`          varchar(10)  NOT NULL,
  `title`         varchar(200) NOT NULL COMMENT '标题（该语言）',
  `summary`       text         DEFAULT NULL,
  `content`       text         DEFAULT NULL,
  `review_status` varchar(20)  NOT NULL DEFAULT 'draft',
  `created_at`    datetime     NOT NULL,
  `updated_at`    datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_news_translations_news_lang` (`news_id`, `lang`),
  KEY `idx_news_translations_review` (`review_status`),
  CONSTRAINT `news_translations_ibfk_1` FOREIGN KEY (`news_id`) REFERENCES `news_articles` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='新闻多语言内容表（标题+摘要+正文+校对状态）';

CREATE TABLE `case_translations` (
  `id`            bigint(20)   NOT NULL AUTO_INCREMENT,
  `case_id`       bigint(20)   NOT NULL,
  `lang`          varchar(10)  NOT NULL,
  `title`         varchar(200) NOT NULL COMMENT '标题（该语言）',
  `description`   text         DEFAULT NULL,
  `review_status` varchar(20)  NOT NULL DEFAULT 'draft',
  `created_at`    datetime     NOT NULL,
  `updated_at`    datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_case_translations_case_lang` (`case_id`, `lang`),
  KEY `idx_case_translations_review` (`review_status`),
  CONSTRAINT `case_translations_ibfk_1` FOREIGN KEY (`case_id`) REFERENCES `case_projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='案例多语言内容表（标题+描述+校对状态）';
