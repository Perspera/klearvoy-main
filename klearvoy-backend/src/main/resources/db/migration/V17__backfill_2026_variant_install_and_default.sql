-- V17__backfill_2026_variant_install_and_default.sql
--
-- 目的：就地回填 V16 导入数据里两个被写死的变体列。
--
-- 为什么是"新增迁移"而不是改 V16：
--   V16 已执行过（flyway_schema_history 有 version=16 success=1），**重写已执行的迁移会让
--   所有已迁移的库 checksum 校验失败、后端起不来**。生成器侧的缺陷已另行修掉
--   （scripts/import-2026-products.mjs），这里只负责把**已经落库的**那批数据修正到同一状态。
--
-- 缺陷背景（V16 由生成器的 --dry-run 产出，两个变体列被写死）：
--   · `install_method_code` 恒为 NULL —— 「安装方式」是 7 个筛选维度之一，整条失效：
--     `/api/products?installCodes=SM` 恒返回 0，而 SPU 级明明有 6 个产品是 SM。
--   · `is_default` 恒为 0 —— 每个产品都没有默认变体，违反「每个产品恰有 1 个默认变体」的
--     实体不变量，详情页变体选择器没有默认选中项。
--
-- 幂等：两条 UPDATE 都带"仅当目标仍处于缺失态"的守卫，重复执行结果一致
--       （过 scripts/check-migration-idempotency.mjs）。

-- ============================================================
-- 1) 回填变体安装方式
--
--    源数据没有"逐变体"的安装方式信息，SPU 级 `products.installation_method` 即该产品
--    全部变体的安装方式。该列由生成器三级推断产出：
--      ① company_code 前缀命中字典 → 用前缀（LM./LQ./LJ./LT. …）
--      ② 名称变体（（侧装）→ SM、（顶装）→ TM）
--      ③ 都推断不出 → 回落通用默认 'LM'（螺钉安装）
--    取值与 installation_methods.code 是**同一套词表**（LM/LQ/ZA/LJ/LT/WL/SM/TM），故可直接搬。
--    该推断已在 docs/design/import-report-2026.md §8 显式声明，不是缺陷。
--
--    守卫 `IS NULL`：只补空的，不覆盖写路径（管理端新建/编辑）已经写好的值。
-- ============================================================
UPDATE `product_variants` pv
  JOIN `products` p ON p.`id` = pv.`product_id`
   SET pv.`install_method_code` = p.`installation_method`
 WHERE pv.`install_method_code` IS NULL
   AND p.`installation_method` IS NOT NULL
   AND p.`installation_method` <> '';

-- ============================================================
-- 2) 每个产品补一个默认变体
--
--    取该产品 `sort_order` 最小的变体（V16 里 sort_order = 变体在源数据中的出现顺序，
--    且实测 (product_id, sort_order) 无重复，故不需要 id 并列兜底）。
--
--    守卫 `NOT EXISTS (... is_default = 1)`：该产品已有默认变体就不再动 —— 既保证幂等，
--    也保证不会覆盖运营在管理端手工指定的默认变体。
--
--    ⚠️ 本迁移只覆盖"有变体的产品"（V16 导入的 209 个）。V16 之前遗留的 15 个产品**没有任何
--    变体**，它们违反「每个产品至少 1 个变体」的不变量 —— 那是另一件事（要不要给遗留产品补
--    变体属于业务决策），不在本迁移范围内，故这里不做兜底造数。
-- ============================================================
UPDATE `product_variants` pv
  JOIN (
    SELECT `product_id`, MIN(`sort_order`) AS `min_sort_order`
      FROM `product_variants`
     GROUP BY `product_id`
  ) first_v ON first_v.`product_id` = pv.`product_id`
          AND first_v.`min_sort_order` = pv.`sort_order`
   SET pv.`is_default` = 1
 WHERE pv.`is_default` = 0
   AND NOT EXISTS (
     SELECT 1 FROM (
       SELECT `product_id` FROM `product_variants` WHERE `is_default` = 1
     ) already_default
      WHERE already_default.`product_id` = pv.`product_id`
   );
