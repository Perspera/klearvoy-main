-- V19__fix_2026_duplicate_code_image.sql
--
-- 目的：修正 V18 漏掉 / 写错的那一条产品图 —— 主表**重号型号** LM.2003（表面安装拉手）。
--
-- 背景（V18 为什么会有这一处缺口）：
--   主表里 LM.2003（表面安装拉手）出现两次（数据行 88、106，两行数据不同）。products.company_code
--   有 UNIQUE 约束，故生成器把第二行落库为 LM.2003（表面安装拉手）#2（见导入报告异常清单）。
--   V18 由生成器的上传阶段建 imageUrls 映射时，键用的是**主表原始行**的 company_code：
--   两行同基码 → 共用一个键 → 后一次上传把前一次的 URL 覆盖掉。后果：
--     · product 633（LM.2003（表面安装拉手），source_row 88）被写成**数据行 106 的图**（错位）；
--     · product 651（LM.2003（表面安装拉手）#2，source_row 106）未被 V18 命中 → 仍是占位地址。
--   生成器已修（上传阶段改为按**模型产品**遍历，键与落库 company_code 一一对应）；
--   本条负责把**已执行**的 V18 造成的这两行数据向前纠正。
--
-- 为什么是新增迁移而不是改 V18：V18 已被库执行（flyway_schema_history version=18 success=1），
--   重写它 → checksum 失配 → 后端起不来（与本仓 V16→V17 同一先例）。
--
-- 幂等：两条 UPDATE 都带「仅当目标仍处于错误态」的守卫，重复执行结果一致；在「V18 已完整修正」
--   的库上两条都是 no-op。过 scripts/check-migration-idempotency.mjs（它只盯 INSERT...SELECT，
--   UPDATE 不在其列，但幂等仍是本迁移的硬要求）。
--
-- 两个 URL 的来源：该重号型号两次上传的 files 记录（business_id = LM.2003（表面安装拉手），
--   files.id 106 = 数据行 88 的图、files.id 124 = 数据行 106 的图；上传按主表行序发生）。

-- 1) 633（数据行 88）：当前被写成数据行 106 的图 → 纠正为数据行 88 自己的图
UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/e5594eb9f0654893a04ad53d19d011a8.jpeg'
 WHERE p.`company_code` = 'LM.2003（表面安装拉手）'
   AND pi.`source_row` = 88
   AND pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/928c70b94074495fbd473eded1aa45cc.jpeg';

-- 2) 651（数据行 106）：V18 未命中，仍是占位地址 → 填成数据行 106 自己的图
UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/928c70b94074495fbd473eded1aa45cc.jpeg'
 WHERE p.`company_code` = 'LM.2003（表面安装拉手）#2'
   AND pi.`source_row` = 106
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/%';
