-- V21__purge_legacy_test_products.sql
--
-- 目的：清除 products 表里 15 条**历史测试数据**（2026 产品数据导入之前的遗留行）。
--
-- 背景
--   V16 导入 2026 产品数据（209 条，company_code 形如 LM.2001 / FI.0001）之前，库里已经躺着
--   一批早期联调/演示时手工建的产品。它们的共同特征：
--     · company_code 是 '1' / '2' / '3' / '4' / '4-副本'，或 'LM-ZA-1001' / 'LQ-SS-2001' 这类
--       手工编号 —— 不属于任何真实产品编号体系；
--     · **全部没有任何变体**（product_variants 里 0 行）—— 真实产品自 V14 起一律带 >=1 个变体；
--     · 挂 30 条译文（review_status='reviewed'）、2 条 product_images 行。
--   之所以必须清掉：公开产品列表（GET /api/products，ProductSearchScope.PUBLIC）**不按
--   products.status 过滤**，只按译文的 review_status='reviewed' 过滤（见 ProductSearchScope 的
--   类注释）。这 15 条恰好都有 reviewed 译文 ⇒ 它们会出现在**前台产品列表**里，与真实产品混在一起。
--
--   附带修掉一个独立缺陷：这 15 条里 id 5 / 6 的 status 是 'ACTIVE'，而全仓默认值与其余 222 条
--   都是 '正常'（Product.java / ProductCreateRequest.java / ProductService.java 三处默认值均为
--   '正常'）。清掉它们之后 status 取值口径自然归一，无需另行 UPDATE。
--
-- 判据（为什么是"显式型号清单 AND 无变体"，而不是"删掉所有无变体的产品"）
--   ① **显式型号清单**：本迁移只可能删掉下列 15 个 company_code，不可能误伤其他任何一行 ——
--      把"删除范围"钉死到可穷举、可逐条复核的程度。某环境若没有这些行，本迁移是 no-op。
--   ② **AND 无变体**：再加一道与运算。将来若有人把其中某个编号复用为真实型号并建了变体，
--      本迁移**不会**删它（fail-closed）。
--   ⚠️ 刻意**不**写成"删掉所有无变体的产品"。那种更"简洁"的写法把判据建立在
--      "所有真实产品都必然有变体"这条**推论**上，而 createProduct 对 variants=null 并不强制
--      （null = 不动）。一旦哪天有人建出一条无变体的真实产品，那个写法会**静默删掉它**。
--      删除不可逆，判据必须窄。
--
-- 幂等
--   第二次执行时条件 ① 已无匹配行，两条 DELETE 均影响 0 行。
--
-- 前置
--   product_images.product_id 的外键是 **RESTRICT**（其余 4 张子表 product_variants /
--   product_translations / product_materials / product_finishes 均为 CASCADE），
--   故必须先删 product_images，否则主表 DELETE 会被外键挡下。
--
-- 执行后自检（人工）
--   SELECT COUNT(*) FROM products;                                  -- 期望 209
--   SELECT COUNT(*) FROM products p WHERE NOT EXISTS
--     (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id);  -- 期望 0
--   SELECT COUNT(*) FROM products WHERE status <> '正常';            -- 期望 0
--   SELECT COUNT(*) FROM product_translations;                      -- 期望 418（209 x 2）

DELETE FROM `product_images`
 WHERE `product_id` IN (
   SELECT p.`id`
     FROM `products` p
    WHERE p.`company_code` IN (
            '1', '2', '3', '4', '4-副本',
            'LM-ZA-1001', 'LM-ZA-1002', 'LM-ZA-1003',
            'LQ-SS-2001', 'LQ-AL-2002',
            'LM-AL-3001', 'ZA-BR-4001', 'LM-ZA-4002',
            'LJ-AL-5001', 'LT-SS-6001'
          )
      AND NOT EXISTS (SELECT 1 FROM `product_variants` pv WHERE pv.`product_id` = p.`id`)
 );

-- 其余 4 张子表由外键 CASCADE 一并清除。
DELETE p FROM `products` p
 WHERE p.`company_code` IN (
         '1', '2', '3', '4', '4-副本',
         'LM-ZA-1001', 'LM-ZA-1002', 'LM-ZA-1003',
         'LQ-SS-2001', 'LQ-AL-2002',
         'LM-AL-3001', 'ZA-BR-4001', 'LM-ZA-4002',
         'LJ-AL-5001', 'LT-SS-6001'
       )
   AND NOT EXISTS (SELECT 1 FROM `product_variants` pv WHERE pv.`product_id` = p.`id`);
