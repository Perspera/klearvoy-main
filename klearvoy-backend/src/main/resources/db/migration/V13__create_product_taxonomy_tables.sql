-- V13__create_product_taxonomy_tables.sql
-- 目的：为「产品类目 + 风格系列 + 表面处理/颜色」新建多语言字典；为材质/安装方式补多语言表。
--   背景：2026 产品数据表（208 行）需要 8 个类目（拉手/功能五金/…）与 8 个风格系列
--   （现代简约/轻奢高端/…）作为一级筛选维度，且都要多语言；表面处理/颜色是多值维度（113/208 行）
--   也需要字典。材质（materials）与安装方式（installation_methods）现有表只有单列中文，
--   英文站会露出中文，故各补一张多语言内容表（与 V7 的 *_translations 同范式）。
--
--   为什么「风格系列」不塞进现有 series：现有 series 是**拉手结构分类**
--   （1条形/2条形/Gola C型/旋钮/嵌入式/隐藏式），只对拉手有意义，与「风格」语义正交。
--   混入同表会让前端「系列」筛选同时出现「1条形」和「现代简约」两种不相干的值。
--   故：现有 series = 结构系列（保持不动）；本表 product_styles = 风格系列（新建）。
--
-- 影响：新增 8 张空表；不改动任何现有列（现有 series / series_translations 保持不动）。
-- 回滚：DROP TABLE `installation_method_translations`, `material_translations`,
--     `surface_finish_translations`, `surface_finishes`,
--     `product_styles_translations`, `product_styles`,
--     `product_category_translations`, `product_categories`;
--
-- 幂等：全部用 CREATE TABLE IF NOT EXISTS —— 半途失败后重跑不会撞「表已存在」。
-- ⚠️ 命名一致性：翻译表统一 (fk_id, lang) 唯一键 + review_status(draft/reviewed)，
--   与 V7 的 4 张翻译表完全同构（见 docs/handbook/Flyway迁移脚本模板与规范.md §五）。

CREATE TABLE IF NOT EXISTS `product_categories` (
  `id`         bigint(20)  NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `code`       varchar(50) NOT NULL COMMENT '类目代码（HANDLE/FUNCTIONAL/CLOSET_STORAGE/CLOTHES_HOOK/STORAGE/LED_LIGHTING/LIVING_STORAGE/KITCHEN_STORAGE）',
  `sort_order` int(11)     NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `version`    bigint(20)  NOT NULL DEFAULT 0 COMMENT '乐观锁版本号',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_categories_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品类目字典表（8 类）';

CREATE TABLE IF NOT EXISTS `product_category_translations` (
  `id`            bigint(20)   NOT NULL AUTO_INCREMENT,
  `category_id`   bigint(20)   NOT NULL,
  `lang`          varchar(10)  NOT NULL COMMENT '语言代码（en/zh/ru/es/pt/ar/he/pl/sr/uk）',
  `name`          varchar(100) NOT NULL COMMENT '类目名称（该语言）',
  `review_status` varchar(20)  NOT NULL DEFAULT 'draft' COMMENT '校对状态：draft/reviewed',
  `created_at`    datetime     NOT NULL,
  `updated_at`    datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_category_translations_category_lang` (`category_id`, `lang`),
  KEY `idx_product_category_translations_review` (`review_status`),
  CONSTRAINT `product_category_translations_ibfk_1` FOREIGN KEY (`category_id`)
    REFERENCES `product_categories` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品类目多语言内容表';

-- 风格系列（8 个；与现有 series 结构系列正交，独立表）
CREATE TABLE IF NOT EXISTS `product_styles` (
  `id`         bigint(20)  NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `code`       varchar(50) NOT NULL COMMENT '风格代码（MODERN_MINIMAL/LIGHT_LUXURY/INDUSTRIAL/NORDIC/CLASSIC_RETRO/KIDS/FUNCTIONAL_SPECIAL/ENGINEERING_CUSTOM）',
  `sort_order` int(11)     NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `version`    bigint(20)  NOT NULL DEFAULT 0 COMMENT '乐观锁版本号',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_styles_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品风格系列字典表（8 个，与结构系列 series 正交）';

CREATE TABLE IF NOT EXISTS `product_styles_translations` (
  `id`                bigint(20)   NOT NULL AUTO_INCREMENT,
  `style_id`          bigint(20)   NOT NULL,
  `lang`              varchar(10)  NOT NULL COMMENT '语言代码（10 种）',
  `name`              varchar(100) NOT NULL COMMENT '风格系列名称（该语言）',
  `description`       varchar(500) DEFAULT NULL COMMENT '风格描述（该语言）',
  `style_keywords`    varchar(255) DEFAULT NULL COMMENT '风格关键词（该语言）',
  `target_customers`  varchar(255) DEFAULT NULL COMMENT '目标客户（该语言）',
  `price_positioning` varchar(100) DEFAULT NULL COMMENT '价格定位（该语言）',
  `design_features`   varchar(500) DEFAULT NULL COMMENT '设计特征（该语言）',
  `review_status`     varchar(20)  NOT NULL DEFAULT 'draft' COMMENT '校对状态：draft/reviewed',
  `created_at`        datetime     NOT NULL,
  `updated_at`        datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_styles_translations_style_lang` (`style_id`, `lang`),
  KEY `idx_product_styles_translations_review` (`review_status`),
  CONSTRAINT `product_styles_translations_ibfk_1` FOREIGN KEY (`style_id`)
    REFERENCES `product_styles` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品风格系列多语言内容表（含 4 个营销属性）';

CREATE TABLE IF NOT EXISTS `surface_finishes` (
  `id`         bigint(20)  NOT NULL AUTO_INCREMENT COMMENT '主键ID',
  `code`       varchar(50) NOT NULL COMMENT '表面处理/颜色代码（MATTE_BLACK/GOLD/BRUSHED_BRONZE…）',
  `sort_order` int(11)     NOT NULL DEFAULT 0 COMMENT '展示顺序',
  `version`    bigint(20)  NOT NULL DEFAULT 0 COMMENT '乐观锁版本号',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_surface_finishes_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='表面处理/颜色字典表（与颜色合并为同一维度）';

CREATE TABLE IF NOT EXISTS `surface_finish_translations` (
  `id`            bigint(20)   NOT NULL AUTO_INCREMENT,
  `finish_id`     bigint(20)   NOT NULL,
  `lang`          varchar(10)  NOT NULL,
  `name`          varchar(100) NOT NULL COMMENT '表面处理/颜色名称（该语言）',
  `review_status` varchar(20)  NOT NULL DEFAULT 'draft',
  `created_at`    datetime     NOT NULL,
  `updated_at`    datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_surface_finish_translations_finish_lang` (`finish_id`, `lang`),
  KEY `idx_surface_finish_translations_review` (`review_status`),
  CONSTRAINT `surface_finish_translations_ibfk_1` FOREIGN KEY (`finish_id`)
    REFERENCES `surface_finishes` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='表面处理/颜色多语言内容表';

-- 材质多语言（materials 原只有单列中文 name，见 V1 基线 / R4）
CREATE TABLE IF NOT EXISTS `material_translations` (
  `id`            bigint(20)   NOT NULL AUTO_INCREMENT,
  `material_id`   bigint(20)   NOT NULL,
  `lang`          varchar(10)  NOT NULL,
  `name`          varchar(100) NOT NULL COMMENT '材质名称（该语言）',
  `review_status` varchar(20)  NOT NULL DEFAULT 'draft',
  `created_at`    datetime     NOT NULL,
  `updated_at`    datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_material_translations_material_lang` (`material_id`, `lang`),
  KEY `idx_material_translations_review` (`review_status`),
  CONSTRAINT `material_translations_ibfk_1` FOREIGN KEY (`material_id`)
    REFERENCES `materials` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='材质多语言内容表（materials 原只有单列中文）';

-- 安装方式多语言（installation_methods 原只有单列中文 name，见 V1 基线 / R8）
CREATE TABLE IF NOT EXISTS `installation_method_translations` (
  `id`                     bigint(20)   NOT NULL AUTO_INCREMENT,
  `installation_method_id` bigint(20)   NOT NULL,
  `lang`                   varchar(10)  NOT NULL,
  `name`                   varchar(100) NOT NULL COMMENT '安装方式名称（该语言）',
  `review_status`          varchar(20)  NOT NULL DEFAULT 'draft',
  `created_at`             datetime     NOT NULL,
  `updated_at`             datetime     DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_installation_method_translations_method_lang` (`installation_method_id`, `lang`),
  KEY `idx_installation_method_translations_review` (`review_status`),
  CONSTRAINT `installation_method_translations_ibfk_1` FOREIGN KEY (`installation_method_id`)
    REFERENCES `installation_methods` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='安装方式多语言内容表';

-- 回滚：
--   DROP TABLE `installation_method_translations`, `material_translations`,
--     `surface_finish_translations`, `surface_finishes`,
--     `product_styles_translations`, `product_styles`,
--     `product_category_translations`, `product_categories`;
