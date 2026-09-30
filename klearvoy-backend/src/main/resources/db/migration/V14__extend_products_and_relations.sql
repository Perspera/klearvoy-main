-- V14__extend_products_and_relations.sql
-- 目的：products 扩列（双型号 sht_model / 类目 category_id / 风格系列 style_id / 复核标记 needs_review）；
--   建 3 张关系表（产品↔材质 M2M / 产品↔表面处理 M2M / 产品变体 SKU）；复活死表 product_images 并加列。
--   背景：2026 数据表要求双型号（尚宏堂型号内部检索）、类目/风格系列 FK、复合材质与多值表面处理拆表、
--   多规格下沉到变体层；208 张浮动图片改落 product_images（替代 products.image_path / image_paths JSON）。
--
-- 影响：仅加列加表，**旧列（material / image_path / image_paths、product_images 原列）全部保留**
--   —— 旧列保留期即为回滚窗口（核验通过后的后续迁移再删，不与本轮同批）。
--   现有 series / series_translations **保持不动**（结构系列与风格系列正交）。
--
-- 幂等：Flyway 版本表保证本脚本只执行一次（与 V2/V6/V12 的 ALTER 同口径，见迁移规范 §一/§五）。
--   ⚠️ MySQL 8 不支持 `ADD COLUMN IF NOT EXISTS`（那是 MariaDB 语法），故此处不写条件判断；
--   半途失败的恢复走《迁移半途失败恢复手顺》（DDL 隐式提交、无法自动回滚）。
-- 回滚（逐条）：
--   ALTER TABLE `product_images` DROP FOREIGN KEY `product_images_variant_ibfk`;
--   ALTER TABLE `product_images` DROP KEY `idx_product_images_variant`, DROP COLUMN `variant_id`,`source_row`,`is_cover`,`alt_text`;
--   DROP TABLE `product_variants`,`product_finishes`,`product_materials`;
--   ALTER TABLE `products` DROP FOREIGN KEY `products_category_ibfk`;
--   ALTER TABLE `products` DROP FOREIGN KEY `products_style_ibfk`;
--   ALTER TABLE `products` DROP KEY `idx_products_category_id`,`idx_products_style_id`,`idx_products_sht_model`;
--   ALTER TABLE `products` DROP COLUMN `needs_review`,`style_id`,`category_id`,`sht_model`;

ALTER TABLE `products`
  ADD COLUMN `sht_model`   varchar(50)  DEFAULT NULL COMMENT '尚宏堂型号（内部检索，可空）' AFTER `company_code`,
  ADD COLUMN `category_id` bigint(20)   DEFAULT NULL COMMENT '产品类目ID（可空，缺失不阻塞导入）' AFTER `series_id`,
  ADD COLUMN `style_id`    bigint(20)   DEFAULT NULL COMMENT '风格系列ID（可空，缺失不阻塞导入）' AFTER `category_id`,
  ADD COLUMN `needs_review` tinyint(1)  NOT NULL DEFAULT 0 COMMENT '导入后待人工复核（系列缺失/规格解析不确定等）',
  ADD KEY `idx_products_sht_model` (`sht_model`),
  ADD KEY `idx_products_category_id` (`category_id`),
  ADD KEY `idx_products_style_id` (`style_id`),
  ADD CONSTRAINT `products_category_ibfk` FOREIGN KEY (`category_id`)
    REFERENCES `product_categories` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `products_style_ibfk` FOREIGN KEY (`style_id`)
    REFERENCES `product_styles` (`id`) ON DELETE SET NULL;

-- 产品↔材质 多对多（复合材质按 + 拆分，source_token 记原词供人工复核）
CREATE TABLE IF NOT EXISTS `product_materials` (
  `id`           bigint(20)   NOT NULL AUTO_INCREMENT,
  `product_id`   bigint(20)   NOT NULL,
  `material_id`  bigint(20)   NOT NULL,
  `sort_order`   int(11)      NOT NULL DEFAULT 0,
  `source_token` varchar(100) DEFAULT NULL COMMENT '源数据原始词（如"压铸实心铝合金"），供人工复核',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_materials_product_material` (`product_id`, `material_id`),
  KEY `idx_product_materials_material` (`material_id`),
  CONSTRAINT `product_materials_product_ibfk`  FOREIGN KEY (`product_id`)  REFERENCES `products` (`id`) ON DELETE CASCADE,
  CONSTRAINT `product_materials_material_ibfk` FOREIGN KEY (`material_id`) REFERENCES `materials` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品↔材质 多对多（复合材质拆分）';

-- 产品↔表面处理/颜色 多对多（多值按 / ； 、 换行 拆分；+ 不拆，双色属同一种表面处理）
CREATE TABLE IF NOT EXISTS `product_finishes` (
  `id`           bigint(20)   NOT NULL AUTO_INCREMENT,
  `product_id`   bigint(20)   NOT NULL,
  `finish_id`    bigint(20)   NOT NULL,
  `sort_order`   int(11)      NOT NULL DEFAULT 0,
  `source_token` varchar(100) DEFAULT NULL COMMENT '源数据原始词（如"罗马灰"），供人工复核',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_finishes_product_finish` (`product_id`, `finish_id`),
  KEY `idx_product_finishes_finish` (`finish_id`),
  CONSTRAINT `product_finishes_product_ibfk` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE,
  CONSTRAINT `product_finishes_finish_ibfk`  FOREIGN KEY (`finish_id`)  REFERENCES `surface_finishes` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品↔表面处理/颜色 多对多（多值）';

-- 产品变体 / SKU（维度 = 规格/尺寸 × 安装方式；材质/颜色留 SPU 级多对多，避免笛卡尔爆炸）
CREATE TABLE IF NOT EXISTS `product_variants` (
  `id`                  bigint(20)    NOT NULL AUTO_INCREMENT,
  `product_id`          bigint(20)    NOT NULL,
  `variant_code`        varchar(80)   DEFAULT NULL COMMENT 'SKU 编码（源数据无 → 可空，待业务确认生成规则）',
  `size_text`           varchar(200)  DEFAULT NULL COMMENT '规格原文（如 2.4M / 199*52*13MM）',
  `length_mm`           decimal(10,2) DEFAULT NULL COMMENT '长度(mm，解析值)',
  `width_mm`            decimal(10,2) DEFAULT NULL COMMENT '宽度(mm，解析值)',
  `height_mm`           decimal(10,2) DEFAULT NULL COMMENT '高度(mm，解析值)',
  `thickness_mm`        decimal(10,2) DEFAULT NULL COMMENT '厚度(mm，解析值)',
  `install_method_code` varchar(50)   DEFAULT NULL COMMENT '安装方式代码（变体维度之一）',
  `is_default`          tinyint(1)    NOT NULL DEFAULT 0 COMMENT '是否默认变体（无规格分化时的唯一变体）',
  `needs_review`        tinyint(1)    NOT NULL DEFAULT 0 COMMENT '规格解析不确定/需人工复核',
  `sort_order`          int(11)       NOT NULL DEFAULT 0,
  `version`             bigint(20)    NOT NULL DEFAULT 0 COMMENT '乐观锁版本号',
  `created_at`          datetime      NOT NULL,
  `updated_at`          datetime      DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_product_variants_product_size` (`product_id`, `size_text`),
  KEY `idx_product_variants_product` (`product_id`),
  KEY `idx_product_variants_length` (`length_mm`),
  CONSTRAINT `product_variants_product_ibfk` FOREIGN KEY (`product_id`)
    REFERENCES `products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品变体/SKU 表（维度=规格×安装方式；材质/颜色留 SPU）';

-- 复活死表 product_images：加 alt/variant/封面/溯源列。
--   ⚠️ 该表是历史遗留（Product 实体曾在 bb35dd4 删除，改用 image_paths JSON），
--   本次重新启用并作为图片落库主表（替代 products.image_path / image_paths）。
--   现有列（id/created_at/image_path/sort_order/product_id）保留不动。
ALTER TABLE `product_images`
  ADD COLUMN `alt_text`   varchar(200) DEFAULT NULL COMMENT '图片替代文本（SEO/无障碍，可空）' AFTER `image_path`,
  ADD COLUMN `is_cover`   tinyint(1)   NOT NULL DEFAULT 0 COMMENT '是否封面图',
  ADD COLUMN `source_row` int(11)      DEFAULT NULL COMMENT '源 Excel 行号（导入溯源，便于人工抽样校验）',
  ADD COLUMN `variant_id` bigint(20)   DEFAULT NULL COMMENT '关联变体（可空；空=SPU 级图）',
  ADD KEY `idx_product_images_variant` (`variant_id`),
  ADD CONSTRAINT `product_images_variant_ibfk` FOREIGN KEY (`variant_id`)
    REFERENCES `product_variants` (`id`) ON DELETE SET NULL;

-- （不改动 series / series_translations：风格系列用独立的 product_styles_translations 承载 4 属性）
