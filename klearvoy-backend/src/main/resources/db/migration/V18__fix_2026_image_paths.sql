-- V18__fix_2026_image_paths.sql
-- 由 scripts/import-2026-products.mjs --commit 生成（勿手改；重跑脚本覆盖）。
-- 生成时间：2026-10-04T02:00:52.042Z｜模式：--commit（图片已上传 OSS）
--
-- 背景：V16__import_2026_products.sql 是生成器的 --dry-run 草稿被误执行进库，
--   product_images.image_path 落的是占位地址 https://PENDING-OSS-UPLOAD.invalid/products/2026/...（前端 100% 裂图）。
-- 为什么是新增迁移而不是改 V16：V16 已被已迁移的库执行，重写它 → checksum 失配 →
--   Flyway 校验失败 → 后端起不来。故 V16 冻结，真实 URL 由本迁移向前修复。
-- 做法：把仍是占位地址的行 UPDATE 成真实 OSS URL（一型号一条；导入时每产品 1 张封面图）。
-- 幂等：WHERE 只命中 image_path 仍以占位前缀开头的行；重复执行不再改动。

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/ffb92f7d2aac40729e67f0197c69e801.jpeg'
 WHERE p.`company_code` = 'FI.0111'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/3edf51cd837c4de782acb71c6e48d9a3.jpeg'
 WHERE p.`company_code` = 'FI.0112'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/4861f7773b154d779ea68653cd01d915.jpeg'
 WHERE p.`company_code` = 'LQ.2001'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/6b0fe72f02ad4e8bad43d9853d684282.jpeg'
 WHERE p.`company_code` = 'LQ.2002'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/1ad8e14430e74daba25f2e28a4421c3a.jpeg'
 WHERE p.`company_code` = 'LQ.2003'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/cc44f7c4d1da4693be8f1846ae9026ff.jpeg'
 WHERE p.`company_code` = 'LQ.2004'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/91e23523177a4eb5a9b796e5c94e7543.jpeg'
 WHERE p.`company_code` = 'LQ.2005'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/9b68e2eb70854bc6b4fa21d2221dd2cc.jpeg'
 WHERE p.`company_code` = 'LQ.2006'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/2ec7ef8d6b364b5d9e465938401d25b4.jpeg'
 WHERE p.`company_code` = 'LQ.2007'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c153c0b4c5064e66af4b02331e244e8b.jpeg'
 WHERE p.`company_code` = 'LQ.2008'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/458b77ea029c40e7b35cc69884d6e368.jpeg'
 WHERE p.`company_code` = 'LQ.2009'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c5576c2ec2ef4fbe8d20b0c24e93fc0e.jpeg'
 WHERE p.`company_code` = 'LQ.2010'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/48857abc8c284dea97a02f769b840936.jpeg'
 WHERE p.`company_code` = 'LQ.2011'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/1dd8d665eb894d169a106041cb4e2ec5.jpeg'
 WHERE p.`company_code` = 'LQ.2012'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/3bd4e41c2a3c43b79c82620111d44baa.jpeg'
 WHERE p.`company_code` = 'LQ.2013'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/052d857f6507422396ecdf056bece047.jpeg'
 WHERE p.`company_code` = 'LQ.2014'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/d74954b2007440ad97ca2fb091b5dd93.jpeg'
 WHERE p.`company_code` = 'LQ.2015'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/4c7d1e3a507f447d9b392ccd3e57b437.jpeg'
 WHERE p.`company_code` = 'LQ.2016'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/bc3c6d50c07844e686830ec530a489dc.jpeg'
 WHERE p.`company_code` = 'LQ.2017'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/9807a40163be42edb4e62f6d66e7e9d9.jpeg'
 WHERE p.`company_code` = 'LQ.2018'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/b14c7b566a5f492a939f5ebbf09eea0c.jpeg'
 WHERE p.`company_code` = 'LQ.2019'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/6fdec22b13054d57b337300b19a52f1a.jpeg'
 WHERE p.`company_code` = 'LQ.2020'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/99dde12af08a4a57994f93912157cb79.jpeg'
 WHERE p.`company_code` = 'LQ.2021'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/12178bf6e8df47a98232523384bc323c.jpeg'
 WHERE p.`company_code` = 'LQ.2022'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/d307fa6abbc84c268448821b663b6670.jpeg'
 WHERE p.`company_code` = 'LQ.2023'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/99c1d8d4284447aba27f9ae1d8247614.jpeg'
 WHERE p.`company_code` = 'LJ.1001'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/7e959fba92ad400cb20b0f36db4dcb63.jpeg'
 WHERE p.`company_code` = 'LJ.1002'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/31bbd5e53358420996a215b81fff8610.jpeg'
 WHERE p.`company_code` = 'LJ.1003'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/41d8d30af8094e8cb10dcdccd710dd3d.jpeg'
 WHERE p.`company_code` = 'LJ.1004'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/23dbd3b3f2524b3a830f95fb69eab2b9.jpeg'
 WHERE p.`company_code` = 'LJ.1005'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/57c5562413664850a7f4a4a6b1c54117.jpeg'
 WHERE p.`company_code` = 'LJ.1006'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/7c31a48430ad463bb1c2545f072441a1.jpeg'
 WHERE p.`company_code` = 'LJ.1007'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/b5c967c847624f09a8f272337a0358af.jpeg'
 WHERE p.`company_code` = 'LJ.1008'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/3587bf5efb174e20bfb294b74829fa03.jpeg'
 WHERE p.`company_code` = 'LJ.1009'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/efe9db83d8ba4d9faa3960051ccd55af.jpeg'
 WHERE p.`company_code` = 'LJ.1010'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/a17934a4ccb3427b8866a19248294ccd.jpeg'
 WHERE p.`company_code` = 'LJ.1011'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/590d77104682444aa5f2a34e6a4cdf16.jpeg'
 WHERE p.`company_code` = 'LJ.1012'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/78981d04def04243a5ba6b75783af6f8.jpeg'
 WHERE p.`company_code` = 'LJ.1013'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/6aa08ffc90ab4fdc9ead957951fcb894.jpeg'
 WHERE p.`company_code` = 'LJ.1014'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/918048fc4bea47d59036ced1a32b954f.jpeg'
 WHERE p.`company_code` = 'LJ.1015'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/f5a1bbbdba4f415aaf0a896c3dbe606a.jpeg'
 WHERE p.`company_code` = 'LJ.1016'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/5ad3613842824633bd2bc3f6ffcec359.jpeg'
 WHERE p.`company_code` = 'LJ.1017'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c9e110c1260d41a994a8f9f674c73156.jpeg'
 WHERE p.`company_code` = 'LG.1001'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/a73bb02a2a1043bfa54dcfa3fac5bd08.jpeg'
 WHERE p.`company_code` = 'LG.1002'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c7dd41231d30458c8f70fef54b831960.jpeg'
 WHERE p.`company_code` = 'LG.1003'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/dbe0b910a1d74f2ebf69a984523f4628.jpeg'
 WHERE p.`company_code` = 'LG.1004'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/ffe8b0eabd2a40688a54329992e73f99.jpeg'
 WHERE p.`company_code` = 'LG.1005'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/274e305453af46379bb1f4c5175836bf.jpeg'
 WHERE p.`company_code` = 'LG.1006'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/8e30faf5c80448529869f0e9b52e9545.jpeg'
 WHERE p.`company_code` = 'LG.1007'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/d431c2e3ee864f8b949b9cc9cebb8d32.jpeg'
 WHERE p.`company_code` = 'LG.1008'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/4f82c66554bb434e8dfdee39520a9b0e.jpeg'
 WHERE p.`company_code` = 'LG.1009'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/19befe9831554c42908e51181f3b5097.jpeg'
 WHERE p.`company_code` = 'LG.1010'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/88ef6f8eb5f84e4f829d461874cc5585.jpeg'
 WHERE p.`company_code` = 'LG.1011'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/9f4662eb7ac14e52983a919dd712364a.jpeg'
 WHERE p.`company_code` = 'LG.1012'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/85ec3f6858554a5dac506c9a8c1e1660.jpeg'
 WHERE p.`company_code` = 'LG.1013'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/3c798f953e7a4f4b8389e36dc19f482d.jpeg'
 WHERE p.`company_code` = 'LG.1014'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/8b4b40b09c0b4644b0573dc77d8ad7bb.jpeg'
 WHERE p.`company_code` = 'LG.1015'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/cd5696bdf0a947ff84070c29627cdc4f.jpeg'
 WHERE p.`company_code` = 'LG.1016'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/6becbbcefd344cc08b1fde4b7c5589f4.jpeg'
 WHERE p.`company_code` = 'LJ.2001'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/cd56b8d0bbe04a8eb597b962cd836c8d.jpeg'
 WHERE p.`company_code` = 'LJ.2002'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c07c8b4a0bee436388a8eef5520cedc7.jpeg'
 WHERE p.`company_code` = 'LJ.2003'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/06bdc8cde62e4236aea01bd6f4e9c7d7.jpeg'
 WHERE p.`company_code` = 'LJ.2004'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/0d84baaea31140a1af8a6488116a421d.jpeg'
 WHERE p.`company_code` = 'LJ.2005'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/b08e8f355a934ff4a797697115409c6c.jpeg'
 WHERE p.`company_code` = 'LJ.1018'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/19776ff74b9e4ea794f30873370656fe.jpeg'
 WHERE p.`company_code` = 'LJ.1019'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/d7136de316e44331ba03b2e68e535c73.jpeg'
 WHERE p.`company_code` = 'LJ.1020'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/2a3721a0718f46f98fb0425facc3aee0.jpeg'
 WHERE p.`company_code` = 'LJ.1021'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/7ea1489695994e1d837e9d7a887bf73f.jpeg'
 WHERE p.`company_code` = 'LJ.1022'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/81d74a91395741448ae014e5e059936f.jpeg'
 WHERE p.`company_code` = 'LJ.1023'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/7f1a10db4e2543838ec89df1f8c39606.jpeg'
 WHERE p.`company_code` = 'LJ.1024'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/72882d328d824918bb0bc3fcf66ca25d.jpeg'
 WHERE p.`company_code` = 'LJ.1025'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/ba37644e994a4bf1ae592281176163f5.jpeg'
 WHERE p.`company_code` = 'LJ.1026'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/10241fb0fa054d79b0f2485df8c926ce.jpeg'
 WHERE p.`company_code` = 'LJ.1027'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/10f560b1c54c4355915e400cd2e918d8.jpeg'
 WHERE p.`company_code` = 'LJ.1028'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/8e764065ae1b4d9aa3ccc013600a7064.jpeg'
 WHERE p.`company_code` = 'LJ.1029'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/8eaa56b3b7074c0fa391077906593f1d.jpeg'
 WHERE p.`company_code` = 'LJ.1030'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/4e4ed6e933a14c22801d6044e14ef339.jpeg'
 WHERE p.`company_code` = 'LJ.1031'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/9e87359ce1cc48cea7e8c962199d113b.jpeg'
 WHERE p.`company_code` = 'LJ.1032'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/097abde678594f138870be36e06916d8.jpeg'
 WHERE p.`company_code` = 'LJ.1033'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/a57d89fff0e74dd486175476b2c1d2e9.jpeg'
 WHERE p.`company_code` = 'LJ.1034'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/346327c18a87425388e986ad4f7f23eb.jpeg'
 WHERE p.`company_code` = 'LJ.1035'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/02a326acab514ef198c2d36163db6101.jpeg'
 WHERE p.`company_code` = 'LJ.1036'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/4dc61706f1f942198007ed51a161e39c.jpeg'
 WHERE p.`company_code` = 'LT.4001'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/d3c4c6840bbc4cfa8d1a8a3f3ba39115.jpeg'
 WHERE p.`company_code` = 'LT.4002'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/422acf76146b4b70809468fb1dabf745.jpeg'
 WHERE p.`company_code` = 'LT.4003'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/4e33e73283b842d8b7e06162b13e3aaf.jpeg'
 WHERE p.`company_code` = 'LM.2001（表面安装拉手）'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/88cf61ab7daf4a42aeae8ef0957896b6.jpeg'
 WHERE p.`company_code` = 'LM.2002（表面安装拉手）'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/928c70b94074495fbd473eded1aa45cc.jpeg'
 WHERE p.`company_code` = 'LM.2003（表面安装拉手）'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/2881c1057a794ae2a9fab409fe07acff.jpeg'
 WHERE p.`company_code` = 'LM.1001'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/df6fc8b51d3b4b338fea106217d26d6a.jpeg'
 WHERE p.`company_code` = 'LM.1002'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/d24751defbf34ae0b8dd0e3bf9eb3024.jpeg'
 WHERE p.`company_code` = 'LM.1003'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/0c9fc982134946cbacf6787d4c5479a6.jpeg'
 WHERE p.`company_code` = 'LM.1004'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/a0a25751ba0c404aab46fd77d611d489.jpeg'
 WHERE p.`company_code` = 'LM.1005'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c50e92e0fd0648169c62a9f1516e6152.jpeg'
 WHERE p.`company_code` = 'LM.1006'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/0914ee705e044ab7a5b210630fd21436.jpeg'
 WHERE p.`company_code` = 'LM.1007'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/8ca0317922054b3298cded7db8c71e17.jpeg'
 WHERE p.`company_code` = 'LM.1008'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/15c139664c5941de94c73979993f992d.jpeg'
 WHERE p.`company_code` = 'LJ.1037'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/2e056ec6fa4340d2a200ea64622085d0.jpeg'
 WHERE p.`company_code` = 'LJ.1038'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/18565a51f86a4292a6cc056caec62b46.jpeg'
 WHERE p.`company_code` = 'LJ.1039'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/fc41ebfadcf14f9f9a6b1f0d5e132964.jpeg'
 WHERE p.`company_code` = 'LJ.1040'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/62e94a31574045a5a8261c7c3024c67e.jpeg'
 WHERE p.`company_code` = 'LM.1009'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/74b0c5eac49f494fadfaa02e92db2a15.jpeg'
 WHERE p.`company_code` = 'LJ.1041'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/ea382bbfff2b43a4b1d98ba44837d316.jpeg'
 WHERE p.`company_code` = 'LM.1010'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c9a1e2c8a6164e1fb38b13871214aad2.jpeg'
 WHERE p.`company_code` = 'LM.2001（边拉手）'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/8481746ce40e4de19a80b1720b5ec3bc.jpeg'
 WHERE p.`company_code` = 'LM.2002（边拉手）'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/345dfb62439240c589bd0d7aec2f02c8.jpeg'
 WHERE p.`company_code` = 'LM.2004'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/3907aee72f7448cca3dbb46863d85383.jpeg'
 WHERE p.`company_code` = 'LM.2005'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/860559f9ccd34bf29d7bfdd0641f6c27.jpeg'
 WHERE p.`company_code` = 'LM.2006'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/bbab3b8cce5144738f16b20b6ec7f3d1.jpeg'
 WHERE p.`company_code` = 'LM.2007'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/49e746257f474409a9d892435fe5e5d2.jpeg'
 WHERE p.`company_code` = 'LM.2008'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/ca367daff70e49c39c6af3f0bf23b71b.jpeg'
 WHERE p.`company_code` = 'LJ.2006'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/5c24ea2a338c4110b0f34514a66a7469.jpeg'
 WHERE p.`company_code` = 'LJ.2007'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/9a14f5e697fe47b18d367295379ac6a4.jpeg'
 WHERE p.`company_code` = 'WA.0001'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/e4f0106e69b842b0b7abc2f58f07ab58.jpeg'
 WHERE p.`company_code` = 'WA.0002'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/e36f1c92fb524500a353bffd7d5e3596.jpeg'
 WHERE p.`company_code` = 'WA.0003'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/7ce7def3fced423d9d72e53a1f1d0363.jpeg'
 WHERE p.`company_code` = 'WA.0004'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/97ff9b5898134b649ac3c1e4e93b5516.jpeg'
 WHERE p.`company_code` = 'WA.0005'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/b58f0f85f6c74c4f95a6a0c7db6f1cb3.jpeg'
 WHERE p.`company_code` = 'WA.0006'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/e12b67e542ec4bf980d77dfc97f5883a.jpeg'
 WHERE p.`company_code` = 'WA.0007'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/32dc4807ab004131ac5e56e77a34a993.jpeg'
 WHERE p.`company_code` = 'WA.0008'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/a929fe6e26f54044bf24fe0c7cc87341.jpeg'
 WHERE p.`company_code` = 'LH.0001'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/a0621659b17746789456ef79b578f823.jpeg'
 WHERE p.`company_code` = 'LH.0002'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/7498f621777c417f87360dfc727b6434.jpeg'
 WHERE p.`company_code` = 'LH.0003'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/5d242bfa4aa446ad86b6673a275fbd58.jpeg'
 WHERE p.`company_code` = 'LH.0004'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/d0bc5f3b97a64be8aed9b9906e1ef2bc.jpeg'
 WHERE p.`company_code` = 'LH.0005'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/4d562ce89f5e439e96aa5d57f6a99ae4.jpeg'
 WHERE p.`company_code` = 'WA.0009'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/93794acba5794fd0a6b784dd104be070.jpeg'
 WHERE p.`company_code` = 'FI.0173'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/5be2eaba21f64cb084b16980cce97e29.jpeg'
 WHERE p.`company_code` = 'FI.0174'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/0bb1a33bf9df4094bcc74e59351f0726.jpeg'
 WHERE p.`company_code` = 'FI.0175'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/82ffb92e0d3141f4950496bd07b72e17.jpeg'
 WHERE p.`company_code` = 'FI.0176'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/172b51748a1b454a9b2f7e69137b6c6e.jpeg'
 WHERE p.`company_code` = 'FI.0177'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/f26e2cb2a558489ea11ef76c3b085e87.jpeg'
 WHERE p.`company_code` = 'FI.0178'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/cdbd4d775e834ba4accb949e6052afdc.jpeg'
 WHERE p.`company_code` = 'WA.0010'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/656f75dc0c0848f78637ffbc5385491a.jpeg'
 WHERE p.`company_code` = 'WA.0011'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/368fd5b09f7d4a78b2dff48c68e30ef8.jpeg'
 WHERE p.`company_code` = 'WA.0012'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/7904f1533df44101aeac4bc5aa023d01.jpeg'
 WHERE p.`company_code` = 'FI.0113'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/31c30353da6c45bc9e40c8d46b001602.jpeg'
 WHERE p.`company_code` = 'FI.0114'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/dd25d57c451f47a2911bf3263e61bc53.jpeg'
 WHERE p.`company_code` = 'FI.0115'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/1638ae0f838a41409e4d346ea7f52f80.jpeg'
 WHERE p.`company_code` = 'FI.0116'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/fc05b327f2c54e60bf4faa611ca51d86.jpeg'
 WHERE p.`company_code` = 'FI.0117'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/2be6a1dfad14480f986fd065e2e0a920.jpeg'
 WHERE p.`company_code` = 'FI.0118'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/76f13a3912cf48a0a20a173598c96077.jpeg'
 WHERE p.`company_code` = 'FI.0119'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c22f8b408a2d4096afb663870080b9cd.jpeg'
 WHERE p.`company_code` = 'FI.0120'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/b44ce2eb7d9f42b8b14d6b66a3463425.jpeg'
 WHERE p.`company_code` = 'FI.0121'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/2701d83516b64eb7b735cbd685256103.jpeg'
 WHERE p.`company_code` = 'FI.0122'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/586bbfed54694625831fe5289c134407.jpeg'
 WHERE p.`company_code` = 'FI.0123'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/6f353e52e0b747ad8987a0d58d0a8e0e.jpeg'
 WHERE p.`company_code` = 'FI.0124'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/de8a467231fc4de8bb848d589c00cf1a.jpeg'
 WHERE p.`company_code` = 'LJ.1042'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/31fff668b7ee484a85a364b7fac46b81.jpeg'
 WHERE p.`company_code` = 'FI.0136'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/6c246b566c3a4719bf65b2c705407571.jpeg'
 WHERE p.`company_code` = 'FI.0137'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/ba0fd1158c404f35ab6629312c5fcfba.jpeg'
 WHERE p.`company_code` = 'FI.0138'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/bc0a4980617541b4b876e84282c1fc99.jpeg'
 WHERE p.`company_code` = 'FI.0139'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/00d32173fa7f41708061f444ea305943.jpeg'
 WHERE p.`company_code` = 'FI.0140'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/f872106a2ae744f99da66e1b2640829d.jpeg'
 WHERE p.`company_code` = 'FI.0141'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/da617b9375064ebd94eb3070d10957a4.jpeg'
 WHERE p.`company_code` = 'FI.0142'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/ffdf49340210416bb184600fb3cdea08.jpeg'
 WHERE p.`company_code` = 'FI.0143'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/797faac20fee45739d1c9cd4a711c22e.jpeg'
 WHERE p.`company_code` = 'FI.0144'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/d23b3fd53a4c4afc94e184650ed743c5.jpeg'
 WHERE p.`company_code` = 'FI.0145'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/32ee335e8f24472084f579f385f98607.jpeg'
 WHERE p.`company_code` = 'LJ.1043'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/6502881f08b74782b3379e880e58d961.jpeg'
 WHERE p.`company_code` = 'LJ.1044'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/4fdc72ab2ff8499ba61d123d2349e670.jpeg'
 WHERE p.`company_code` = 'LJ.1045'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/5961be83da624c3a8b1b200627a4e790.jpeg'
 WHERE p.`company_code` = 'FI.0146'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/303705f91fc14c679120a18987436b6a.jpeg'
 WHERE p.`company_code` = 'FI.0147'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/42c6b0ef95cc433ab4d7cc75410f1a83.jpeg'
 WHERE p.`company_code` = 'FI.0125'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/85d6de62cb6b49d5b3e0e24b537a6c17.jpeg'
 WHERE p.`company_code` = 'FI.0126'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/4e6bd02092d94ec6bf020529ee5a9c1f.jpeg'
 WHERE p.`company_code` = 'FI.0127'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/ef232b7341a0467dabbd7a248f34c0a2.jpeg'
 WHERE p.`company_code` = 'FI.0128'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/159a90bc80ab463ebd8dc9f16c4bc1c3.jpeg'
 WHERE p.`company_code` = 'KI.0001'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/8527b336265c4d61846a3be21726a9f2.jpeg'
 WHERE p.`company_code` = 'WA.0013'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/669a6f437d7f4629a81bcbff46f8cd98.jpeg'
 WHERE p.`company_code` = 'WA.0014'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/ca678c168801440e9d8be5841a98086a.jpeg'
 WHERE p.`company_code` = 'WA.0015'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/facc1b878ee84e928fb8a855c13cf783.jpeg'
 WHERE p.`company_code` = 'WA.0016'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/1fa43d05ddd94c4f8c51ce2f45b188fc.jpeg'
 WHERE p.`company_code` = 'WA.0017'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/13ee8ece6240479fb12f8edbadacd669.jpeg'
 WHERE p.`company_code` = 'WA.0018'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/12fbb25d62cb493da38fdcc737ba852d.jpeg'
 WHERE p.`company_code` = 'WA.0019'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/eea09a0a2dc5477c997460f9002c5a9b.jpeg'
 WHERE p.`company_code` = 'WA.0020'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/7c6c0ce12ad444f4a3bc8157f5765f0d.jpeg'
 WHERE p.`company_code` = 'FI.0148'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/5035005b80c646d180249a12bce5bdaa.jpeg'
 WHERE p.`company_code` = 'FI.0149'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/3e345ef9ebaf4a6db3040dc37f22fc64.jpeg'
 WHERE p.`company_code` = 'FI.0150'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/564bcd9805274dcfa3ef69fa182e1e6a.jpeg'
 WHERE p.`company_code` = 'FI.0151'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/dce3b17aee5145818af38ed220110a29.jpeg'
 WHERE p.`company_code` = 'FI.0152'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/bbbf27e7e5794083b91c6fba87940187.jpeg'
 WHERE p.`company_code` = 'FI.0153'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c2a4863f8b6a4556b7bb8958bb43aef0.jpeg'
 WHERE p.`company_code` = 'FI.0154'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/0f1e59a36fc648fd90f92574e3677e3f.jpeg'
 WHERE p.`company_code` = 'FI.0155'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/f84fd92cf0ac470a85140b91b122fcc7.jpeg'
 WHERE p.`company_code` = 'FI.0156'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/adbb9f80f5c74d7dacd2b0c54dccc321.jpeg'
 WHERE p.`company_code` = 'FI.0157'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/3ff1a3c8b09d4129b090ac20e02165d8.jpeg'
 WHERE p.`company_code` = 'FI.0158'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/e92659ca8980462a94d338077babdaba.jpeg'
 WHERE p.`company_code` = 'FI.0159'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/0ee9ae53c05a4dab9645239aeb779cbc.jpeg'
 WHERE p.`company_code` = 'FI.0160'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/e77acaef4fa94dc6a50566403da4c534.jpeg'
 WHERE p.`company_code` = 'FI.0161'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/d77d6d49fe6a47d0b658d48241a4a086.jpeg'
 WHERE p.`company_code` = 'FI.0162'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/157f4f12b4d84e2bb96e1a7408cc0952.jpeg'
 WHERE p.`company_code` = 'FI.0163'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/c0b3e7c8a6c44ba8a00b7239116eb68f.jpeg'
 WHERE p.`company_code` = 'FI.0164'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/51defb4407644c7abaa497a4c84073a6.jpeg'
 WHERE p.`company_code` = 'FI.0165'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/0456084476d844d2960aded2e3e0210e.jpeg'
 WHERE p.`company_code` = 'FI.0167'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/fbb0474f505e40b283773a567bad9af0.jpeg'
 WHERE p.`company_code` = 'FI.0168'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/b4869697592640278b1419580cedd2db.jpeg'
 WHERE p.`company_code` = 'FI.0169'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/26d6274603364bd8b6682d4294b1c6f3.jpeg'
 WHERE p.`company_code` = 'FI.0170'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/ac459eef594a40619c26bcd57ea92d52.jpeg'
 WHERE p.`company_code` = 'FI.0171'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/f42544a8289d4b4191cb9c8b81b25094.jpeg'
 WHERE p.`company_code` = 'FI.0172'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/1cb82cc003cc4a1fa924353ad01be666.jpeg'
 WHERE p.`company_code` = 'FI.0129'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/0d10af3ca59d402099704c5cd1d2ee11.jpeg'
 WHERE p.`company_code` = 'FI.0130'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/ae20b1aee62241e88532d2ff4a10d7b5.jpeg'
 WHERE p.`company_code` = 'FI.0131'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/895e89767bc940239f4aaceb80bf0103.jpeg'
 WHERE p.`company_code` = 'FI.0132'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/987f1019a9124814a1f4b82c2de5a751.jpeg'
 WHERE p.`company_code` = 'FI.0133'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/382027575d4d48cfa99a8beb7599e931.jpeg'
 WHERE p.`company_code` = 'FI.0134'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

UPDATE `product_images` pi
  JOIN `products` p ON p.`id` = pi.`product_id`
   SET pi.`image_path` = 'https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/0ef25bfdd2cc430db3415d99d7c02e21.jpeg'
 WHERE p.`company_code` = 'FI.0135'
   AND pi.`image_path` LIKE 'https://PENDING-OSS-UPLOAD.invalid/products/2026/%';

-- 共 207 条产品图 URL 向前修复。
