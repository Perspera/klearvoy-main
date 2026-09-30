-- V16__import_2026_products.sql
-- 由 scripts/import-2026-products.mjs 生成（勿手改；重跑脚本覆盖）。
-- 生成时间：2026-09-30T04:35:01.768Z｜模式：--dry-run（图片 URL 为占位，不可执行）
--
-- 目的：把 2026 产品数据（209 个产品）灌入 V13/V14 新建的表结构。
-- 幂等：每条 INSERT...SELECT 均带 WHERE NOT EXISTS 守卫（过 scripts/check-migration-idempotency.mjs）。
-- 范围：products + product_translations(zh/en) + product_materials + product_finishes + product_variants + product_images。
--
-- ⚠️⚠️ 本文件是 --dry-run 草稿：product_images 的 image_path 全部是
--   https://PENDING-OSS-UPLOAD.invalid/products/2026/... 占位地址（不可解析）。
--   **执行前必须**用 `node scripts/import-2026-products.mjs --commit --token=<ADMIN JWT>` 重新生成。

-- ============================================================
-- 0) products.series_id 放宽为可空（2026 数据无结构系列信息，保留 FK）
--    理由：结构系列（1条形/2条形…）只对拉手有意义，与风格系列正交；
--    2026 数据无结构系列 → 置 NULL，不新建「其他」系列、不塞兜底 id。
--    幂等：MODIFY COLUMN 为幂等 DDL（重复执行结果一致）。
-- ============================================================
ALTER TABLE `products` MODIFY COLUMN `series_id` bigint(20) DEFAULT NULL COMMENT '系列ID（关联series表，可空）';

-- ============================================================
-- 1) 表面处理字典补录（13 规范家族之外的源词，按主分量新建 code）
-- ============================================================
INSERT IGNORE INTO `surface_finishes` (`code`, `sort_order`, `version`) VALUES
('SATIN_GUNMETAL', 101, 0),
('DARK_COFFEE', 102, 0),
('COFFEE', 103, 0),
('BRIGHT_RED', 104, 0);

INSERT INTO `surface_finish_translations` (`finish_id`, `lang`, `name`, `review_status`, `created_at`)
SELECT f.`id`, v.`lang`, v.`name`, 'reviewed', NOW()
  FROM `surface_finishes` f
  JOIN (
    SELECT 'SATIN_GUNMETAL' AS code, 'zh' AS lang, '缎面枪色' AS name
    UNION ALL SELECT 'SATIN_GUNMETAL' AS code, 'en' AS lang, 'Satin Gunmetal' AS name
    UNION ALL SELECT 'DARK_COFFEE' AS code, 'zh' AS lang, '深咖啡' AS name
    UNION ALL SELECT 'DARK_COFFEE' AS code, 'en' AS lang, 'Dark Coffee' AS name
    UNION ALL SELECT 'COFFEE' AS code, 'zh' AS lang, '咖啡' AS name
    UNION ALL SELECT 'COFFEE' AS code, 'en' AS lang, 'Coffee' AS name
    UNION ALL SELECT 'BRIGHT_RED' AS code, 'zh' AS lang, '亮红' AS name
    UNION ALL SELECT 'BRIGHT_RED' AS code, 'en' AS lang, 'Bright Red' AS name
  ) v ON v.`code` = f.`code`
 WHERE NOT EXISTS (SELECT 1 FROM `surface_finish_translations` t
                    WHERE t.`finish_id` = f.`id` AND t.`lang` = v.`lang`);

-- ============================================================
-- 1.5) 安装方式字典补录（源数据有「侧装/顶装」，既有字典 6 个 code 无对应 → 补 SM/TM）
-- ============================================================
INSERT IGNORE INTO `installation_methods` (`code`, `name`) VALUES
('SM', '侧装'),
('TM', '顶装');

INSERT INTO `installation_method_translations` (`installation_method_id`, `lang`, `name`, `review_status`, `created_at`)
SELECT im.`id`, v.`lang`, v.`name`, 'reviewed', NOW()
  FROM `installation_methods` im
  JOIN (
    SELECT 'SM' AS code, 'zh' AS lang, '侧装' AS name
    UNION ALL SELECT 'SM' AS code, 'en' AS lang, 'Side-mount' AS name
    UNION ALL SELECT 'TM' AS code, 'zh' AS lang, '顶装' AS name
    UNION ALL SELECT 'TM' AS code, 'en' AS lang, 'Top-mount' AS name
  ) v ON v.`code` = im.`code`
 WHERE NOT EXISTS (SELECT 1 FROM `installation_method_translations` t
                    WHERE t.`installation_method_id` = im.`id` AND t.`lang` = v.`lang`);

-- ============================================================
-- 2) 产品主表（209 行）
--    · installation_method：三级优先（company_code 前缀 LM/LQ/LJ/LT → 名称变体 侧装=SM/顶装=TM → 回落 LM）
--    · material 遗留兼容列取首个材质 code（空串表示源数据缺失）
--    · series_id 置 NULL（2026 数据无结构系列，见第 0 节）
-- ============================================================
INSERT INTO `products`
  (`company_code`, `sht_model`, `installation_method`, `material`, `series_id`,
   `category_id`, `style_id`, `subtype`, `status`, `creator`, `remark`, `needs_review`, `created_at`)
SELECT v.`company_code`, v.`sht_model`, v.`installation_method`, v.`material`, NULL,
       c.`id`, s.`id`, NULL, '正常', 'import-2026', NULL, v.`needs_review`, NOW()
  FROM (
    SELECT 'FI.0111' AS `company_code`, 'SHT-25067' AS `sht_model`, 'LM' AS `installation_method`, 'AL' AS `material`, 'FUNCTIONAL' AS `category_code`, NULL AS `style_code`, 1 AS `needs_review`
      UNION ALL SELECT 'FI.0112', 'SHT-25068', 'LM', 'ZA', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'LQ.2001', 'HC-13118', 'LQ', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2002', 'HC-13132', 'LQ', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2003', 'HC-13121', 'LQ', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2004', 'HC-13076', 'LQ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2005', 'HC-13119', 'LQ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2006', 'HC-13127', 'LQ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2007', 'HI-19169（25厘板）', 'LQ', 'ZN', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2008', 'HI-19109A（18厘板）', 'LQ', 'ZN', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2009', 'HC-13105', 'LQ', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2010', 'HC-13134', 'LQ', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2011', 'HC-13093', 'LQ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2012', 'HC-13144', 'LQ', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2013', 'HI-13135', 'LQ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2014', 'HC-13097', 'LQ', 'ZN', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2015', 'HC-13096', 'LQ', 'ZN', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2016', 'HC-13098', 'LQ', 'ZN', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2017', 'HC-13099', 'LQ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2018', 'HC-13133', 'LQ', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2019', 'HC-13131', 'LQ', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2020', 'HC-13075', 'LQ', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2021', 'HC-13087', 'LQ', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2022', 'HC-13030', 'LQ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LQ.2023', 'HC-13109', 'LQ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LJ.1001', 'HI-19635', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1002', 'HI-19645', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1003', 'HI-19636', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1004', 'HI-19637', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1005', 'HI-19649', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1006', 'HI-19649A', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1007', 'HI-19647', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1008', 'HI-19648', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1009', 'HI-19650', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1010', 'HI-19505', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1011', 'HI-19634', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1012', 'HI-19109', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1013', 'HI-19169', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1014', 'HI-19674(18板）', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1015', 'HI-19675(25板）', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1016', 'HI-19633', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1017', 'HI-19646', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1001', 'HI-19631', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1002', 'HI-19179', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1003', 'HI-19644', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1004', 'HI-19643', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1005', 'HI-19620', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1006', 'HI-19619', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1007', 'HI-19599', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1008', 'HI-19592', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1009', 'HI-19596', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1010', 'HI-19557', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1011', 'HI-19556', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1012', 'HI-19559', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1013', 'HI-19560', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1014', 'HI-19561', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1015', 'HI-19538', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LG.1016', 'HI-19539', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.2001', 'HI-19577A', 'LJ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LJ.2002', 'HI-19577B', 'LJ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LJ.2003', 'HI-19581', 'LJ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LJ.2004', 'HI-19580', 'LJ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LJ.2005', 'HI-19588', 'LJ', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LJ.1018', 'HI-19584', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1019', 'HI-19575', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1020', 'HI-19582', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1021', 'HI-19574', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1022', 'HI-19610', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1023', 'HI-19670', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1024', 'HI-19548', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1025', 'HI-19507', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1026', 'HI-19622', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1027', 'HI-19672', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1028', 'HI-19586', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1029', 'HI-19609', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1030', 'HI-19671', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1031', 'HI-19514', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1032', 'HI-19508', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1033', 'HI-19623', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1034', 'HI-19673', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1035', 'HI-19530', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1036', 'HI-19599', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LT.4001', 'HB-12573', 'LT', 'ZA', 'HANDLE', 'NORDIC', 0
      UNION ALL SELECT 'LT.4002', 'HB-12552', 'LT', 'ZA', 'HANDLE', 'NORDIC', 0
      UNION ALL SELECT 'LT.4003', 'HB-12566', 'LT', 'ZA', 'HANDLE', 'NORDIC', 0
      UNION ALL SELECT 'LM.2001（表面安装拉手）', 'HI-19073', 'LM', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LM.2002（表面安装拉手）', 'HI-19067', 'LM', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LM.2003（表面安装拉手）', 'HI-19629', 'LM', 'ZA', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LM.1001', 'HH-18080', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LM.1002', 'HH-18085', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LM.1003', 'HH-18011', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LM.1004', 'HH-18066', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LM.1005', 'HD-14406', 'LM', 'ZA', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LM.1006', 'HD-14407', 'LM', 'ZA', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LM.1007', 'HD-14285', 'LM', 'ZA', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LM.1008', 'HD-14459', 'LM', 'ZA', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1037', 'HI-19615', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1038', 'HI-19630', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1039', 'HI-19088', 'LJ', 'MG', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1040', 'HI-19576', 'LJ', 'MG', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LM.1009', 'HI-19186', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LJ.1041', 'HI-19641', 'LJ', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LM.1010', 'HI-19185', 'LM', 'AL', 'HANDLE', 'MODERN_MINIMAL', 0
      UNION ALL SELECT 'LM.2001（边拉手）', 'HI-19073', 'LM', 'MG', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LM.2002（边拉手）', 'HI-19067', 'LM', 'MG', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LM.2003（表面安装拉手）#2', 'HI-19629', 'LM', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LM.2004', 'HI-19151', 'LM', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LM.2005', 'HI-19640', 'LM', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LM.2006', 'HI-19145', 'LM', 'AL', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LM.2007', 'HI-19077', 'LM', 'MG', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LM.2008', 'HI-19068', 'LM', 'MG', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LJ.2006', 'HI-19501', 'LJ', 'MG', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'LJ.2007', 'HI-19070', 'LJ', 'MG', 'HANDLE', 'LIGHT_LUXURY', 0
      UNION ALL SELECT 'WA.0001', 'O-26130', 'SM', 'AL', 'LED_LIGHTING', NULL, 1
      UNION ALL SELECT 'WA.0002', 'O-26131(侧装）', 'SM', 'AL', 'LED_LIGHTING', NULL, 1
      UNION ALL SELECT 'WA.0003', 'O-26139(顶装）', 'TM', 'AL', 'LED_LIGHTING', NULL, 1
      UNION ALL SELECT 'WA.0004', 'Z-012', 'SM', 'AL', 'LED_LIGHTING', NULL, 1
      UNION ALL SELECT 'WA.0005', 'Z-013(侧装）', 'SM', 'AL', 'LED_LIGHTING', NULL, 1
      UNION ALL SELECT 'WA.0006', 'O-26117', 'SM', 'AL', 'LED_LIGHTING', NULL, 1
      UNION ALL SELECT 'WA.0007', 'O-26118(侧装）', 'SM', 'AL', 'LED_LIGHTING', NULL, 1
      UNION ALL SELECT 'WA.0008', 'O-26119(顶装）', 'TM', 'AL', 'LED_LIGHTING', NULL, 1
      UNION ALL SELECT 'LH.0001', 'O-26035', 'LM', 'ZA', 'CLOTHES_HOOK', NULL, 1
      UNION ALL SELECT 'LH.0002', 'O-26097', 'LM', 'ZA', 'CLOTHES_HOOK', NULL, 1
      UNION ALL SELECT 'LH.0003', 'O-26067', 'LM', 'ZA', 'CLOTHES_HOOK', NULL, 1
      UNION ALL SELECT 'LH.0004', 'O-26143', 'LM', 'AL', 'CLOTHES_HOOK', NULL, 1
      UNION ALL SELECT 'LH.0005', 'O-26144', 'LM', 'AL', 'CLOTHES_HOOK', NULL, 1
      UNION ALL SELECT 'WA.0009', 'Z-028', 'LM', 'AL', 'STORAGE', NULL, 1
      UNION ALL SELECT 'FI.0173', NULL, 'LM', 'AL', NULL, NULL, 1
      UNION ALL SELECT 'FI.0174', NULL, 'LM', 'AL', NULL, NULL, 1
      UNION ALL SELECT 'FI.0175', NULL, 'LM', 'AL', NULL, NULL, 1
      UNION ALL SELECT 'FI.0176', NULL, 'LM', 'AL', NULL, NULL, 1
      UNION ALL SELECT 'FI.0177', NULL, 'LM', 'AL', NULL, NULL, 1
      UNION ALL SELECT 'FI.0178', NULL, 'LM', 'AL', NULL, NULL, 1
      UNION ALL SELECT 'WA.0010', 'Z-022', 'LM', 'AL', 'STORAGE', NULL, 1
      UNION ALL SELECT 'WA.0011', 'Z-014', 'LM', 'AL', 'STORAGE', NULL, 1
      UNION ALL SELECT 'WA.0012', 'Z-037', 'LM', 'AL', 'STORAGE', NULL, 1
      UNION ALL SELECT 'FI.0113', 'M-24028', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0114', 'M-24029', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0115', 'M-24030', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0116', 'M-24031', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0117', 'Z-006', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0118', 'M-24018', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0119', 'M-24015', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0120', 'M-24021', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0121', 'M-24026', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0122', 'Z-020', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0123', 'M-24025', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0124', 'W-24026', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'LJ.1042', 'HI-19617-25', 'LJ', 'AL', 'HANDLE', NULL, 1
      UNION ALL SELECT 'FI.0136', 'O-26099-18', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0137', 'O-26098', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0138', 'Z-004-36', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0139', 'Z-004-25', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0140', 'Z-004-18', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0141', 'Z-024', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0142', 'Z-007', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0143', 'Z-008', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0144', 'Z-005', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0145', 'Z-009', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'LJ.1043', 'HI-19579', 'LJ', 'AL', 'HANDLE', NULL, 1
      UNION ALL SELECT 'LJ.1044', 'HI-19653', 'LJ', '', 'HANDLE', NULL, 1
      UNION ALL SELECT 'LJ.1045', 'HI-19618', 'LJ', '', 'HANDLE', NULL, 1
      UNION ALL SELECT 'FI.0146', 'Z-039', 'LM', '', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0147', 'Z-040', 'LM', '', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0125', 'M-08', 'LM', '', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0126', 'M-07', 'LM', '', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0127', 'M-06', 'LM', '', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0128', 'Z-016', 'LM', '', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'KI.0001', 'M-24022', 'LM', 'AL', 'KITCHEN_STORAGE', NULL, 1
      UNION ALL SELECT 'WA.0013', 'Z-041', 'LM', 'AL', 'LIVING_STORAGE', NULL, 1
      UNION ALL SELECT 'WA.0014', 'Z-032', 'LM', 'AL', 'LIVING_STORAGE', NULL, 1
      UNION ALL SELECT 'WA.0015', 'O-26098', 'LM', '', 'CLOSET_STORAGE', NULL, 1
      UNION ALL SELECT 'WA.0016', 'O-26099', 'LM', '', 'CLOSET_STORAGE', NULL, 1
      UNION ALL SELECT 'WA.0017', 'M-28042A', 'LM', 'AL', 'CLOSET_STORAGE', NULL, 1
      UNION ALL SELECT 'WA.0018', 'M-28042B', 'LM', 'AL', 'CLOSET_STORAGE', NULL, 1
      UNION ALL SELECT 'WA.0019', 'M-28042C', 'LM', 'AL', 'CLOSET_STORAGE', NULL, 1
      UNION ALL SELECT 'WA.0020', 'HI-19579', 'LM', 'MG', 'CLOSET_STORAGE', NULL, 1
      UNION ALL SELECT 'FI.0148', 'Q-147', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0149', 'Q-146', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0150', 'Q-145', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0151', 'Q-142', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0152', 'Q-144', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0153', 'Q-150', 'LM', 'PA', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0154', 'Q-149', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0155', 'Q-136', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0156', 'Q-138', 'LM', 'PA', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0157', 'Q-126', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0158', 'Q-127', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0159', 'Q-139', 'LM', 'PA', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0160', 'Q-128', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0161', 'Q-129', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0162', 'Q-131', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0163', 'Q-130', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0164', 'Q-166', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0165', 'Q-143', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0167', 'Q-163', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0168', 'Q-164', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0169', 'Q-165', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0170', 'Q-167', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0171', 'Q-168', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0172', 'Q-169', 'LM', 'AL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0129', 'GLT-003', 'LM', 'DCAL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0130', 'GLT-001', 'LM', 'DCAL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0131', 'GLT-011', 'LM', 'DCAL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0132', 'GLT-006', 'LM', 'DCAL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0133', 'GLT002', 'LM', 'DCAL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0134', 'GLT005', 'LM', 'DCAL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0135', 'GLT-012', 'LM', 'DCAL', 'FUNCTIONAL', NULL, 1
      UNION ALL SELECT 'FI.0166', 'Q-139', 'LM', '', 'FUNCTIONAL', NULL, 1
  ) v
  LEFT JOIN `product_categories` c ON c.`code` = v.`category_code`
  LEFT JOIN `product_styles`     s ON s.`code` = v.`style_code`
 WHERE NOT EXISTS (SELECT 1 FROM `products` p WHERE p.`company_code` = v.`company_code`);

-- ============================================================
-- 3) 产品名称/描述（zh）
-- ============================================================
INSERT INTO `product_translations` (`product_id`, `lang`, `name`, `description`, `review_status`, `created_at`)
SELECT p.`id`, 'zh', v.`name`, v.`description`, 'reviewed', NOW()
  FROM (
    SELECT 'FI.0111' AS `company_code`, '门板矫正器' AS `name`, NULL AS `description`
      UNION ALL SELECT 'FI.0112', '门板矫正器', NULL
      UNION ALL SELECT 'LQ.2001', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2002', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2003', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2004', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2005', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2006', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2007', '嵌入式拉手', '适配25MM门板'
      UNION ALL SELECT 'LQ.2008', '嵌入式拉手', '适配18MM门板'
      UNION ALL SELECT 'LQ.2009', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2010', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2011', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2012', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2013', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2014', '嵌入式拉手', '同页2015/2016同款'
      UNION ALL SELECT 'LQ.2015', '嵌入式拉手', '同页2014/2016同款'
      UNION ALL SELECT 'LQ.2016', '嵌入式拉手', '同页2014/2015同款'
      UNION ALL SELECT 'LQ.2017', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2018', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2019', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2020', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2021', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2022', '嵌入式拉手', NULL
      UNION ALL SELECT 'LQ.2023', '嵌入式拉手', NULL
      UNION ALL SELECT 'LJ.1001', '拉手条', NULL
      UNION ALL SELECT 'LJ.1002', '拉手条', NULL
      UNION ALL SELECT 'LJ.1003', '拉手条', NULL
      UNION ALL SELECT 'LJ.1004', '拉手条', NULL
      UNION ALL SELECT 'LJ.1005', '拉手条', NULL
      UNION ALL SELECT 'LJ.1006', '拉手条', NULL
      UNION ALL SELECT 'LJ.1007', '拉手条', NULL
      UNION ALL SELECT 'LJ.1008', '拉手条', NULL
      UNION ALL SELECT 'LJ.1009', '拉手条', NULL
      UNION ALL SELECT 'LJ.1010', '拉手条', NULL
      UNION ALL SELECT 'LJ.1011', '拉手条', NULL
      UNION ALL SELECT 'LJ.1012', '拉手条', NULL
      UNION ALL SELECT 'LJ.1013', '拉手条', NULL
      UNION ALL SELECT 'LJ.1014', '拉手条', '适配18MM板'
      UNION ALL SELECT 'LJ.1015', '拉手条', '适配25MM板'
      UNION ALL SELECT 'LJ.1016', '拉手条', NULL
      UNION ALL SELECT 'LJ.1017', '拉手条', NULL
      UNION ALL SELECT 'LG.1001', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1002', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1003', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1004', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1005', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1006', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1007', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1008', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1009', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1010', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1011', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1012', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1013', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1014', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1015', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LG.1016', '门缝嵌条', '结构图页'
      UNION ALL SELECT 'LJ.2001', '偏位拉手', '25MM板用；同页2002同款'
      UNION ALL SELECT 'LJ.2002', '偏位拉手', '25MM板用；同页2001同款'
      UNION ALL SELECT 'LJ.2003', '偏位拉手', '18MM板用；同页2004同款'
      UNION ALL SELECT 'LJ.2004', '偏位拉手', '18MM板用；同页2003同款'
      UNION ALL SELECT 'LJ.2005', '拉手', NULL
      UNION ALL SELECT 'LJ.1018', '边拉手型材', NULL
      UNION ALL SELECT 'LJ.1019', '边拉手型材', NULL
      UNION ALL SELECT 'LJ.1020', '边拉手型材', NULL
      UNION ALL SELECT 'LJ.1021', '边拉手型材', NULL
      UNION ALL SELECT 'LJ.1022', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1023', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1024', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1025', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1026', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1027', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1028', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1029', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1030', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1031', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1032', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1033', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1034', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1035', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LJ.1036', '边拉手型材', '型材截面图页'
      UNION ALL SELECT 'LT.4001', '皮革拉手', NULL
      UNION ALL SELECT 'LT.4002', '皮革拉手', NULL
      UNION ALL SELECT 'LT.4003', '皮革拉手', NULL
      UNION ALL SELECT 'LM.2001（表面安装拉手）', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.2002（表面安装拉手）', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.2003（表面安装拉手）', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.1001', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.1002', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.1003', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.1004', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.1005', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.1006', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.1007', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.1008', '表面安装拉手', NULL
      UNION ALL SELECT 'LJ.1037', '边拉手型材', NULL
      UNION ALL SELECT 'LJ.1038', '边拉手型材', NULL
      UNION ALL SELECT 'LJ.1039', '边拉手', NULL
      UNION ALL SELECT 'LJ.1040', '边拉手', NULL
      UNION ALL SELECT 'LM.1009', '表面安装拉手', NULL
      UNION ALL SELECT 'LJ.1041', '边拉手型材', NULL
      UNION ALL SELECT 'LM.1010', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.2001（边拉手）', '边拉手', NULL
      UNION ALL SELECT 'LM.2002（边拉手）', '边拉手', NULL
      UNION ALL SELECT 'LM.2003（表面安装拉手）#2', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.2004', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.2005', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.2006', '表面安装拉手', NULL
      UNION ALL SELECT 'LM.2007', '边拉手', NULL
      UNION ALL SELECT 'LM.2008', '边拉手', NULL
      UNION ALL SELECT 'LJ.2006', '边拉手', NULL
      UNION ALL SELECT 'LJ.2007', '边拉手', NULL
      UNION ALL SELECT 'WA.0001', '衣柜挂衣杆', NULL
      UNION ALL SELECT 'WA.0002', '衣柜挂衣杆', NULL
      UNION ALL SELECT 'WA.0003', '衣柜挂衣杆', NULL
      UNION ALL SELECT 'WA.0004', '衣柜挂衣杆', NULL
      UNION ALL SELECT 'WA.0005', '衣柜挂衣杆', NULL
      UNION ALL SELECT 'WA.0006', '衣柜挂衣杆', NULL
      UNION ALL SELECT 'WA.0007', '衣柜挂衣杆', NULL
      UNION ALL SELECT 'WA.0008', '衣柜挂衣杆', NULL
      UNION ALL SELECT 'LH.0001', '衣柜挂钩', NULL
      UNION ALL SELECT 'LH.0002', '衣柜挂钩', NULL
      UNION ALL SELECT 'LH.0003', '衣柜挂钩', NULL
      UNION ALL SELECT 'LH.0004', '衣柜挂钩', NULL
      UNION ALL SELECT 'LH.0005', '衣柜挂钩', NULL
      UNION ALL SELECT 'WA.0009', '墙面安装储物架', '背板由客户自备'
      UNION ALL SELECT 'FI.0173', '浮置搁板支架', '支架结构图页'
      UNION ALL SELECT 'FI.0174', '浮置搁板支架', '支架结构图页'
      UNION ALL SELECT 'FI.0175', '浮置搁板支架', '支架结构图页'
      UNION ALL SELECT 'FI.0176', '浮置搁板支架', '支架结构图页'
      UNION ALL SELECT 'FI.0177', '浮置搁板支架', '支架结构图页'
      UNION ALL SELECT 'FI.0178', '浮置搁板支架', '支架结构图页'
      UNION ALL SELECT 'WA.0010', 'LED悬浮置物架', '隐藏式安装（悬浮效果）'
      UNION ALL SELECT 'WA.0011', 'L型置物架', '遥控操作'
      UNION ALL SELECT 'WA.0012', '墙面安装储物架', NULL
      UNION ALL SELECT 'FI.0113', '酒架支架', '支架结构图页'
      UNION ALL SELECT 'FI.0114', '酒架支架', '支架结构图页'
      UNION ALL SELECT 'FI.0115', '酒架支架', '支架结构图页'
      UNION ALL SELECT 'FI.0116', '酒架支架', '支架结构图页'
      UNION ALL SELECT 'FI.0117', '酒架', NULL
      UNION ALL SELECT 'FI.0118', '酒架', NULL
      UNION ALL SELECT 'FI.0119', '酒架', NULL
      UNION ALL SELECT 'FI.0120', '酒架', NULL
      UNION ALL SELECT 'FI.0121', '酒架', NULL
      UNION ALL SELECT 'FI.0122', '酒架', '手势控制/门控开关'
      UNION ALL SELECT 'FI.0123', '酒架', NULL
      UNION ALL SELECT 'FI.0124', '酒架', NULL
      UNION ALL SELECT 'LJ.1042', '酒柜型材配件', '型材结构图页'
      UNION ALL SELECT 'FI.0136', '酒柜型材配件', '型材结构图页'
      UNION ALL SELECT 'FI.0137', '酒柜型材配件', '型材结构图页'
      UNION ALL SELECT 'FI.0138', '酒柜型材配件', '型材结构图页'
      UNION ALL SELECT 'FI.0139', '酒柜型材配件', '型材结构图页'
      UNION ALL SELECT 'FI.0140', '酒柜型材配件', '型材结构图页'
      UNION ALL SELECT 'FI.0141', '侧光灯', '侧发光灯条配件'
      UNION ALL SELECT 'FI.0142', '直射灯', '直发光灯条配件'
      UNION ALL SELECT 'FI.0143', '酒柜型材配件', '型材结构图页'
      UNION ALL SELECT 'FI.0144', '酒柜型材配件', '适配5-8MM玻璃'
      UNION ALL SELECT 'FI.0145', '酒柜型材配件', '型材结构图页'
      UNION ALL SELECT 'LJ.1043', '酒柜型材配件', '型材结构图页'
      UNION ALL SELECT 'LJ.1044', '五金结构件', '五金结构图页'
      UNION ALL SELECT 'LJ.1045', '五金结构件', '五金结构图页'
      UNION ALL SELECT 'FI.0146', '五金结构件', '五金结构图页'
      UNION ALL SELECT 'FI.0147', '五金结构件', '五金结构图页'
      UNION ALL SELECT 'FI.0125', '门板样块', '门板样块图页'
      UNION ALL SELECT 'FI.0126', '门板样块', '门板样块图页'
      UNION ALL SELECT 'FI.0127', '门板样块', '门板样块图页'
      UNION ALL SELECT 'FI.0128', '托盘', '托盘样式图页'
      UNION ALL SELECT 'KI.0001', '厨房置物单元', '手势控制/门控开关'
      UNION ALL SELECT 'WA.0013', '超薄铝板柜', NULL
      UNION ALL SELECT 'WA.0014', '超薄铝板柜', NULL
      UNION ALL SELECT 'WA.0015', '鞋架配件-板材连接件', '鞋架配件结构图页'
      UNION ALL SELECT 'WA.0016', '鞋架配件-衣杆连接件', '表面喷涂；安装方式为顶装'
      UNION ALL SELECT 'WA.0017', '鞋架配件-抽屉柜托臂', '鞋架配件结构图页'
      UNION ALL SELECT 'WA.0018', '鞋架配件-托件', '硅铝合金件'
      UNION ALL SELECT 'WA.0019', '鞋架配件-托件', '硅铝合金件'
      UNION ALL SELECT 'WA.0020', '发光踢脚线', '触摸控制/人体感应'
      UNION ALL SELECT 'FI.0148', '浮置搁板支架', '配件清单'
      UNION ALL SELECT 'FI.0149', '浮置搁板支架', '配件清单'
      UNION ALL SELECT 'FI.0150', '浮置搁板支架', '配件清单'
      UNION ALL SELECT 'FI.0151', '浮置搁板支架', '配件清单'
      UNION ALL SELECT 'FI.0152', '浮置搁板支架', '配件清单'
      UNION ALL SELECT 'FI.0153', '调平组件', '配件清单'
      UNION ALL SELECT 'FI.0154', '安装导轨', '配件清单'
      UNION ALL SELECT 'FI.0155', '挂片', '配件清单'
      UNION ALL SELECT 'FI.0156', '球头夹', '配件清单'
      UNION ALL SELECT 'FI.0157', '顶部导轨型材', '配件清单'
      UNION ALL SELECT 'FI.0158', '踢脚板型材', '配件清单'
      UNION ALL SELECT 'FI.0159', '踢脚板收紧夹', '配件清单'
      UNION ALL SELECT 'FI.0160', '连接件', '配件清单'
      UNION ALL SELECT 'FI.0161', '外转角条', '配件清单'
      UNION ALL SELECT 'FI.0162', '转角线条', '配件清单'
      UNION ALL SELECT 'FI.0163', 'T型封边条', '配件清单'
      UNION ALL SELECT 'FI.0164', '墙板收边条', '配件清单'
      UNION ALL SELECT 'FI.0165', '调平组件', '配件清单'
      UNION ALL SELECT 'FI.0167', '顶部导轨型材', '配件清单'
      UNION ALL SELECT 'FI.0168', '可调踢脚板', '配件清单'
      UNION ALL SELECT 'FI.0169', '可调踢脚板', '配件清单'
      UNION ALL SELECT 'FI.0170', '2MM型材连接件 2MM PROFILE CONNECTION', '配件清单'
      UNION ALL SELECT 'FI.0171', '5MM型材连接件 5MM PROFILE CONNECTION', '配件清单'
      UNION ALL SELECT 'FI.0172', '伸缩连接型材', '配件清单'
      UNION ALL SELECT 'FI.0129', '桌', NULL
      UNION ALL SELECT 'FI.0130', '桌', NULL
      UNION ALL SELECT 'FI.0131', '桌', NULL
      UNION ALL SELECT 'FI.0132', '桌', NULL
      UNION ALL SELECT 'FI.0133', '茶几', NULL
      UNION ALL SELECT 'FI.0134', '茶几', NULL
      UNION ALL SELECT 'FI.0135', '桌', NULL
      UNION ALL SELECT 'FI.0166', 'FI.0166', NULL
  ) v
  JOIN `products` p ON p.`company_code` = v.`company_code`
 WHERE NOT EXISTS (SELECT 1 FROM `product_translations` t WHERE t.`product_id` = p.`id` AND t.`lang` = 'zh');

-- ============================================================
-- 3) 产品名称/描述（en）
-- ============================================================
INSERT INTO `product_translations` (`product_id`, `lang`, `name`, `description`, `review_status`, `created_at`)
SELECT p.`id`, 'en', v.`name`, v.`description`, 'reviewed', NOW()
  FROM (
    SELECT 'FI.0111' AS `company_code`, 'DOOR PANEL STRAIGHTENER' AS `name`, NULL AS `description`
      UNION ALL SELECT 'FI.0112', 'DOOR PANEL STRAIGHTENER', NULL
      UNION ALL SELECT 'LQ.2001', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2002', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2003', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2004', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2005', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2006', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2007', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2008', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2009', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2010', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2011', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2012', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2013', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2014', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2015', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2016', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2017', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2018', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2019', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2020', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2021', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2022', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LQ.2023', 'INSERT HANDLE', NULL
      UNION ALL SELECT 'LJ.1001', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1002', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1003', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1004', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1005', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1006', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1007', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1008', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1009', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1010', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1011', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1012', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1013', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1014', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1015', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1016', 'PULL BAR', NULL
      UNION ALL SELECT 'LJ.1017', 'PULL BAR', NULL
      UNION ALL SELECT 'LG.1001', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1002', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1003', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1004', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1005', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1006', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1007', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1008', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1009', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1010', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1011', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1012', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1013', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1014', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1015', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LG.1016', 'GOLA PROFILE', NULL
      UNION ALL SELECT 'LJ.2001', 'OFFSET PULL SET', NULL
      UNION ALL SELECT 'LJ.2002', 'OFFSET PULL SET', NULL
      UNION ALL SELECT 'LJ.2003', 'OFFSET PULL SET', NULL
      UNION ALL SELECT 'LJ.2004', 'OFFSET PULL SET', NULL
      UNION ALL SELECT 'LJ.2005', 'HANDLE', NULL
      UNION ALL SELECT 'LJ.1018', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1019', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1020', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1021', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1022', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1023', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1024', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1025', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1026', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1027', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1028', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1029', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1030', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1031', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1032', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1033', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1034', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1035', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1036', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LT.4001', 'LEATHER PULL', NULL
      UNION ALL SELECT 'LT.4002', 'LEATHER PULL', NULL
      UNION ALL SELECT 'LT.4003', 'LEATHER PULL', NULL
      UNION ALL SELECT 'LM.2001（表面安装拉手）', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.2002（表面安装拉手）', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.2003（表面安装拉手）', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.1001', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.1002', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.1003', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.1004', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.1005', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.1006', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.1007', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.1008', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LJ.1037', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1038', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LJ.1039', 'EDGE PULL', NULL
      UNION ALL SELECT 'LJ.1040', 'EDGE PULL', NULL
      UNION ALL SELECT 'LM.1009', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LJ.1041', 'EDGE PULL PROFILE', NULL
      UNION ALL SELECT 'LM.1010', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.2001（边拉手）', 'EDGE PULL', NULL
      UNION ALL SELECT 'LM.2002（边拉手）', 'EDGE PULL', NULL
      UNION ALL SELECT 'LM.2003（表面安装拉手）#2', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.2004', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.2005', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.2006', 'SURFACE MOUNTED PULL', NULL
      UNION ALL SELECT 'LM.2007', 'EDGE PULL', NULL
      UNION ALL SELECT 'LM.2008', 'EDGE PULL', NULL
      UNION ALL SELECT 'LJ.2006', 'EDGE PULL', NULL
      UNION ALL SELECT 'LJ.2007', 'EDGE PULL', NULL
      UNION ALL SELECT 'WA.0001', 'CLOSET ROD', NULL
      UNION ALL SELECT 'WA.0002', 'CLOSET ROD', NULL
      UNION ALL SELECT 'WA.0003', 'CLOSET ROD', NULL
      UNION ALL SELECT 'WA.0004', 'CLOSET ROD', NULL
      UNION ALL SELECT 'WA.0005', 'CLOSET ROD', NULL
      UNION ALL SELECT 'WA.0006', 'CLOSET ROD', NULL
      UNION ALL SELECT 'WA.0007', 'CLOSET ROD', NULL
      UNION ALL SELECT 'WA.0008', 'CLOSET ROD', NULL
      UNION ALL SELECT 'LH.0001', 'CLOSET HOOK', NULL
      UNION ALL SELECT 'LH.0002', 'CLOSET HOOK', NULL
      UNION ALL SELECT 'LH.0003', 'CLOSET HOOK', NULL
      UNION ALL SELECT 'LH.0004', 'CLOSET HOOK', NULL
      UNION ALL SELECT 'LH.0005', 'CLOSET HOOK', NULL
      UNION ALL SELECT 'WA.0009', 'WALL MOUNTED STORAGE SHELF', NULL
      UNION ALL SELECT 'FI.0173', 'SHELF BRACKET', NULL
      UNION ALL SELECT 'FI.0174', 'SHELF BRACKET', NULL
      UNION ALL SELECT 'FI.0175', 'SHELF BRACKET', NULL
      UNION ALL SELECT 'FI.0176', 'SHELF BRACKET', NULL
      UNION ALL SELECT 'FI.0177', 'SHELF BRACKET', NULL
      UNION ALL SELECT 'FI.0178', 'SHELF BRACKET', NULL
      UNION ALL SELECT 'WA.0010', 'LED FLOATING SHELF', NULL
      UNION ALL SELECT 'WA.0011', 'WALL MOUNTED L-SHAPED SHELF', NULL
      UNION ALL SELECT 'WA.0012', 'WALL MOUNTED STORAGE SHELF', NULL
      UNION ALL SELECT 'FI.0113', 'WINE RACK BRACKET', NULL
      UNION ALL SELECT 'FI.0114', 'WINE RACK BRACKET', NULL
      UNION ALL SELECT 'FI.0115', 'WINE RACK BRACKET', NULL
      UNION ALL SELECT 'FI.0116', 'WINE RACK BRACKET', NULL
      UNION ALL SELECT 'FI.0117', 'WINE RACK', NULL
      UNION ALL SELECT 'FI.0118', 'WINE RACK', NULL
      UNION ALL SELECT 'FI.0119', 'WINE RACK', NULL
      UNION ALL SELECT 'FI.0120', 'WINE RACK', NULL
      UNION ALL SELECT 'FI.0121', 'WINE RACK', NULL
      UNION ALL SELECT 'FI.0122', 'WINE RACK', NULL
      UNION ALL SELECT 'FI.0123', 'WINE RACK', NULL
      UNION ALL SELECT 'FI.0124', 'WINE RACK', NULL
      UNION ALL SELECT 'LJ.1042', 'PROFILE FITTING', NULL
      UNION ALL SELECT 'FI.0136', 'PROFILE FITTING', NULL
      UNION ALL SELECT 'FI.0137', 'PROFILE FITTING', NULL
      UNION ALL SELECT 'FI.0138', 'PROFILE FITTING', NULL
      UNION ALL SELECT 'FI.0139', 'PROFILE FITTING', NULL
      UNION ALL SELECT 'FI.0140', 'PROFILE FITTING', NULL
      UNION ALL SELECT 'FI.0141', 'SIDELIGHT FIXTURE', NULL
      UNION ALL SELECT 'FI.0142', 'DIRECT LIGHT FIXTURE', NULL
      UNION ALL SELECT 'FI.0143', 'PROFILE FITTING', NULL
      UNION ALL SELECT 'FI.0144', 'PROFILE FITTING', NULL
      UNION ALL SELECT 'FI.0145', 'PROFILE FITTING', NULL
      UNION ALL SELECT 'LJ.1043', 'PROFILE FITTING', NULL
      UNION ALL SELECT 'LJ.1044', 'HARDWARE FITTING', NULL
      UNION ALL SELECT 'LJ.1045', 'HARDWARE FITTING', NULL
      UNION ALL SELECT 'FI.0146', 'HARDWARE FITTING', NULL
      UNION ALL SELECT 'FI.0147', 'HARDWARE FITTING', NULL
      UNION ALL SELECT 'FI.0125', 'DOOR PANEL SAMPLE', NULL
      UNION ALL SELECT 'FI.0126', 'DOOR PANEL SAMPLE', NULL
      UNION ALL SELECT 'FI.0127', 'DOOR PANEL SAMPLE', NULL
      UNION ALL SELECT 'FI.0128', 'TRAY', NULL
      UNION ALL SELECT 'KI.0001', 'KITCHEN SHELVING UNIT', NULL
      UNION ALL SELECT 'WA.0013', 'ULTA-THIN ALUMINUM PANEL CABINET', NULL
      UNION ALL SELECT 'WA.0014', 'ULTA-THIN ALUMINUM PANEL CABINET', NULL
      UNION ALL SELECT 'WA.0015', '鞋架配件-板材连接件', NULL
      UNION ALL SELECT 'WA.0016', '鞋架配件-衣杆连接件', NULL
      UNION ALL SELECT 'WA.0017', '鞋架配件-抽屉柜托臂', NULL
      UNION ALL SELECT 'WA.0018', '鞋架配件-托件', NULL
      UNION ALL SELECT 'WA.0019', '鞋架配件-托件', NULL
      UNION ALL SELECT 'WA.0020', 'LIGHTED SKIRTING BOARD', NULL
      UNION ALL SELECT 'FI.0148', 'FLOATING SHELF BRACKET', NULL
      UNION ALL SELECT 'FI.0149', 'FLOATING SHELF BRACKET', NULL
      UNION ALL SELECT 'FI.0150', 'FLOATING SHELF BRACKET', NULL
      UNION ALL SELECT 'FI.0151', 'FLOATING SHELF BRACKET', NULL
      UNION ALL SELECT 'FI.0152', 'FLOATING SHELF BRACKET', NULL
      UNION ALL SELECT 'FI.0153', 'LEVELLING COMPONENT', NULL
      UNION ALL SELECT 'FI.0154', 'MOUNTING RAIL', NULL
      UNION ALL SELECT 'FI.0155', 'HANGING TAB', NULL
      UNION ALL SELECT 'FI.0156', 'BASEBALL CLIP', NULL
      UNION ALL SELECT 'FI.0157', 'TOP PROFILE RAIL', NULL
      UNION ALL SELECT 'FI.0158', 'BASEBOARD PROFILE', NULL
      UNION ALL SELECT 'FI.0159', 'BASEBOARD TIGHTENING CLIP', NULL
      UNION ALL SELECT 'FI.0160', 'CONNECTOR', NULL
      UNION ALL SELECT 'FI.0161', 'EXTERNAL CORNER BEAD', NULL
      UNION ALL SELECT 'FI.0162', 'MOULDING CORNER', NULL
      UNION ALL SELECT 'FI.0163', 'T-MOLDING', NULL
      UNION ALL SELECT 'FI.0164', 'WALL EDGE PANEL TRIM', NULL
      UNION ALL SELECT 'FI.0165', 'LEVELLING COMPONENT', NULL
      UNION ALL SELECT 'FI.0167', 'TOP RAIL PROFILE', NULL
      UNION ALL SELECT 'FI.0168', 'ADJUSTABLE BASEBOARD', NULL
      UNION ALL SELECT 'FI.0169', 'ADJUSTABLE BASEBOARD', NULL
      UNION ALL SELECT 'FI.0170', '2MM型材连接件 2MM PROFILE CONNECTION', NULL
      UNION ALL SELECT 'FI.0171', '5MM型材连接件 5MM PROFILE CONNECTION', NULL
      UNION ALL SELECT 'FI.0172', 'CONNECTION TELESCOPING PROFILE', NULL
      UNION ALL SELECT 'FI.0129', 'TABLE', NULL
      UNION ALL SELECT 'FI.0130', 'TABLE', NULL
      UNION ALL SELECT 'FI.0131', 'TABLE', NULL
      UNION ALL SELECT 'FI.0132', 'TABLE', NULL
      UNION ALL SELECT 'FI.0133', 'COFFEE TABLE', NULL
      UNION ALL SELECT 'FI.0134', 'COFFEE TABLE', NULL
      UNION ALL SELECT 'FI.0135', 'TABLE', NULL
      UNION ALL SELECT 'FI.0166', 'FI.0166', NULL
  ) v
  JOIN `products` p ON p.`company_code` = v.`company_code`
 WHERE NOT EXISTS (SELECT 1 FROM `product_translations` t WHERE t.`product_id` = p.`id` AND t.`lang` = 'en');

-- ============================================================
-- 4) 产品 ↔ 材质 多对多
-- ============================================================
INSERT INTO `product_materials` (`product_id`, `material_id`, `sort_order`, `source_token`)
SELECT p.`id`, m.`id`, v.`sort_order`, v.`source_token`
  FROM (
    SELECT 'FI.0111' AS `company_code`, 'AL' AS `material_code`, 0 AS `sort_order`, '铝合金' AS `source_token`
      UNION ALL SELECT 'FI.0111', 'ST', 1, '钢'
      UNION ALL SELECT 'FI.0112', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'FI.0112', 'ST', 1, '钢'
      UNION ALL SELECT 'FI.0112', 'PL', 2, '塑料'
      UNION ALL SELECT 'LQ.2001', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LQ.2002', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LQ.2003', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LQ.2003', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LQ.2004', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LQ.2005', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LQ.2006', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LQ.2007', 'ZN', 0, '锌'
      UNION ALL SELECT 'LQ.2007', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LQ.2008', 'ZN', 0, '锌'
      UNION ALL SELECT 'LQ.2008', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LQ.2009', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LQ.2010', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LQ.2011', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LQ.2012', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LQ.2013', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LQ.2014', 'ZN', 0, '锌'
      UNION ALL SELECT 'LQ.2014', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LQ.2015', 'ZN', 0, '锌'
      UNION ALL SELECT 'LQ.2015', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LQ.2016', 'ZN', 0, '锌'
      UNION ALL SELECT 'LQ.2016', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LQ.2017', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LQ.2018', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LQ.2019', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LQ.2020', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LQ.2021', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LQ.2022', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LQ.2023', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1001', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1002', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1003', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1004', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1005', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1006', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1007', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1008', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1009', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1010', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1011', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1012', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1013', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1014', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1015', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1016', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1017', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1001', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1002', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1003', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1004', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1005', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1006', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1007', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1008', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1009', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1010', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1011', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1012', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1013', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1014', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1015', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LG.1016', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.2001', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.2002', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.2003', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.2004', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.2005', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1018', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1019', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1020', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1021', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1022', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1023', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1024', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1025', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1026', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1027', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1028', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1029', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1030', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1031', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1032', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1033', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1034', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1035', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1036', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LT.4001', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LT.4002', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LT.4003', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LM.2001（表面安装拉手）', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LM.2002（表面安装拉手）', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LM.2003（表面安装拉手）', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LM.1001', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LM.1002', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LM.1003', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LM.1004', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LM.1005', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LM.1006', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LM.1007', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LM.1008', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LJ.1037', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1038', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1039', 'MG', 0, '镁'
      UNION ALL SELECT 'LJ.1039', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LJ.1040', 'MG', 0, '镁'
      UNION ALL SELECT 'LJ.1040', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LM.1009', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1041', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LM.1010', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LM.2001（边拉手）', 'MG', 0, '镁'
      UNION ALL SELECT 'LM.2001（边拉手）', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LM.2002（边拉手）', 'MG', 0, '镁'
      UNION ALL SELECT 'LM.2002（边拉手）', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LM.2003（表面安装拉手）#2', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LM.2004', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LM.2005', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LM.2006', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LM.2007', 'MG', 0, '镁'
      UNION ALL SELECT 'LM.2007', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LM.2008', 'MG', 0, '镁'
      UNION ALL SELECT 'LM.2008', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LJ.2006', 'MG', 0, '镁'
      UNION ALL SELECT 'LJ.2006', 'AL', 1, '铝合金'
      UNION ALL SELECT 'LJ.2007', 'MG', 0, '镁'
      UNION ALL SELECT 'LJ.2007', 'AL', 1, '铝合金'
      UNION ALL SELECT 'WA.0001', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0002', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0003', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0004', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0005', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0006', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0007', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0008', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LH.0001', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LH.0002', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LH.0003', 'ZA', 0, '锌合金'
      UNION ALL SELECT 'LH.0004', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LH.0005', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0009', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0173', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0174', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0175', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0176', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0177', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0178', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0010', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0011', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0012', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0113', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0114', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0115', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0116', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0117', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0118', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0119', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0120', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0121', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0122', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0123', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0124', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1042', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0136', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0137', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0138', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0139', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0140', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0141', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0142', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0143', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0144', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0145', 'AL', 0, '铝合金'
      UNION ALL SELECT 'LJ.1043', 'AL', 0, '铝合金'
      UNION ALL SELECT 'KI.0001', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0013', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0014', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0017', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0018', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0019', 'AL', 0, '铝合金'
      UNION ALL SELECT 'WA.0020', 'MG', 0, '镁'
      UNION ALL SELECT 'WA.0020', 'AL', 1, '铝合金'
      UNION ALL SELECT 'FI.0148', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0149', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0150', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0151', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0152', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0153', 'PA', 0, '尼龙塑料'
      UNION ALL SELECT 'FI.0154', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0155', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0156', 'PA', 0, '尼龙塑料'
      UNION ALL SELECT 'FI.0157', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0158', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0159', 'PA', 0, '尼龙塑料'
      UNION ALL SELECT 'FI.0160', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0161', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0162', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0163', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0164', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0165', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0167', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0168', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0169', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0170', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0171', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0172', 'AL', 0, '铝合金'
      UNION ALL SELECT 'FI.0129', 'DCAL', 0, '压铸实心铝合金'
      UNION ALL SELECT 'FI.0130', 'DCAL', 0, '压铸实心铝合金'
      UNION ALL SELECT 'FI.0131', 'DCAL', 0, '压铸实心铝合金'
      UNION ALL SELECT 'FI.0132', 'DCAL', 0, '压铸实心铝合金'
      UNION ALL SELECT 'FI.0133', 'DCAL', 0, '压铸实心铝合金'
      UNION ALL SELECT 'FI.0134', 'DCAL', 0, '压铸实心铝合金'
      UNION ALL SELECT 'FI.0135', 'DCAL', 0, '压铸实心铝合金'
  ) v
  JOIN `products`  p ON p.`company_code` = v.`company_code`
  JOIN `materials` m ON m.`code` = v.`material_code`
 WHERE NOT EXISTS (SELECT 1 FROM `product_materials` pm
                    WHERE pm.`product_id` = p.`id` AND pm.`material_id` = m.`id`);

-- ============================================================
-- 5) 产品 ↔ 表面处理 多对多（source_token 记源词原词，含复合色原文）
-- ============================================================
INSERT INTO `product_finishes` (`product_id`, `finish_id`, `sort_order`, `source_token`)
SELECT p.`id`, f.`id`, v.`sort_order`, v.`source_token`
  FROM (
    SELECT 'FI.0111' AS `company_code`, 'ANTIQUE_BRONZE' AS `finish_code`, 0 AS `sort_order`, '青铜色' AS `source_token`
      UNION ALL SELECT 'FI.0111', 'WHITE', 1, '白色'
      UNION ALL SELECT 'FI.0111', 'GREY', 2, '铁灰'
      UNION ALL SELECT 'FI.0112', 'GREY', 0, '深灰'
      UNION ALL SELECT 'LQ.2001', 'GREY', 0, '罗马灰'
      UNION ALL SELECT 'LQ.2001', 'MATTE_BLACK', 1, '黑+铬'
      UNION ALL SELECT 'LQ.2002', 'GREY', 0, '罗马灰'
      UNION ALL SELECT 'LQ.2003', 'MATTE_BLACK', 0, '黑+浅棕'
      UNION ALL SELECT 'LQ.2003', 'GREY', 1, '灰'
      UNION ALL SELECT 'LQ.2003', 'GOLD', 2, '金'
      UNION ALL SELECT 'LQ.2004', 'GREY', 0, '珠光灰'
      UNION ALL SELECT 'LQ.2004', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'LQ.2005', 'GOLD', 0, '砂金+白'
      UNION ALL SELECT 'LQ.2005', 'GREY', 1, '灰'
      UNION ALL SELECT 'LQ.2006', 'GOLD', 0, '砂金+白'
      UNION ALL SELECT 'LQ.2006', 'GREY', 1, '灰'
      UNION ALL SELECT 'LQ.2007', 'GREY', 0, '灰'
      UNION ALL SELECT 'LQ.2007', 'MATTE_BLACK', 1, '黑（喷涂）'
      UNION ALL SELECT 'LQ.2008', 'GREY', 0, '灰'
      UNION ALL SELECT 'LQ.2008', 'MATTE_BLACK', 1, '黑（喷涂）'
      UNION ALL SELECT 'LQ.2009', 'GOLD', 0, '金'
      UNION ALL SELECT 'LQ.2009', 'GREY', 1, '灰'
      UNION ALL SELECT 'LQ.2010', 'GOLD', 0, '金'
      UNION ALL SELECT 'LQ.2010', 'GREY', 1, '灰'
      UNION ALL SELECT 'LQ.2010', 'DARK_COFFEE', 2, '深咖啡'
      UNION ALL SELECT 'LQ.2011', 'MATTE_BLACK', 0, '砂黑'
      UNION ALL SELECT 'LQ.2011', 'GREY', 1, '砂灰'
      UNION ALL SELECT 'LQ.2011', 'GOLD', 2, '砂金'
      UNION ALL SELECT 'LQ.2012', 'GREY', 0, '灰'
      UNION ALL SELECT 'LQ.2012', 'GOLD', 1, '金'
      UNION ALL SELECT 'LQ.2013', 'GREY', 0, '灰'
      UNION ALL SELECT 'LQ.2014', 'MATTE_BLACK', 0, '哑黑（喷涂）'
      UNION ALL SELECT 'LQ.2015', 'MATTE_BLACK', 0, '哑黑（喷涂）'
      UNION ALL SELECT 'LQ.2016', 'MATTE_BLACK', 0, '哑黑（喷涂）'
      UNION ALL SELECT 'LQ.2017', 'MATTE_BLACK', 0, '哑黑（喷涂）'
      UNION ALL SELECT 'LQ.2018', 'GREY', 0, '灰'
      UNION ALL SELECT 'LQ.2018', 'GOLD', 1, '金'
      UNION ALL SELECT 'LQ.2019', 'GREY', 0, '灰'
      UNION ALL SELECT 'LQ.2019', 'GOLD', 1, '金'
      UNION ALL SELECT 'LQ.2020', 'GREY', 0, '铁灰'
      UNION ALL SELECT 'LQ.2020', 'MATTE_BLACK', 1, '砂黑'
      UNION ALL SELECT 'LQ.2021', 'GREY', 0, '灰'
      UNION ALL SELECT 'LQ.2022', 'GREY', 0, '灰'
      UNION ALL SELECT 'LQ.2023', 'GREY', 0, '灰'
      UNION ALL SELECT 'LQ.2023', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1001', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1001', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1002', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1002', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1003', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1003', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1004', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1004', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1005', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1005', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1006', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1006', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1007', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1007', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1008', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1008', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1009', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1009', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1010', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1010', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1011', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1011', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1012', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1012', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1013', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1013', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1014', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1014', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1015', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1015', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1016', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1016', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1017', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1017', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1001', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1001', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1002', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1002', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1003', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1003', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1004', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1004', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1005', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1005', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1006', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1006', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1007', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1007', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1008', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1008', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1009', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1009', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1010', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1010', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1011', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1011', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1012', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1012', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1013', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1013', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1014', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1014', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1015', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1015', 'GOLD', 1, '金'
      UNION ALL SELECT 'LG.1016', 'GREY', 0, '灰'
      UNION ALL SELECT 'LG.1016', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.2001', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LJ.2001', 'BRUSHED_ANTIQUE_BRONZE', 1, '青铜拉丝'
      UNION ALL SELECT 'LJ.2002', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LJ.2002', 'BRUSHED_ANTIQUE_BRONZE', 1, '青铜拉丝'
      UNION ALL SELECT 'LJ.2003', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LJ.2003', 'BRUSHED_ANTIQUE_BRONZE', 1, '青铜拉丝'
      UNION ALL SELECT 'LJ.2004', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LJ.2004', 'BRUSHED_ANTIQUE_BRONZE', 1, '青铜拉丝'
      UNION ALL SELECT 'LJ.2005', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LJ.2005', 'BRUSHED_CHAMPAGNE', 1, '香槟拉丝'
      UNION ALL SELECT 'LJ.1018', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1018', 'MATTE_BLACK', 1, '黑'
      UNION ALL SELECT 'LJ.1019', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1019', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'LJ.1020', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LJ.1021', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LT.4001', 'GREY', 0, '哑灰+橙色皮革'
      UNION ALL SELECT 'LT.4001', 'GOLD', 1, '哑金+黑色皮革'
      UNION ALL SELECT 'LT.4002', 'COFFEE', 0, '咖啡+咖啡皮革'
      UNION ALL SELECT 'LT.4002', 'GOLD', 1, '哑金+橙色皮革'
      UNION ALL SELECT 'LT.4002', 'GREY', 2, '铁灰+黑色皮革'
      UNION ALL SELECT 'LT.4003', 'GREY', 0, '珠光灰+灰色皮革'
      UNION ALL SELECT 'LM.2001（表面安装拉手）', 'GOLD', 0, '珍珠金'
      UNION ALL SELECT 'LM.2002（表面安装拉手）', 'GOLD', 0, '珍珠金'
      UNION ALL SELECT 'LM.2003（表面安装拉手）', 'GOLD', 0, '珍珠金'
      UNION ALL SELECT 'LM.1001', 'ANTIQUE_BRONZE', 0, '黄铜+灰'
      UNION ALL SELECT 'LM.1002', 'BRUSHED_GOLD', 0, '拉丝金'
      UNION ALL SELECT 'LM.1003', 'BRUSHED_GOLD', 0, '拉丝金'
      UNION ALL SELECT 'LM.1004', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LM.1004', 'GOLD', 1, '亮金'
      UNION ALL SELECT 'LM.1005', 'GOLD', 0, '珍珠金'
      UNION ALL SELECT 'LM.1005', 'BRUSHED_NICKEL', 1, '哑拉丝镍'
      UNION ALL SELECT 'LM.1006', 'GREY', 0, '珍珠灰'
      UNION ALL SELECT 'LM.1006', 'BRUSHED_NICKEL', 1, '哑拉丝镍'
      UNION ALL SELECT 'LM.1007', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LM.1007', 'PEARL_NICKEL', 1, '珍珠镍'
      UNION ALL SELECT 'LM.1007', 'GOLD', 2, '珍珠金'
      UNION ALL SELECT 'LM.1008', 'BRUSHED_GOLD', 0, '拉丝金'
      UNION ALL SELECT 'LM.1008', 'BRUSHED_NICKEL', 1, '拉丝镍'
      UNION ALL SELECT 'LJ.1037', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1037', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1038', 'GREY', 0, '灰'
      UNION ALL SELECT 'LJ.1038', 'GOLD', 1, '金'
      UNION ALL SELECT 'LJ.1039', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LJ.1039', 'GOLD', 1, '哑金'
      UNION ALL SELECT 'LJ.1040', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LJ.1040', 'GOLD', 1, '哑金'
      UNION ALL SELECT 'LM.1009', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'LM.1009', 'BRUSHED_CHAMPAGNE', 1, '香槟拉丝'
      UNION ALL SELECT 'LM.1009', 'BRUSHED_BLACK', 2, '哑黑拉丝'
      UNION ALL SELECT 'LJ.1041', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'LJ.1041', 'BRUSHED_CHAMPAGNE', 1, '香槟拉丝'
      UNION ALL SELECT 'LJ.1041', 'BRUSHED_BLACK', 2, '哑黑拉丝'
      UNION ALL SELECT 'LM.1010', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'LM.1010', 'BRUSHED_CHAMPAGNE', 1, '香槟拉丝'
      UNION ALL SELECT 'LM.1010', 'BRUSHED_BLACK', 2, '哑黑拉丝'
      UNION ALL SELECT 'LM.2001（边拉手）', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LM.2001（边拉手）', 'GOLD', 1, '哑金'
      UNION ALL SELECT 'LM.2001（边拉手）', 'BRUSHED_ANTIQUE_BRONZE', 2, '青铜拉丝'
      UNION ALL SELECT 'LM.2002（边拉手）', 'BRUSHED_CHAMPAGNE', 0, '香槟拉丝'
      UNION ALL SELECT 'LM.2002（边拉手）', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'LM.2003（表面安装拉手）#2', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LM.2003（表面安装拉手）#2', 'GOLD', 1, '哑金'
      UNION ALL SELECT 'LM.2004', 'GREY', 0, '灰'
      UNION ALL SELECT 'LM.2004', 'GOLD', 1, '金'
      UNION ALL SELECT 'LM.2005', 'GOLD', 0, '金+烤白漆'
      UNION ALL SELECT 'LM.2006', 'GREY', 0, '灰'
      UNION ALL SELECT 'LM.2006', 'GOLD', 1, '金'
      UNION ALL SELECT 'LM.2007', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'LM.2007', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'LM.2007', 'GOLD', 2, '哑金'
      UNION ALL SELECT 'LM.2008', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'LM.2008', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'LM.2008', 'GOLD', 2, '哑金'
      UNION ALL SELECT 'LJ.2006', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'LJ.2006', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'LJ.2007', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LJ.2007', 'GOLD', 1, '哑金'
      UNION ALL SELECT 'WA.0001', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'WA.0001', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'WA.0002', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'WA.0002', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'WA.0003', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'WA.0003', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'WA.0004', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'WA.0004', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'WA.0005', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'WA.0005', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'WA.0006', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'WA.0006', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'WA.0006', 'SATIN_GUNMETAL', 2, '缎面枪色'
      UNION ALL SELECT 'WA.0007', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'WA.0007', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'WA.0007', 'SATIN_GUNMETAL', 2, '缎面枪色'
      UNION ALL SELECT 'WA.0008', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'WA.0008', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'WA.0008', 'SATIN_GUNMETAL', 2, '缎面枪色'
      UNION ALL SELECT 'LH.0001', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LH.0001', 'PEARL_NICKEL', 1, '珍珠镍'
      UNION ALL SELECT 'LH.0002', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LH.0002', 'CHROME', 1, '珍珠铬'
      UNION ALL SELECT 'LH.0003', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'LH.0003', 'BRUSHED_NICKEL', 1, '拉丝镍'
      UNION ALL SELECT 'LH.0004', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'LH.0004', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'LH.0005', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'LH.0005', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'WA.0009', 'GREY', 0, '粉末喷涂灰'
      UNION ALL SELECT 'WA.0009', 'MATTE_BLACK', 1, '砂黑'
      UNION ALL SELECT 'WA.0010', 'BRIGHT_RED', 0, '亮红'
      UNION ALL SELECT 'WA.0010', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'WA.0010', 'GREY', 2, '哑灰'
      UNION ALL SELECT 'WA.0011', 'ANTIQUE_BRONZE', 0, '做旧青铜纹理'
      UNION ALL SELECT 'WA.0011', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'WA.0012', 'GREY', 0, '粉末喷涂灰'
      UNION ALL SELECT 'FI.0113', 'MATTE_BLACK', 0, '黑'
      UNION ALL SELECT 'FI.0113', 'GOLD', 1, '金'
      UNION ALL SELECT 'FI.0114', 'MATTE_BLACK', 0, '黑'
      UNION ALL SELECT 'FI.0114', 'GOLD', 1, '金'
      UNION ALL SELECT 'FI.0115', 'MATTE_BLACK', 0, '黑'
      UNION ALL SELECT 'FI.0115', 'GOLD', 1, '金'
      UNION ALL SELECT 'FI.0116', 'MATTE_BLACK', 0, '黑'
      UNION ALL SELECT 'FI.0116', 'GOLD', 1, '金'
      UNION ALL SELECT 'FI.0117', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'FI.0118', 'BRUSHED_BLACK', 0, '哑黑拉丝'
      UNION ALL SELECT 'FI.0118', 'BRUSHED_ANTIQUE_BRONZE', 1, '青铜拉丝'
      UNION ALL SELECT 'FI.0119', 'BRUSHED_BLACK', 0, '哑黑拉丝'
      UNION ALL SELECT 'FI.0119', 'BRUSHED_ANTIQUE_BRONZE', 1, '青铜拉丝'
      UNION ALL SELECT 'FI.0119', 'SATIN_GUNMETAL', 2, '缎面枪色'
      UNION ALL SELECT 'FI.0120', 'ANTIQUE_BRONZE', 0, '黄铜色'
      UNION ALL SELECT 'FI.0121', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'FI.0121', 'BRUSHED_BLACK', 1, '哑黑拉丝'
      UNION ALL SELECT 'FI.0122', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'FI.0122', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'FI.0123', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'FI.0124', 'BRUSHED_ANTIQUE_BRONZE', 0, '青铜拉丝'
      UNION ALL SELECT 'KI.0001', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'WA.0013', 'BRUSHED_ANTIQUE_BRONZE', 0, '做旧青铜拉丝'
      UNION ALL SELECT 'WA.0014', 'MATTE_BLACK', 0, '哑黑'
      UNION ALL SELECT 'WA.0014', 'GREY', 1, '喷涂灰'
      UNION ALL SELECT 'WA.0020', 'ANTIQUE_BRONZE', 0, '做旧黄铜'
      UNION ALL SELECT 'WA.0020', 'MATTE_BLACK', 1, '黑'
      UNION ALL SELECT 'FI.0129', 'GREY', 0, '灰'
      UNION ALL SELECT 'FI.0129', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'FI.0130', 'GREY', 0, '灰'
      UNION ALL SELECT 'FI.0130', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'FI.0131', 'GREY', 0, '灰'
      UNION ALL SELECT 'FI.0131', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'FI.0132', 'GREY', 0, '灰'
      UNION ALL SELECT 'FI.0132', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'FI.0133', 'GREY', 0, '灰'
      UNION ALL SELECT 'FI.0133', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'FI.0134', 'GREY', 0, '灰'
      UNION ALL SELECT 'FI.0134', 'MATTE_BLACK', 1, '哑黑'
      UNION ALL SELECT 'FI.0135', 'GREY', 0, '灰'
      UNION ALL SELECT 'FI.0135', 'MATTE_BLACK', 1, '哑黑'
  ) v
  JOIN `products`        p ON p.`company_code` = v.`company_code`
  JOIN `surface_finishes` f ON f.`code` = v.`finish_code`
 WHERE NOT EXISTS (SELECT 1 FROM `product_finishes` pf
                    WHERE pf.`product_id` = p.`id` AND pf.`finish_id` = f.`id`);

-- ============================================================
-- 6) 产品变体（规格；无规格分化的产品 = 1 个 is_default 变体，size_text 为 NULL）
-- ============================================================
INSERT INTO `product_variants`
  (`product_id`, `variant_code`, `size_text`, `length_mm`, `width_mm`, `height_mm`, `thickness_mm`,
   `install_method_code`, `is_default`, `needs_review`, `sort_order`, `version`, `created_at`)
SELECT p.`id`, NULL, v.`size_text`, v.`length_mm`, v.`width_mm`, v.`height_mm`, v.`thickness_mm`,
       NULL, v.`is_default`, v.`needs_review`, v.`sort_order`, 0, NOW()
  FROM (
    SELECT 'FI.0111' AS `company_code`, '2.0M（适配1.6-2.0M门板）' AS `size_text`, 2000 AS `length_mm`, NULL AS `width_mm`, NULL AS `height_mm`, NULL AS `thickness_mm`, 0 AS `is_default`, 0 AS `needs_review`, 0 AS `sort_order`
      UNION ALL SELECT 'FI.0111', '2.4M（适配2.0-2.4M门板）', 2400, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0111', '2.8M（适配2.4-2.8M门板）', 2800, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'FI.0112', '1.9M', 1900, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0112', '2.3M', 2300, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0112', '2.7M', 2700, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LQ.2001', '199*52*13MM', 199, 52, 13, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2002', '111*72*22MM', 111, 72, 22, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2003', '190*150*42MM', 190, 150, 42, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2004', '45*45*13MM', 45, 45, 13, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2004', '112*45*14.5MM', 112, 45, 14.5, NULL, 0, 0, 1
      UNION ALL SELECT 'LQ.2004', '177*45*14.5MM', 177, 45, 14.5, NULL, 0, 0, 2
      UNION ALL SELECT 'LQ.2005', '194*100*16MM', 194, 100, 16, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2006', '194*100*16MM', 194, 100, 16, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2007', '200MM', 200, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2007', '1100MM', 1100, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LQ.2007', '3320MM', 3320, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LQ.2008', '200MM', 200, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2008', '1100MM', 1100, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LQ.2008', '3320MM', 3320, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LQ.2009', '210*32*29MM', 210, 32, 29, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2010', '160*25*14MM', 160, 25, 14, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2011', '176*31*14MM', 176, 31, 14, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2012', '126*23MM', 126, 23, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2013', '105*48*24.5MM', 105, 48, 24.5, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2014', '180*55*25MM', 180, 55, 25, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2015', '180*55*25MM', 180, 55, 25, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2016', '180*55*25MM', 180, 55, 25, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2017', '180*55*20MM', 180, 55, 20, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2018', '172*16*15MM', 172, 16, 15, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2019', '140*16*21MM', 140, 16, 21, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2020', '202*53*15MM', 202, 53, 15, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2021', '53*53*16MM', 53, 53, 16, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2021', '193*53*16MM', 193, 53, 16, NULL, 0, 0, 1
      UNION ALL SELECT 'LQ.2022', '155*45*14MM', 155, 45, 14, NULL, 0, 0, 0
      UNION ALL SELECT 'LQ.2023', '130*39*18MM', 130, 39, 18, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1001', '长度600MM', 600, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1001', '门板厚25MM', NULL, NULL, NULL, 25, 0, 0, 1
      UNION ALL SELECT 'LJ.1001', '面板厚18MM', NULL, NULL, NULL, 18, 0, 0, 2
      UNION ALL SELECT 'LJ.1002', '长度600MM', 600, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1002', '门板厚28MM', NULL, NULL, NULL, 28, 0, 0, 1
      UNION ALL SELECT 'LJ.1002', '面板厚22MM', NULL, NULL, NULL, 22, 0, 0, 2
      UNION ALL SELECT 'LJ.1003', '长度600MM', 600, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1003', '门板厚25', NULL, NULL, NULL, 25, 0, 0, 1
      UNION ALL SELECT 'LJ.1003', '门板厚28MM', NULL, NULL, NULL, 28, 0, 0, 2
      UNION ALL SELECT 'LJ.1003', '面板厚18', NULL, NULL, NULL, 18, 0, 0, 3
      UNION ALL SELECT 'LJ.1003', '面板厚22MM', NULL, NULL, NULL, 22, 0, 0, 4
      UNION ALL SELECT 'LJ.1004', '长度600MM', 600, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1004', '门板厚25', NULL, NULL, NULL, 25, 0, 0, 1
      UNION ALL SELECT 'LJ.1004', '门板厚28MM', NULL, NULL, NULL, 28, 0, 0, 2
      UNION ALL SELECT 'LJ.1004', '面板厚18', NULL, NULL, NULL, 18, 0, 0, 3
      UNION ALL SELECT 'LJ.1004', '面板厚22', NULL, NULL, NULL, 22, 0, 0, 4
      UNION ALL SELECT 'LJ.1004', '面板厚25MM', NULL, NULL, NULL, 25, 0, 0, 5
      UNION ALL SELECT 'LJ.1005', '长度600MM', 600, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1005', '门板厚25MM', NULL, NULL, NULL, 25, 0, 0, 1
      UNION ALL SELECT 'LJ.1005', '面板厚18MM', NULL, NULL, NULL, 18, 0, 0, 2
      UNION ALL SELECT 'LJ.1006', '长度600MM', 600, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1006', '门板厚25MM', NULL, NULL, NULL, 25, 0, 0, 1
      UNION ALL SELECT 'LJ.1006', '面板厚18MM', NULL, NULL, NULL, 18, 0, 0, 2
      UNION ALL SELECT 'LJ.1007', '长度232MM', 232, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1007', '门板厚28MM', NULL, NULL, NULL, 28, 0, 0, 1
      UNION ALL SELECT 'LJ.1007', '面板厚18MM', NULL, NULL, NULL, 18, 0, 0, 2
      UNION ALL SELECT 'LJ.1008', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1008', '门板厚28MM', NULL, NULL, NULL, 28, 0, 0, 1
      UNION ALL SELECT 'LJ.1008', '面板厚18MM', NULL, NULL, NULL, 18, 0, 0, 2
      UNION ALL SELECT 'LJ.1009', '长度600MM', 600, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1009', '面板厚18', NULL, NULL, NULL, 18, 0, 0, 1
      UNION ALL SELECT 'LJ.1009', '面板厚22', NULL, NULL, NULL, 22, 0, 0, 2
      UNION ALL SELECT 'LJ.1009', '面板厚25MM', NULL, NULL, NULL, 25, 0, 0, 3
      UNION ALL SELECT 'LJ.1010', '长度200', 200, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1010', '长度500', 500, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LJ.1010', '长度1000', 1000, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LJ.1010', '长度2440MM', 2440, NULL, NULL, NULL, 0, 0, 3
      UNION ALL SELECT 'LJ.1010', '面板厚18', NULL, NULL, NULL, 18, 0, 0, 4
      UNION ALL SELECT 'LJ.1010', '面板厚22', NULL, NULL, NULL, 22, 0, 0, 5
      UNION ALL SELECT 'LJ.1010', '面板厚25MM', NULL, NULL, NULL, 25, 0, 0, 6
      UNION ALL SELECT 'LJ.1011', '长度2800MM', 2800, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1011', '面板厚18', NULL, NULL, NULL, 18, 0, 0, 1
      UNION ALL SELECT 'LJ.1011', '面板厚22', NULL, NULL, NULL, 22, 0, 0, 2
      UNION ALL SELECT 'LJ.1011', '面板厚25MM', NULL, NULL, NULL, 25, 0, 0, 3
      UNION ALL SELECT 'LJ.1012', '长度200', 200, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1012', '长度1100MM', 1100, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LJ.1012', '门板厚18', NULL, NULL, NULL, 18, 0, 0, 2
      UNION ALL SELECT 'LJ.1012', '门板厚25MM', NULL, NULL, NULL, 25, 0, 0, 3
      UNION ALL SELECT 'LJ.1012', '面板厚18', NULL, NULL, NULL, 18, 0, 0, 4
      UNION ALL SELECT 'LJ.1012', '面板厚25MM', NULL, NULL, NULL, 25, 0, 0, 5
      UNION ALL SELECT 'LJ.1013', '长度200', 200, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1013', '长度1100MM', 1100, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LJ.1013', '门板厚18', NULL, NULL, NULL, 18, 0, 0, 2
      UNION ALL SELECT 'LJ.1013', '门板厚25MM', NULL, NULL, NULL, 25, 0, 0, 3
      UNION ALL SELECT 'LJ.1013', '面板厚18', NULL, NULL, NULL, 18, 0, 0, 4
      UNION ALL SELECT 'LJ.1013', '面板厚25MM', NULL, NULL, NULL, 25, 0, 0, 5
      UNION ALL SELECT 'LJ.1014', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1014', '面板厚18', NULL, NULL, NULL, 18, 0, 0, 1
      UNION ALL SELECT 'LJ.1014', '面板厚25MM', NULL, NULL, NULL, 25, 0, 0, 2
      UNION ALL SELECT 'LJ.1015', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1015', '面板厚18', NULL, NULL, NULL, 18, 0, 0, 1
      UNION ALL SELECT 'LJ.1015', '面板厚25MM', NULL, NULL, NULL, 25, 0, 0, 2
      UNION ALL SELECT 'LJ.1016', '长度2800MM', 2800, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1016', '门板厚28MM', NULL, NULL, NULL, 28, 0, 0, 1
      UNION ALL SELECT 'LJ.1016', '面板厚22MM', NULL, NULL, NULL, 22, 0, 0, 2
      UNION ALL SELECT 'LJ.1017', '长度2800MM', 2800, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1017', '门板厚25MM', NULL, NULL, NULL, 25, 0, 0, 1
      UNION ALL SELECT 'LJ.1017', '面板厚18MM', NULL, NULL, NULL, 18, 0, 0, 2
      UNION ALL SELECT 'LG.1001', '截面尺寸见图（46/65/30等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1002', '截面尺寸见图（19/16/23等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1003', '截面尺寸见图（25/61/23.7/39/100等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1004', '截面尺寸见图（25/43等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1005', '截面尺寸见图（50/7/24等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1006', '截面尺寸见图（50/17等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1007', '截面尺寸见图（100/5.6等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1008', '截面尺寸见图（17/58等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1009', '截面尺寸见图（29/19等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1010', '截面尺寸见图（73.4/35.9等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1011', '截面尺寸见图（56.3/25.9等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1012', '截面尺寸见图（26.5/18.3等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1013', '截面尺寸见图（70/43等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1014', '截面尺寸见图（50/43等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1015', '截面尺寸见图（41.9/48.4等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LG.1016', '截面尺寸见图（41.9/66.5等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.2001', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.2002', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.2003', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.2004', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.2005', '60x20.2MM', 60, 20.2, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1018', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1019', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1020', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1021', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1022', '截面宽度约48（见图）', NULL, 48, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1023', '截面宽度约48（见图）', NULL, 48, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1024', '截面宽度约47（见图）', NULL, 47, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1025', '截面宽度约56（见图）', NULL, 56, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1026', '截面宽度约63（见图）', NULL, 63, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1027', '截面宽度约40（见图）', NULL, 40, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1028', '截面宽度约29（见图）', NULL, 29, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1029', '截面宽度约19（见图）', NULL, 19, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1030', '截面宽度约24（见图）', NULL, 24, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1031', '截面宽度约17（见图）', NULL, 17, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1032', '截面宽度约26（见图）', NULL, 26, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1033', '截面宽度约23（见图）', NULL, 23, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1034', '截面宽度约17（见图）', NULL, 17, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1035', '截面宽度约11（见图）', NULL, 11, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1036', '截面宽度约16（见图）', NULL, 16, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LT.4001', '184*59*20.5MM', 184, 59, 20.5, NULL, 0, 0, 0
      UNION ALL SELECT 'LT.4002', '176*56*17.5MM', 176, 56, 17.5, NULL, 0, 0, 0
      UNION ALL SELECT 'LT.4003', '128/148MM', 128, 148, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.2001（表面安装拉手）', '96/140MM', 96, 140, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.2002（表面安装拉手）', '36/59MM', 36, 59, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.2003（表面安装拉手）', '52/113MM', 52, 113, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.1001', '旋钮96/120MM', 96, 120, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.1001', '160/190MM', 160, 190, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.1001', '256/400MM', 256, 400, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LM.1002', '旋钮/40MM', 40, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.1002', '96/150MM', 96, 150, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.1002', '160/250MM', 160, 250, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LM.1003', '96/150MM', 96, 150, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.1003', '128/200MM', 128, 200, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.1004', '128/158MM', 128, 158, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.1004', '850/1100MM', 850, 1100, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.1005', '96/120MM', 96, 120, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.1005', '128/136MM', 128, 136, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.1005', '192/198MM', 192, 198, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LM.1006', '96/160MM', 96, 160, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.1006', '128/195MM', 128, 195, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.1006', '192/265MM', 192, 265, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LM.1007', '64/78MM', 64, 78, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.1007', '128/148MM', 128, 148, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.1007', '192/218MM', 192, 218, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LM.1008', '160/174MM', 160, 174, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1037', '长度可定制', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1038', '长度可定制', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1039', '3孔/1000MM', 1000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1039', '128/150MM', 128, 150, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LJ.1040', '3孔/1000MM', 1000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1040', '128/150MM', 128, 150, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.1009', '160/200MM', 160, 200, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.1009', '4孔/1100MM', 1100, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LJ.1041', '128/150MM', 128, 150, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1041', '4孔/1000MM', 1000, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.1010', '128/160MM', 128, 160, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.1010', '3孔/1000MM', 1000, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.2001（边拉手）', '9孔/2800MM', 2800, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.2001（边拉手）', '8孔/2500MM', 2500, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.2001（边拉手）', '4孔/1100MM', 1100, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LM.2001（边拉手）', '128/160MM', 128, 160, NULL, NULL, 0, 0, 3
      UNION ALL SELECT 'LM.2002（边拉手）', '4孔/1100MM', 1100, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.2002（边拉手）', '224/256MM', 224, 256, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.2003（表面安装拉手）#2', '128/160MM', 128, 160, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.2003（表面安装拉手）#2', '3孔/1000MM', 1000, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.2004', '96/120MM', 96, 120, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.2004', '224/280MM', 224, 280, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.2004', '4孔/1100MM', 1100, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LM.2005', '96/120MM', 96, 120, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.2005', '3孔/1000MM', 1000, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.2006', '128/160MM', 128, 160, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.2006', '3孔/1000MM', 1000, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.2007', '9孔/2800MM', 2800, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.2007', '8孔/2500MM', 2500, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.2007', '4孔/1100MM', 1100, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LM.2007', '96/148MM', 96, 148, NULL, NULL, 0, 0, 3
      UNION ALL SELECT 'LM.2008', '9孔/2800MM', 2800, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LM.2008', '8孔/2500MM', 2500, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LM.2008', '4孔/1100MM', 1100, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LM.2008', '96/148MM', 96, 148, NULL, NULL, 0, 0, 3
      UNION ALL SELECT 'LJ.2006', '2800MM', 2800, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.2006', '2500MM', 2500, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LJ.2006', '1000MM', 1000, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LJ.2006', '400MM', 400, NULL, NULL, NULL, 0, 0, 3
      UNION ALL SELECT 'LJ.2007', '2800MM', 2800, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.2007', '2500MM', 2500, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LJ.2007', '1000MM', 1000, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'LJ.2007', '400MM', 400, NULL, NULL, NULL, 0, 0, 3
      UNION ALL SELECT 'WA.0001', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0001', '托座95*40*54MM', NULL, 95, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'WA.0002', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0002', '托座95*40*54MM', NULL, 95, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'WA.0003', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0003', '托座95*40*54MM', NULL, 95, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'WA.0004', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0005', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0006', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0007', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0008', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LH.0001', '79/90MM', 79, 90, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LH.0002', '35/60MM', 35, 60, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LH.0003', '33/46MM', 33, 46, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LH.0004', '18*35MM', 18, 35, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LH.0005', '18*35MM', 18, 35, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0009', '600MM', 600, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0009', '900MM', 900, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'WA.0009', '1200MM', 1200, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'WA.0009', '电源DC/12V外置驱动', 12, NULL, NULL, NULL, 0, 0, 3
      UNION ALL SELECT 'FI.0173', '尺寸见图（3.4/80等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0174', '尺寸见图（30*3等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0175', '尺寸见图（25等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0176', '尺寸见图（9*32/18*18/6.5等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0177', '尺寸见图（7.8/9*32/80等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0178', '尺寸见图（95*30/50等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0010', 'H1855xL330xW210MM（仅标准尺寸）', 330, 210, 1855, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0010', 'DC/12V外置驱动+触摸开关', 12, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'WA.0011', '600MM', 600, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0011', '900MM', 900, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'WA.0011', '1200MM', 1200, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'WA.0011', 'DC/12V内置驱动', 12, NULL, NULL, NULL, 0, 0, 3
      UNION ALL SELECT 'WA.0012', '600MM', 600, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0012', '900MM', 900, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'WA.0012', '1200MM', 1200, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'WA.0012', 'DC/12V外置驱动', 12, NULL, NULL, NULL, 0, 0, 3
      UNION ALL SELECT 'FI.0113', '尺寸见图（50/3/300等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0114', '尺寸见图（40/740等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0115', '尺寸见图（112/20/15等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0116', '尺寸见图（300/740等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0117', '564x290MM', 564, 290, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0117', '864x290MM（长度可定制）', 864, 290, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0118', '400x290MM', 400, 290, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0118', '500x290MM', 500, 290, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0119', '100x500MM', 100, 500, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0119', '100x600MM', 100, 600, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0119', '100x700MM', 100, 700, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'FI.0119', '100x800MM', 100, 800, NULL, NULL, 0, 0, 3
      UNION ALL SELECT 'FI.0120', '320x87MM', 320, 87, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0121', '100x300MM', 100, 300, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0122', '564x330MM', 564, 330, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0122', '864x330MM（尺寸可定制）', 864, 330, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0122', 'DC/12V外置驱动', 12, NULL, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'FI.0123', '270x105MM', 270, 105, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0124', '564x60MM', 564, 60, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0124', '864x60MM（尺寸可定制）', 864, 60, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'LJ.1042', '尺寸见图（60/14等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0136', '尺寸见图（60/14/18等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0137', '尺寸见图（60/4.7等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0138', '尺寸见图（48.3/36/17.57等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0139', '尺寸见图（38.5/25/13.47等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0140', '尺寸见图（29/11.6/18等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0141', '尺寸见图（17.4/10.8/20等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0142', '尺寸见图（10/20/9.21等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0143', '尺寸见图（27.52/16.61/6.01等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0144', '尺寸见图（11.3/5-8厘玻璃等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0145', '尺寸见图（24.3/28.3等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1043', '尺寸见图（29.5/99.5等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1044', '见图', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'LJ.1045', '见图', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0146', '见图', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0147', '见图', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0125', '见图', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0126', '见图', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0127', '见图', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0128', '见图', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'KI.0001', 'DC/12V外置驱动', 12, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0013', '长宽可定制，高＜3850MM，深350MM（标准）', NULL, 350, 3850, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0013', '背板5MM', NULL, NULL, NULL, 5, 0, 0, 1
      UNION ALL SELECT 'WA.0014', '长宽可定制，高＜3850MM，深270MM（标准）', NULL, 270, 3850, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0014', '背板5MM（客户自备）', NULL, NULL, NULL, 5, 0, 0, 1
      UNION ALL SELECT 'WA.0015', '适配板材厚度18MM（见图）', NULL, NULL, NULL, 18, 0, 0, 0
      UNION ALL SELECT 'WA.0016', '尺寸见图（60等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0017', '尺寸见图（25等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0018', '尺寸见图（48.2等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0019', '尺寸见图（52.8等）', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0020', '长度3000MM', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'WA.0020', 'DC/12V外置驱动', 12, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0148', '适配板厚8MM', NULL, NULL, NULL, 8, 0, 0, 0
      UNION ALL SELECT 'FI.0148', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0149', '适配板厚18MM', NULL, NULL, NULL, 18, 0, 0, 0
      UNION ALL SELECT 'FI.0149', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0150', '适配板厚25MM', NULL, NULL, NULL, 25, 0, 0, 0
      UNION ALL SELECT 'FI.0150', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0151', '适配板厚52MM', NULL, NULL, NULL, 52, 0, 0, 0
      UNION ALL SELECT 'FI.0151', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0152', '适配板厚25MM（倾斜款）', NULL, NULL, NULL, 25, 0, 0, 0
      UNION ALL SELECT 'FI.0152', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0153', '单位PCS', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0154', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0155', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0156', '单位PCS', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0157', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0158', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0159', '单位PCS', NULL, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0160', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0161', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0162', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0163', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0164', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0165', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0167', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0168', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0169', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0170', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0171', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0172', '单位3M', 3000, NULL, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0129', '搁架730x550x1400MM', 730, 550, 1400, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0130', '730x900x900MM', 730, 900, 900, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0130', '730x900x1800MM', 730, 900, 1800, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0130', '730x900x2400MM', 730, 900, 2400, NULL, 0, 0, 2
      UNION ALL SELECT 'FI.0131', '搁架H730xØ680x680MM', NULL, 680, 680, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0132', '730x900x900MM', 730, 900, 900, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0132', '730x900x1800MM', 730, 900, 1800, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0132', '730x900x2400MM', 730, 900, 2400, NULL, 0, 0, 2
      UNION ALL SELECT 'FI.0133', 'H282xL650xW650MM', 650, 650, 282, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0133', 'H282xL800xW800MM', 800, 800, 282, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0133', 'H282xL1300xW650MM', 1300, 650, 282, NULL, 0, 0, 2
      UNION ALL SELECT 'FI.0134', 'H480xØ650x650MM', NULL, 650, 650, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0134', 'H480xØ800x800MM', NULL, 800, 800, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0134', 'H480xØ1300x650MM', NULL, 1300, 650, NULL, 0, 0, 2
      UNION ALL SELECT 'FI.0135', '1000x2000MM', 1000, 2000, NULL, NULL, 0, 0, 0
      UNION ALL SELECT 'FI.0135', '1000x2200MM', 1000, 2200, NULL, NULL, 0, 0, 1
      UNION ALL SELECT 'FI.0135', '1000x2400MM', 1000, 2400, NULL, NULL, 0, 0, 2
      UNION ALL SELECT 'FI.0135', '1200x2600MM', 1200, 2600, NULL, NULL, 0, 0, 3
      UNION ALL SELECT 'FI.0135', '1200x3000MM', 1200, 3000, NULL, NULL, 0, 0, 4
      UNION ALL SELECT 'FI.0166', NULL, NULL, NULL, NULL, NULL, 0, 1, 0
  ) v
  JOIN `products` p ON p.`company_code` = v.`company_code`
 WHERE NOT EXISTS (SELECT 1 FROM `product_variants` pv
                    WHERE pv.`product_id` = p.`id` AND pv.`size_text` <=> v.`size_text`);

-- ============================================================
-- 7) 产品图片（SPU 级；is_cover=1，source_row 溯源）
-- ============================================================
INSERT INTO `product_images` (`product_id`, `image_path`, `alt_text`, `is_cover`, `sort_order`, `source_row`, `variant_id`, `created_at`)
SELECT p.`id`, v.`image_path`, v.`alt_text`, 1, 0, v.`source_row`, NULL, NOW()
  FROM (
    SELECT 'FI.0111' AS `company_code`, 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0111/1.jpeg' AS `image_path`, '门板矫正器' AS `alt_text`, 1 AS `source_row`
      UNION ALL SELECT 'FI.0112', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0112/2.jpeg', '门板矫正器', 2
      UNION ALL SELECT 'LQ.2001', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2001/3.jpeg', '嵌入式拉手', 3
      UNION ALL SELECT 'LQ.2002', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2002/4.jpeg', '嵌入式拉手', 4
      UNION ALL SELECT 'LQ.2003', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2003/5.jpeg', '嵌入式拉手', 5
      UNION ALL SELECT 'LQ.2004', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2004/6.jpeg', '嵌入式拉手', 6
      UNION ALL SELECT 'LQ.2005', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2005/7.jpeg', '嵌入式拉手', 7
      UNION ALL SELECT 'LQ.2006', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2006/8.jpeg', '嵌入式拉手', 8
      UNION ALL SELECT 'LQ.2007', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2007/9.jpeg', '嵌入式拉手', 9
      UNION ALL SELECT 'LQ.2008', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2008/10.jpeg', '嵌入式拉手', 10
      UNION ALL SELECT 'LQ.2009', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2009/11.jpeg', '嵌入式拉手', 11
      UNION ALL SELECT 'LQ.2010', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2010/12.jpeg', '嵌入式拉手', 12
      UNION ALL SELECT 'LQ.2011', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2011/13.jpeg', '嵌入式拉手', 13
      UNION ALL SELECT 'LQ.2012', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2012/14.jpeg', '嵌入式拉手', 14
      UNION ALL SELECT 'LQ.2013', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2013/15.jpeg', '嵌入式拉手', 15
      UNION ALL SELECT 'LQ.2014', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2014/16.jpeg', '嵌入式拉手', 16
      UNION ALL SELECT 'LQ.2015', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2015/17.jpeg', '嵌入式拉手', 17
      UNION ALL SELECT 'LQ.2016', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2016/18.jpeg', '嵌入式拉手', 18
      UNION ALL SELECT 'LQ.2017', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2017/19.jpeg', '嵌入式拉手', 19
      UNION ALL SELECT 'LQ.2018', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2018/20.jpeg', '嵌入式拉手', 20
      UNION ALL SELECT 'LQ.2019', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2019/21.jpeg', '嵌入式拉手', 21
      UNION ALL SELECT 'LQ.2020', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2020/22.jpeg', '嵌入式拉手', 22
      UNION ALL SELECT 'LQ.2021', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2021/23.jpeg', '嵌入式拉手', 23
      UNION ALL SELECT 'LQ.2022', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2022/24.jpeg', '嵌入式拉手', 24
      UNION ALL SELECT 'LQ.2023', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LQ.2023/25.jpeg', '嵌入式拉手', 25
      UNION ALL SELECT 'LJ.1001', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1001/26.jpeg', '拉手条', 26
      UNION ALL SELECT 'LJ.1002', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1002/27.jpeg', '拉手条', 27
      UNION ALL SELECT 'LJ.1003', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1003/28.jpeg', '拉手条', 28
      UNION ALL SELECT 'LJ.1004', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1004/29.jpeg', '拉手条', 29
      UNION ALL SELECT 'LJ.1005', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1005/30.jpeg', '拉手条', 30
      UNION ALL SELECT 'LJ.1006', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1006/31.jpeg', '拉手条', 31
      UNION ALL SELECT 'LJ.1007', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1007/32.jpeg', '拉手条', 32
      UNION ALL SELECT 'LJ.1008', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1008/33.jpeg', '拉手条', 33
      UNION ALL SELECT 'LJ.1009', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1009/34.jpeg', '拉手条', 34
      UNION ALL SELECT 'LJ.1010', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1010/35.jpeg', '拉手条', 35
      UNION ALL SELECT 'LJ.1011', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1011/36.jpeg', '拉手条', 36
      UNION ALL SELECT 'LJ.1012', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1012/37.jpeg', '拉手条', 37
      UNION ALL SELECT 'LJ.1013', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1013/38.jpeg', '拉手条', 38
      UNION ALL SELECT 'LJ.1014', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1014/39.jpeg', '拉手条', 39
      UNION ALL SELECT 'LJ.1015', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1015/40.jpeg', '拉手条', 40
      UNION ALL SELECT 'LJ.1016', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1016/41.jpeg', '拉手条', 41
      UNION ALL SELECT 'LJ.1017', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1017/42.jpeg', '拉手条', 42
      UNION ALL SELECT 'LG.1001', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1001/43.jpeg', '门缝嵌条', 43
      UNION ALL SELECT 'LG.1002', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1002/44.jpeg', '门缝嵌条', 44
      UNION ALL SELECT 'LG.1003', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1003/45.jpeg', '门缝嵌条', 45
      UNION ALL SELECT 'LG.1004', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1004/46.jpeg', '门缝嵌条', 46
      UNION ALL SELECT 'LG.1005', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1005/47.jpeg', '门缝嵌条', 47
      UNION ALL SELECT 'LG.1006', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1006/48.jpeg', '门缝嵌条', 48
      UNION ALL SELECT 'LG.1007', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1007/49.jpeg', '门缝嵌条', 49
      UNION ALL SELECT 'LG.1008', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1008/50.jpeg', '门缝嵌条', 50
      UNION ALL SELECT 'LG.1009', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1009/51.jpeg', '门缝嵌条', 51
      UNION ALL SELECT 'LG.1010', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1010/52.jpeg', '门缝嵌条', 52
      UNION ALL SELECT 'LG.1011', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1011/53.jpeg', '门缝嵌条', 53
      UNION ALL SELECT 'LG.1012', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1012/54.jpeg', '门缝嵌条', 54
      UNION ALL SELECT 'LG.1013', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1013/55.jpeg', '门缝嵌条', 55
      UNION ALL SELECT 'LG.1014', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1014/56.jpeg', '门缝嵌条', 56
      UNION ALL SELECT 'LG.1015', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1015/57.jpeg', '门缝嵌条', 57
      UNION ALL SELECT 'LG.1016', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LG.1016/58.jpeg', '门缝嵌条', 58
      UNION ALL SELECT 'LJ.2001', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.2001/59.jpeg', '偏位拉手', 59
      UNION ALL SELECT 'LJ.2002', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.2002/60.jpeg', '偏位拉手', 60
      UNION ALL SELECT 'LJ.2003', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.2003/61.jpeg', '偏位拉手', 61
      UNION ALL SELECT 'LJ.2004', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.2004/62.jpeg', '偏位拉手', 62
      UNION ALL SELECT 'LJ.2005', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.2005/63.jpeg', '拉手', 63
      UNION ALL SELECT 'LJ.1018', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1018/64.jpeg', '边拉手型材', 64
      UNION ALL SELECT 'LJ.1019', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1019/65.jpeg', '边拉手型材', 65
      UNION ALL SELECT 'LJ.1020', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1020/66.jpeg', '边拉手型材', 66
      UNION ALL SELECT 'LJ.1021', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1021/67.jpeg', '边拉手型材', 67
      UNION ALL SELECT 'LJ.1022', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1022/68.jpeg', '边拉手型材', 68
      UNION ALL SELECT 'LJ.1023', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1023/69.jpeg', '边拉手型材', 69
      UNION ALL SELECT 'LJ.1024', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1024/70.jpeg', '边拉手型材', 70
      UNION ALL SELECT 'LJ.1025', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1025/71.jpeg', '边拉手型材', 71
      UNION ALL SELECT 'LJ.1026', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1026/72.jpeg', '边拉手型材', 72
      UNION ALL SELECT 'LJ.1027', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1027/73.jpeg', '边拉手型材', 73
      UNION ALL SELECT 'LJ.1028', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1028/74.jpeg', '边拉手型材', 74
      UNION ALL SELECT 'LJ.1029', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1029/75.jpeg', '边拉手型材', 75
      UNION ALL SELECT 'LJ.1030', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1030/76.jpeg', '边拉手型材', 76
      UNION ALL SELECT 'LJ.1031', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1031/77.jpeg', '边拉手型材', 77
      UNION ALL SELECT 'LJ.1032', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1032/78.jpeg', '边拉手型材', 78
      UNION ALL SELECT 'LJ.1033', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1033/79.jpeg', '边拉手型材', 79
      UNION ALL SELECT 'LJ.1034', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1034/80.jpeg', '边拉手型材', 80
      UNION ALL SELECT 'LJ.1035', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1035/81.jpeg', '边拉手型材', 81
      UNION ALL SELECT 'LJ.1036', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1036/82.jpeg', '边拉手型材', 82
      UNION ALL SELECT 'LT.4001', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LT.4001/83.jpeg', '皮革拉手', 83
      UNION ALL SELECT 'LT.4002', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LT.4002/84.jpeg', '皮革拉手', 84
      UNION ALL SELECT 'LT.4003', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LT.4003/85.jpeg', '皮革拉手', 85
      UNION ALL SELECT 'LM.2001（表面安装拉手）', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.2001（表面安装拉手）/86.jpeg', '表面安装拉手', 86
      UNION ALL SELECT 'LM.2002（表面安装拉手）', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.2002（表面安装拉手）/87.jpeg', '表面安装拉手', 87
      UNION ALL SELECT 'LM.2003（表面安装拉手）', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.2003（表面安装拉手）/88.jpeg', '表面安装拉手', 88
      UNION ALL SELECT 'LM.1001', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.1001/89.jpeg', '表面安装拉手', 89
      UNION ALL SELECT 'LM.1002', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.1002/90.jpeg', '表面安装拉手', 90
      UNION ALL SELECT 'LM.1003', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.1003/91.jpeg', '表面安装拉手', 91
      UNION ALL SELECT 'LM.1004', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.1004/92.jpeg', '表面安装拉手', 92
      UNION ALL SELECT 'LM.1005', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.1005/93.jpeg', '表面安装拉手', 93
      UNION ALL SELECT 'LM.1006', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.1006/94.jpeg', '表面安装拉手', 94
      UNION ALL SELECT 'LM.1007', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.1007/95.jpeg', '表面安装拉手', 95
      UNION ALL SELECT 'LM.1008', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.1008/96.jpeg', '表面安装拉手', 96
      UNION ALL SELECT 'LJ.1037', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1037/97.jpeg', '边拉手型材', 97
      UNION ALL SELECT 'LJ.1038', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1038/98.jpeg', '边拉手型材', 98
      UNION ALL SELECT 'LJ.1039', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1039/99.jpeg', '边拉手', 99
      UNION ALL SELECT 'LJ.1040', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1040/100.jpeg', '边拉手', 100
      UNION ALL SELECT 'LM.1009', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.1009/101.jpeg', '表面安装拉手', 101
      UNION ALL SELECT 'LJ.1041', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1041/102.jpeg', '边拉手型材', 102
      UNION ALL SELECT 'LM.1010', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.1010/103.jpeg', '表面安装拉手', 103
      UNION ALL SELECT 'LM.2001（边拉手）', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.2001（边拉手）/104.jpeg', '边拉手', 104
      UNION ALL SELECT 'LM.2002（边拉手）', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.2002（边拉手）/105.jpeg', '边拉手', 105
      UNION ALL SELECT 'LM.2003（表面安装拉手）#2', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.2003（表面安装拉手）#2/106.jpeg', '表面安装拉手', 106
      UNION ALL SELECT 'LM.2004', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.2004/107.jpeg', '表面安装拉手', 107
      UNION ALL SELECT 'LM.2005', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.2005/108.jpeg', '表面安装拉手', 108
      UNION ALL SELECT 'LM.2006', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.2006/109.jpeg', '表面安装拉手', 109
      UNION ALL SELECT 'LM.2007', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.2007/110.jpeg', '边拉手', 110
      UNION ALL SELECT 'LM.2008', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LM.2008/111.jpeg', '边拉手', 111
      UNION ALL SELECT 'LJ.2006', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.2006/112.jpeg', '边拉手', 112
      UNION ALL SELECT 'LJ.2007', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.2007/113.jpeg', '边拉手', 113
      UNION ALL SELECT 'WA.0001', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0001/114.jpeg', '衣柜挂衣杆', 114
      UNION ALL SELECT 'WA.0002', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0002/115.jpeg', '衣柜挂衣杆', 115
      UNION ALL SELECT 'WA.0003', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0003/116.jpeg', '衣柜挂衣杆', 116
      UNION ALL SELECT 'WA.0004', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0004/117.jpeg', '衣柜挂衣杆', 117
      UNION ALL SELECT 'WA.0005', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0005/118.jpeg', '衣柜挂衣杆', 118
      UNION ALL SELECT 'WA.0006', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0006/119.jpeg', '衣柜挂衣杆', 119
      UNION ALL SELECT 'WA.0007', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0007/120.jpeg', '衣柜挂衣杆', 120
      UNION ALL SELECT 'WA.0008', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0008/121.jpeg', '衣柜挂衣杆', 121
      UNION ALL SELECT 'LH.0001', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LH.0001/122.jpeg', '衣柜挂钩', 122
      UNION ALL SELECT 'LH.0002', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LH.0002/123.jpeg', '衣柜挂钩', 123
      UNION ALL SELECT 'LH.0003', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LH.0003/124.jpeg', '衣柜挂钩', 124
      UNION ALL SELECT 'LH.0004', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LH.0004/125.jpeg', '衣柜挂钩', 125
      UNION ALL SELECT 'LH.0005', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LH.0005/126.jpeg', '衣柜挂钩', 126
      UNION ALL SELECT 'WA.0009', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0009/127.jpeg', '墙面安装储物架', 127
      UNION ALL SELECT 'FI.0173', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0173/128.jpeg', '浮置搁板支架', 128
      UNION ALL SELECT 'FI.0174', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0174/129.jpeg', '浮置搁板支架', 129
      UNION ALL SELECT 'FI.0175', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0175/130.jpeg', '浮置搁板支架', 130
      UNION ALL SELECT 'FI.0176', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0176/131.jpeg', '浮置搁板支架', 131
      UNION ALL SELECT 'FI.0177', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0177/132.jpeg', '浮置搁板支架', 132
      UNION ALL SELECT 'FI.0178', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0178/133.jpeg', '浮置搁板支架', 133
      UNION ALL SELECT 'WA.0010', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0010/134.jpeg', 'LED悬浮置物架', 134
      UNION ALL SELECT 'WA.0011', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0011/135.jpeg', 'L型置物架', 135
      UNION ALL SELECT 'WA.0012', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0012/136.jpeg', '墙面安装储物架', 136
      UNION ALL SELECT 'FI.0113', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0113/137.jpeg', '酒架支架', 137
      UNION ALL SELECT 'FI.0114', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0114/138.jpeg', '酒架支架', 138
      UNION ALL SELECT 'FI.0115', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0115/139.jpeg', '酒架支架', 139
      UNION ALL SELECT 'FI.0116', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0116/140.jpeg', '酒架支架', 140
      UNION ALL SELECT 'FI.0117', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0117/141.jpeg', '酒架', 141
      UNION ALL SELECT 'FI.0118', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0118/142.jpeg', '酒架', 142
      UNION ALL SELECT 'FI.0119', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0119/143.jpeg', '酒架', 143
      UNION ALL SELECT 'FI.0120', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0120/144.jpeg', '酒架', 144
      UNION ALL SELECT 'FI.0121', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0121/145.jpeg', '酒架', 145
      UNION ALL SELECT 'FI.0122', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0122/146.jpeg', '酒架', 146
      UNION ALL SELECT 'FI.0123', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0123/147.jpeg', '酒架', 147
      UNION ALL SELECT 'FI.0124', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0124/148.jpeg', '酒架', 148
      UNION ALL SELECT 'LJ.1042', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1042/149.jpeg', '酒柜型材配件', 149
      UNION ALL SELECT 'FI.0136', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0136/150.jpeg', '酒柜型材配件', 150
      UNION ALL SELECT 'FI.0137', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0137/151.jpeg', '酒柜型材配件', 151
      UNION ALL SELECT 'FI.0138', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0138/152.jpeg', '酒柜型材配件', 152
      UNION ALL SELECT 'FI.0139', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0139/153.jpeg', '酒柜型材配件', 153
      UNION ALL SELECT 'FI.0140', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0140/154.jpeg', '酒柜型材配件', 154
      UNION ALL SELECT 'FI.0141', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0141/155.jpeg', '侧光灯', 155
      UNION ALL SELECT 'FI.0142', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0142/156.jpeg', '直射灯', 156
      UNION ALL SELECT 'FI.0143', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0143/157.jpeg', '酒柜型材配件', 157
      UNION ALL SELECT 'FI.0144', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0144/158.jpeg', '酒柜型材配件', 158
      UNION ALL SELECT 'FI.0145', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0145/159.jpeg', '酒柜型材配件', 159
      UNION ALL SELECT 'LJ.1043', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1043/160.jpeg', '酒柜型材配件', 160
      UNION ALL SELECT 'LJ.1044', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1044/161.jpeg', '五金结构件', 161
      UNION ALL SELECT 'LJ.1045', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/LJ.1045/162.jpeg', '五金结构件', 162
      UNION ALL SELECT 'FI.0146', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0146/163.jpeg', '五金结构件', 163
      UNION ALL SELECT 'FI.0147', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0147/164.jpeg', '五金结构件', 164
      UNION ALL SELECT 'FI.0125', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0125/165.jpeg', '门板样块', 165
      UNION ALL SELECT 'FI.0126', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0126/166.jpeg', '门板样块', 166
      UNION ALL SELECT 'FI.0127', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0127/167.jpeg', '门板样块', 167
      UNION ALL SELECT 'FI.0128', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0128/168.jpeg', '托盘', 168
      UNION ALL SELECT 'KI.0001', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/KI.0001/169.jpeg', '厨房置物单元', 169
      UNION ALL SELECT 'WA.0013', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0013/170.jpeg', '超薄铝板柜', 170
      UNION ALL SELECT 'WA.0014', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0014/171.jpeg', '超薄铝板柜', 171
      UNION ALL SELECT 'WA.0015', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0015/172.jpeg', '鞋架配件-板材连接件', 172
      UNION ALL SELECT 'WA.0016', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0016/173.jpeg', '鞋架配件-衣杆连接件', 173
      UNION ALL SELECT 'WA.0017', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0017/174.jpeg', '鞋架配件-抽屉柜托臂', 174
      UNION ALL SELECT 'WA.0018', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0018/175.jpeg', '鞋架配件-托件', 175
      UNION ALL SELECT 'WA.0019', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0019/176.jpeg', '鞋架配件-托件', 176
      UNION ALL SELECT 'WA.0020', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/WA.0020/177.jpeg', '发光踢脚线', 177
      UNION ALL SELECT 'FI.0148', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0148/178.jpeg', '浮置搁板支架', 178
      UNION ALL SELECT 'FI.0149', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0149/179.jpeg', '浮置搁板支架', 179
      UNION ALL SELECT 'FI.0150', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0150/180.jpeg', '浮置搁板支架', 180
      UNION ALL SELECT 'FI.0151', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0151/181.jpeg', '浮置搁板支架', 181
      UNION ALL SELECT 'FI.0152', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0152/182.jpeg', '浮置搁板支架', 182
      UNION ALL SELECT 'FI.0153', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0153/183.jpeg', '调平组件', 183
      UNION ALL SELECT 'FI.0154', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0154/184.jpeg', '安装导轨', 184
      UNION ALL SELECT 'FI.0155', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0155/185.jpeg', '挂片', 185
      UNION ALL SELECT 'FI.0156', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0156/186.jpeg', '球头夹', 186
      UNION ALL SELECT 'FI.0157', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0157/187.jpeg', '顶部导轨型材', 187
      UNION ALL SELECT 'FI.0158', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0158/188.jpeg', '踢脚板型材', 188
      UNION ALL SELECT 'FI.0159', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0159/189.jpeg', '踢脚板收紧夹', 189
      UNION ALL SELECT 'FI.0160', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0160/190.jpeg', '连接件', 190
      UNION ALL SELECT 'FI.0161', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0161/191.jpeg', '外转角条', 191
      UNION ALL SELECT 'FI.0162', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0162/192.jpeg', '转角线条', 192
      UNION ALL SELECT 'FI.0163', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0163/193.jpeg', 'T型封边条', 193
      UNION ALL SELECT 'FI.0164', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0164/194.jpeg', '墙板收边条', 194
      UNION ALL SELECT 'FI.0165', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0165/195.jpeg', '调平组件', 195
      UNION ALL SELECT 'FI.0167', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0167/196.jpeg', '顶部导轨型材', 196
      UNION ALL SELECT 'FI.0168', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0168/197.jpeg', '可调踢脚板', 197
      UNION ALL SELECT 'FI.0169', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0169/198.jpeg', '可调踢脚板', 198
      UNION ALL SELECT 'FI.0170', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0170/199.jpeg', '2MM型材连接件 2MM PROFILE CONNECTION', 199
      UNION ALL SELECT 'FI.0171', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0171/200.jpeg', '5MM型材连接件 5MM PROFILE CONNECTION', 200
      UNION ALL SELECT 'FI.0172', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0172/201.jpeg', '伸缩连接型材', 201
      UNION ALL SELECT 'FI.0129', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0129/202.jpeg', '桌', 202
      UNION ALL SELECT 'FI.0130', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0130/203.jpeg', '桌', 203
      UNION ALL SELECT 'FI.0131', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0131/204.jpeg', '桌', 204
      UNION ALL SELECT 'FI.0132', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0132/205.jpeg', '桌', 205
      UNION ALL SELECT 'FI.0133', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0133/206.jpeg', '茶几', 206
      UNION ALL SELECT 'FI.0134', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0134/207.jpeg', '茶几', 207
      UNION ALL SELECT 'FI.0135', 'https://PENDING-OSS-UPLOAD.invalid/products/2026/FI.0135/208.jpeg', '桌', 208
  ) v
  JOIN `products` p ON p.`company_code` = v.`company_code`
 WHERE NOT EXISTS (SELECT 1 FROM `product_images` pi
                    WHERE pi.`product_id` = p.`id` AND pi.`image_path` = v.`image_path`);

-- 回滚：本迁移为追加导入（insert-only）+ 一处可空放宽。回滚需先删关系与译文，再删产品，例如：
--   DELETE FROM product_images WHERE product_id IN (SELECT id FROM products WHERE creator='import-2026');
--   （product_translations/product_materials/product_finishes/product_variants 有 ON DELETE CASCADE，随产品删除）
--   DELETE FROM products WHERE creator='import-2026';
-- 注意：新建的 surface_finishes code（见第 1 节）回滚时按需 DELETE；series_id 可空放宽一般无需回滚。
