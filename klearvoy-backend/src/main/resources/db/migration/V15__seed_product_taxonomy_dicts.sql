-- V15__seed_product_taxonomy_dicts.sql
-- 目的：为 V13/V14 新建的字典表灌种子数据 —— 8 个产品类目、8 个风格系列（含 4 个营销属性）、
--   表面处理/颜色字典；并给材质/安装方式补多语言内容（zh/en）。
--
-- 数据来源：docs/handbook/尚宏堂&克莱 目录型号对应 V2.xlsx（Sheet1）
--   · 类目：A 列去重（拉手/功能五金/衣柜收纳/衣钩/收纳五金/LED照明五金/客厅收纳/厨房收纳）
--   · 风格系列 + 4 属性：K–P 列（K=系列号 L=系列名称 M=风格关键词 N=目标客户 O=价格定位 P=设计特征）
--   · 表面处理：K/L 列的「表面处理汇集」字母代号旁挂表（B/D/G/L/N/T/W/TB/CB/BB/GB/DB/NB）
--
-- ⚠️ **必须排除**系列旁挂表里的两行非系列项（主理人 2026-09-30 实测）：
--   · K10 = 9  → L10 = 预留/未来（占位行，非风格）
--   · K12 = 字母代号 → L12 = 表面处理汇集（**另一张旁挂表的表头混入**，非风格）
--   本脚本按**显式 8 个 code** 灌入，从根上不会引入这两行（loud：列全 code 供人工核对）。
--
-- 幂等：字典主表用 `INSERT IGNORE`（code 唯一键兜底，纯 VALUES 插入可重入）；
--   翻译表用 `INSERT ... SELECT ... WHERE NOT EXISTS`（(fk_id, lang) 唯一键，半途失败重跑不撞键）。
--   —— 翻译表必须按 code join 回主表拿 id，故不能写纯 VALUES；已按门禁要求带 NOT EXISTS 守卫。
-- 回滚：DELETE 不做——字典即业务基础数据，回滚无意义（与 V4 同口径）。

-- ============================================================
-- 1) 产品类目（8 个）
-- ============================================================
INSERT IGNORE INTO `product_categories` (`code`, `sort_order`, `version`) VALUES
('HANDLE', 1, 0),
('FUNCTIONAL', 2, 0),
('CLOSET_STORAGE', 3, 0),
('CLOTHES_HOOK', 4, 0),
('STORAGE', 5, 0),
('LED_LIGHTING', 6, 0),
('LIVING_STORAGE', 7, 0),
('KITCHEN_STORAGE', 8, 0);

INSERT INTO `product_category_translations` (`category_id`, `lang`, `name`, `review_status`, `created_at`)
SELECT c.id, v.lang, v.name, 'reviewed', NOW()
  FROM `product_categories` c
  JOIN (
    SELECT 'HANDLE' AS code, 'zh' AS lang, '拉手' AS name
    UNION ALL SELECT 'HANDLE', 'en', 'Handles'
    UNION ALL SELECT 'FUNCTIONAL', 'zh', '功能五金'
    UNION ALL SELECT 'FUNCTIONAL', 'en', 'Functional Hardware'
    UNION ALL SELECT 'CLOSET_STORAGE', 'zh', '衣柜收纳'
    UNION ALL SELECT 'CLOSET_STORAGE', 'en', 'Closet Storage'
    UNION ALL SELECT 'CLOTHES_HOOK', 'zh', '衣钩'
    UNION ALL SELECT 'CLOTHES_HOOK', 'en', 'Clothes Hooks'
    UNION ALL SELECT 'STORAGE', 'zh', '收纳五金'
    UNION ALL SELECT 'STORAGE', 'en', 'Storage Hardware'
    UNION ALL SELECT 'LED_LIGHTING', 'zh', 'LED照明五金'
    UNION ALL SELECT 'LED_LIGHTING', 'en', 'LED Lighting Hardware'
    UNION ALL SELECT 'LIVING_STORAGE', 'zh', '客厅收纳'
    UNION ALL SELECT 'LIVING_STORAGE', 'en', 'Living Room Storage'
    UNION ALL SELECT 'KITCHEN_STORAGE', 'zh', '厨房收纳'
    UNION ALL SELECT 'KITCHEN_STORAGE', 'en', 'Kitchen Storage'
  ) v ON v.code = c.code
 WHERE NOT EXISTS (SELECT 1 FROM `product_category_translations` t
                    WHERE t.category_id = c.id AND t.lang = v.lang);

-- ============================================================
-- 2) 风格系列（8 个）+ 4 个营销属性
-- ============================================================
INSERT IGNORE INTO `product_styles` (`code`, `sort_order`, `version`) VALUES
('MODERN_MINIMAL', 1, 0),
('LIGHT_LUXURY', 2, 0),
('INDUSTRIAL', 3, 0),
('NORDIC', 4, 0),
('CLASSIC_RETRO', 5, 0),
('KIDS', 6, 0),
('FUNCTIONAL_SPECIAL', 7, 0),
('ENGINEERING_CUSTOM', 8, 0);

-- zh 行：名称 + 4 属性（来自对应表 K–P 列）；en 行：仅名称（源数据无英文，4 属性留空待运营补）。
INSERT INTO `product_styles_translations`
  (`style_id`, `lang`, `name`, `style_keywords`, `target_customers`, `price_positioning`, `design_features`, `review_status`, `created_at`)
SELECT s.id, v.lang, v.name, v.style_keywords, v.target_customers, v.price_positioning, v.design_features, 'reviewed', NOW()
  FROM `product_styles` s
  JOIN (
    SELECT 'MODERN_MINIMAL' AS code, 'zh' AS lang, '现代简约' AS name,
           '极简、直线条、功能主义' AS style_keywords, '全屋定制、公寓项目' AS target_customers,
           '中端' AS price_positioning, '无装饰，几何造型' AS design_features
    UNION ALL SELECT 'MODERN_MINIMAL', 'en', 'Modern Minimal', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'LIGHT_LUXURY', 'zh', '轻奢高端',
           '精致、金属质感、细节', '高端定制、别墅', '中高端', '纤薄、倒角、PVD金'
    UNION ALL SELECT 'LIGHT_LUXURY', 'en', 'Light Luxury', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'INDUSTRIAL', 'zh', '工业风',
           '粗犷、做旧、黑色系', '商业空间、LOFT', '中端', '厚重、铆钉、做旧'
    UNION ALL SELECT 'INDUSTRIAL', 'en', 'Industrial', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'NORDIC', 'zh', '北欧自然',
           '温暖、木质、皮革、柔和', '年轻消费、公寓', '中端', '圆润、混搭材质'
    UNION ALL SELECT 'NORDIC', 'en', 'Nordic Natural', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'CLASSIC_RETRO', 'zh', '古典复古',
           '雕花、曲线、古铜、奢华', '古典家具、酒店', '高端', '复杂造型、做旧'
    UNION ALL SELECT 'CLASSIC_RETRO', 'en', 'Classic Retro', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'KIDS', 'zh', '儿童/趣味',
           '彩色、安全、动物造型', '儿童房、教育空间', '低端', '圆角、鲜艳色彩'
    UNION ALL SELECT 'KIDS', 'en', 'Kids & Fun', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'FUNCTIONAL_SPECIAL', 'zh', '功能特殊',
           '折叠、旋转、伸缩、隐形', '特殊场景、设备', '中高端', '机械结构、隐藏式'
    UNION ALL SELECT 'FUNCTIONAL_SPECIAL', 'en', 'Functional Special', NULL, NULL, NULL, NULL
    UNION ALL SELECT 'ENGINEERING_CUSTOM', 'zh', '工程定制',
           '大宗、标准化、成本导向', '房地产、批量工程', '低端', '简单、耐用、低价'
    UNION ALL SELECT 'ENGINEERING_CUSTOM', 'en', 'Engineering Custom', NULL, NULL, NULL, NULL
  ) v ON v.code = s.code
 WHERE NOT EXISTS (SELECT 1 FROM `product_styles_translations` t
                    WHERE t.style_id = s.id AND t.lang = v.lang);

-- ============================================================
-- 3) 表面处理 / 颜色字典（13 个，来自「表面处理汇集」旁挂表）
-- ============================================================
INSERT IGNORE INTO `surface_finishes` (`code`, `sort_order`, `version`) VALUES
('MATTE_BLACK', 1, 0),
('GOLD', 2, 0),
('GREY', 3, 0),
('CHROME', 4, 0),
('PEARL_NICKEL', 5, 0),
('ANTIQUE_BRONZE', 6, 0),
('WHITE', 7, 0),
('BRUSHED_ANTIQUE_BRONZE', 8, 0),
('BRUSHED_CHAMPAGNE', 9, 0),
('BRUSHED_BLACK', 10, 0),
('BRUSHED_IRON_GREY', 11, 0),
('BRUSHED_GOLD', 12, 0),
('BRUSHED_NICKEL', 13, 0);

-- zh 名称取源表「表面处理汇集」原文（含同义色名，便于运营核对）；en 为规范英文名。
INSERT INTO `surface_finish_translations` (`finish_id`, `lang`, `name`, `review_status`, `created_at`)
SELECT f.id, v.lang, v.name, 'reviewed', NOW()
  FROM `surface_finishes` f
  JOIN (
    SELECT 'MATTE_BLACK' AS code, 'zh' AS lang, '黑色/哑黑/砂黑' AS name
    UNION ALL SELECT 'MATTE_BLACK', 'en', 'Black'
    UNION ALL SELECT 'GOLD', 'zh', '金色/砂金/英伦金/哑金/亮金/珍珠金'
    UNION ALL SELECT 'GOLD', 'en', 'Gold'
    UNION ALL SELECT 'GREY', 'zh', '灰色/哑灰/喷粉灰/深灰/浅灰/铁灰/砂灰/高级灰/英伦灰/罗马灰/绅士灰/米兰灰/香槟灰/珍珠灰'
    UNION ALL SELECT 'GREY', 'en', 'Grey'
    UNION ALL SELECT 'CHROME', 'zh', '亮铬/珍珠铬'
    UNION ALL SELECT 'CHROME', 'en', 'Chrome'
    UNION ALL SELECT 'PEARL_NICKEL', 'zh', '珍珠镍'
    UNION ALL SELECT 'PEARL_NICKEL', 'en', 'Pearl Nickel'
    UNION ALL SELECT 'ANTIQUE_BRONZE', 'zh', '古铜/砂古铜'
    UNION ALL SELECT 'ANTIQUE_BRONZE', 'en', 'Antique Bronze'
    UNION ALL SELECT 'WHITE', 'zh', '白色/烤漆白'
    UNION ALL SELECT 'WHITE', 'en', 'White'
    UNION ALL SELECT 'BRUSHED_ANTIQUE_BRONZE', 'zh', '古铜拉丝'
    UNION ALL SELECT 'BRUSHED_ANTIQUE_BRONZE', 'en', 'Brushed Antique Bronze'
    UNION ALL SELECT 'BRUSHED_CHAMPAGNE', 'zh', '香槟拉丝'
    UNION ALL SELECT 'BRUSHED_CHAMPAGNE', 'en', 'Brushed Champagne'
    UNION ALL SELECT 'BRUSHED_BLACK', 'zh', '黑色拉丝/哑黑拉丝'
    UNION ALL SELECT 'BRUSHED_BLACK', 'en', 'Brushed Black'
    UNION ALL SELECT 'BRUSHED_IRON_GREY', 'zh', '铁灰拉丝'
    UNION ALL SELECT 'BRUSHED_IRON_GREY', 'en', 'Brushed Iron Grey'
    UNION ALL SELECT 'BRUSHED_GOLD', 'zh', '拉丝金/铜拉丝'
    UNION ALL SELECT 'BRUSHED_GOLD', 'en', 'Brushed Gold'
    UNION ALL SELECT 'BRUSHED_NICKEL', 'zh', '拉丝镍/哑拉丝镍'
    UNION ALL SELECT 'BRUSHED_NICKEL', 'en', 'Brushed Nickel'
  ) v ON v.code = f.code
 WHERE NOT EXISTS (SELECT 1 FROM `surface_finish_translations` t
                    WHERE t.finish_id = f.id AND t.lang = v.lang);

-- ============================================================
-- 4) 材质字典补 code（源数据出现的新材质词；1:1 建 code，不合并同义词）
-- ============================================================
-- 现有 6 个 code（ZA/SS/AL/BR/PL/WO）由 V4 灌入，此处只补 2026 数据新出现的词。
-- ⚠️ code 约定：2–4 位大写 ASCII 缩写（沿用 V4 风格）；T02 导入脚本的「源词 → code」映射表
--   （docs/design/material-code-mapping.md）须与本表一致。
INSERT IGNORE INTO `materials` (`code`, `name`) VALUES
('ST',   '钢'),
('ZN',   '锌'),
('MG',   '镁'),
('PA',   '尼龙塑料'),
('DCAL', '压铸实心铝合金'),
('MGAL', '镁铝合金'),
('FE',   '铁');

-- 材质多语言：现有 6 + 新增 7，各 zh/en。
INSERT INTO `material_translations` (`material_id`, `lang`, `name`, `review_status`, `created_at`)
SELECT m.id, v.lang, v.name, 'reviewed', NOW()
  FROM `materials` m
  JOIN (
    SELECT 'ZA' AS code, 'zh' AS lang, '锌合金' AS name
    UNION ALL SELECT 'ZA', 'en', 'Zinc Alloy'
    UNION ALL SELECT 'SS', 'zh', '不锈钢'
    UNION ALL SELECT 'SS', 'en', 'Stainless Steel'
    UNION ALL SELECT 'AL', 'zh', '铝合金'
    UNION ALL SELECT 'AL', 'en', 'Aluminum'
    UNION ALL SELECT 'BR', 'zh', '黄铜'
    UNION ALL SELECT 'BR', 'en', 'Brass'
    UNION ALL SELECT 'PL', 'zh', '塑料'
    UNION ALL SELECT 'PL', 'en', 'Plastic'
    UNION ALL SELECT 'WO', 'zh', '实木'
    UNION ALL SELECT 'WO', 'en', 'Solid Wood'
    UNION ALL SELECT 'ST', 'zh', '钢'
    UNION ALL SELECT 'ST', 'en', 'Steel'
    UNION ALL SELECT 'ZN', 'zh', '锌'
    UNION ALL SELECT 'ZN', 'en', 'Zinc'
    UNION ALL SELECT 'MG', 'zh', '镁'
    UNION ALL SELECT 'MG', 'en', 'Magnesium'
    UNION ALL SELECT 'PA', 'zh', '尼龙塑料'
    UNION ALL SELECT 'PA', 'en', 'Nylon Plastic'
    UNION ALL SELECT 'DCAL', 'zh', '压铸实心铝合金'
    UNION ALL SELECT 'DCAL', 'en', 'Die-cast Solid Aluminum'
    UNION ALL SELECT 'MGAL', 'zh', '镁铝合金'
    UNION ALL SELECT 'MGAL', 'en', 'Magnesium-Aluminum Alloy'
    UNION ALL SELECT 'FE', 'zh', '铁'
    UNION ALL SELECT 'FE', 'en', 'Iron'
  ) v ON v.code = m.code
 WHERE NOT EXISTS (SELECT 1 FROM `material_translations` t
                    WHERE t.material_id = m.id AND t.lang = v.lang);

-- ============================================================
-- 5) 安装方式多语言（现有 6 个 code，V4 灌入）
-- ============================================================
INSERT INTO `installation_method_translations` (`installation_method_id`, `lang`, `name`, `review_status`, `created_at`)
SELECT im.id, v.lang, v.name, 'reviewed', NOW()
  FROM `installation_methods` im
  JOIN (
    SELECT 'LM' AS code, 'zh' AS lang, '螺钉安装' AS name
    UNION ALL SELECT 'LM', 'en', 'Screw Mounting'
    UNION ALL SELECT 'LQ', 'zh', '粘接安装'
    UNION ALL SELECT 'LQ', 'en', 'Adhesive Mounting'
    UNION ALL SELECT 'ZA', 'zh', '自攻螺丝安装'
    UNION ALL SELECT 'ZA', 'en', 'Self-tapping Screw Mounting'
    UNION ALL SELECT 'LJ', 'zh', '铆钉安装'
    UNION ALL SELECT 'LJ', 'en', 'Rivet Mounting'
    UNION ALL SELECT 'LT', 'zh', '卡扣安装'
    UNION ALL SELECT 'LT', 'en', 'Clip-on Mounting'
    UNION ALL SELECT 'WL', 'zh', '无孔安装'
    UNION ALL SELECT 'WL', 'en', 'No-drill Mounting'
  ) v ON v.code = im.code
 WHERE NOT EXISTS (SELECT 1 FROM `installation_method_translations` t
                    WHERE t.installation_method_id = im.id AND t.lang = v.lang);
