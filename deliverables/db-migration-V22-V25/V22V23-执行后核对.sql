-- V22V23-执行后核对.sql
-- 用途：dev 启动跑完 V22 / V23 之后，一次性确认「结构改对了、数据没丢」。
-- 跑法：mysql -uroot -p --default-character-set=utf8mb4 klearvoy_db < 本文件
-- 判据：每个结果集都应返回 0 行（除标注「预期」的几处统计）。
-- ⚠️ 只读：本文件不含任何 INSERT / UPDATE / DELETE / DDL。
-- 兼容：MySQL 8.0.16+ 与更旧的 8.0.x（如 8.0.1-dmr）均可直接跑，不再因
--   CHECK_CONSTRAINTS 视图缺失而硬报错中止。

-- ─────────────────────────────────────────────────────────────────────────────
-- 0. Flyway 记账：V22 / V23 都应 success=1，且没有新的失败行
-- ─────────────────────────────────────────────────────────────────────────────
SELECT installed_rank, version, description, success, execution_time
  FROM flyway_schema_history
 WHERE version IN ('22','23')
 ORDER BY installed_rank;

-- 任何 success=0 的行都意味着迁移半途失败（MySQL DDL 隐式提交，需按《迁移半途失败恢复手顺》处理）
SELECT version, description FROM flyway_schema_history WHERE success = 0;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. 软删除列（V22）
-- ─────────────────────────────────────────────────────────────────────────────
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME IN ('products','news_articles','case_projects')
   AND COLUMN_NAME = 'deleted_at';
-- 预期：3 行，类型均为 datetime(6)，可空

-- 软删除索引
SELECT TABLE_NAME, INDEX_NAME
  FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA = DATABASE()
   AND INDEX_NAME IN ('idx_products_deleted','idx_news_deleted','idx_case_deleted')
 GROUP BY TABLE_NAME, INDEX_NAME;
-- 预期：3 行

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. contacts 回复人（V22）
-- ─────────────────────────────────────────────────────────────────────────────
SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contacts'
   AND COLUMN_NAME IN ('replied_by','replied_at');

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. 索引补齐（V22）
-- ─────────────────────────────────────────────────────────────────────────────
SELECT TABLE_NAME, INDEX_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
  FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA = DATABASE()
   AND INDEX_NAME IN (
        'idx_oplogs_default_sort','idx_oplogs_action_sort',
        'idx_oplogs_target_type_sort','idx_oplogs_operator_sort',
        'idx_contacts_status_sort','idx_files_type_business',
        'idx_product_variants_product_install','idx_product_variants_product_length',
        'idx_news_category','idx_case_sector')
 GROUP BY TABLE_NAME, INDEX_NAME
 ORDER BY TABLE_NAME, INDEX_NAME;
-- 预期：14 行
--   10 个索引名，但 operation_logs_archive 复用了 operation_logs 的 4 个同名索引
--   （idx_oplogs_default_sort / action_sort / target_type_sort / operator_sort），
--   故 GROUP BY TABLE_NAME, INDEX_NAME 后为 14 行，属正常。

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. 审计归档表（V22）
-- ─────────────────────────────────────────────────────────────────────────────
SELECT TABLE_NAME, ENGINE, TABLE_COLLATION
  FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'operation_logs_archive';
-- 预期：1 行，结构与 operation_logs 相同

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. CHECK 约束（V22；MySQL 8.0.16+ 才真正生效）
-- ─────────────────────────────────────────────────────────────────────────────
-- 用 TABLE_CONSTRAINTS（所有版本都有）列名字，避免在 <8.0.16（如 8.0.1-dmr）
-- 直接查 CHECK_CONSTRAINTS 视图而硬报错中止脚本。
SELECT CONSTRAINT_NAME, CONSTRAINT_TYPE
  FROM information_schema.TABLE_CONSTRAINTS
 WHERE CONSTRAINT_SCHEMA = DATABASE()
   AND CONSTRAINT_TYPE = 'CHECK'
   AND CONSTRAINT_NAME LIKE 'chk\_%'
 ORDER BY CONSTRAINT_NAME;
-- 预期（8.0.16+）：7 行
--   chk_files_size_nonneg / chk_products_status / chk_settings_type
--   chk_variants_length_nonneg / width_nonneg / height_nonneg / thickness_nonneg
-- 预期（<8.0.16，如 8.0.1-dmr）：0 行 —— 该版本静默忽略 CHECK，需升级后再建。
--
-- 仅 8.0.16+ 可看子句明细（含中文值域）；旧版跳过下面这条即可：
--   SELECT CONSTRAINT_NAME, CHECK_CLAUSE FROM information_schema.CHECK_CONSTRAINTS
--    WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME LIKE 'chk\_%'
--    ORDER BY CONSTRAINT_NAME;
--   ⚠️ 若 chk_products_status 的子句里中文变成 '???'，说明 SET NAMES 没生效：
--     该约束会永远不匹配，必须 DROP 后重建（见文末修复段）。

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. 一产品一封面（V22 的虚拟生成列 + 唯一索引）
-- ─────────────────────────────────────────────────────────────────────────────
SELECT COLUMN_NAME, EXTRA, GENERATION_EXPRESSION
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_images'
   AND COLUMN_NAME = 'cover_key';
-- 预期：1 行，EXTRA 含 VIRTUAL GENERATED

SELECT INDEX_NAME, NON_UNIQUE
  FROM information_schema.STATISTICS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_images'
   AND INDEX_NAME = 'uk_product_images_one_cover'
 LIMIT 1;
-- 预期：NON_UNIQUE = 0

-- 仍有多封面的产品（预期 0 行 —— 迁移里的收敛 UPDATE 应该已经处理掉）
SELECT product_id, COUNT(*) AS covers
  FROM product_images
 WHERE is_cover = 1
 GROUP BY product_id
HAVING COUNT(*) > 1;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. 时间精度 / 布尔类型（V23）
-- ─────────────────────────────────────────────────────────────────────────────
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME IN ('products','files','users')
   AND COLUMN_NAME IN ('created_at','updated_at');
-- 预期：6 行，全部 datetime(6)

SELECT COLUMN_TYPE FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'news_articles' AND COLUMN_NAME = 'featured';
-- 预期：tinyint(1)

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. collation 统一（V23）
-- ─────────────────────────────────────────────────────────────────────────────
SELECT TABLE_COLLATION, COUNT(*) AS tables_cnt
  FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE()
 GROUP BY TABLE_COLLATION;
-- 预期：只有一行 utf8mb4_0900_ai_ci
-- ⚠️ flyway_schema_history 若仍是旧 collation 属正常（脚本刻意不动它）

SELECT TABLE_NAME FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_COLLATION <> 'utf8mb4_0900_ai_ci'
   AND TABLE_NAME <> 'flyway_schema_history';
-- 预期：0 行

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. creator_id 回填（V23）—— 这一项**不是** 0 行才算对
-- ─────────────────────────────────────────────────────────────────────────────
SELECT COUNT(*) AS total,
       SUM(creator_id IS NOT NULL) AS linked,
       SUM(creator_id IS NULL)     AS unlinked
  FROM products;
-- 预期：linked 占多数；unlinked 是「creator 姓名在 users 里匹配不上」的记录，属正常

-- 匹配不上的具体姓名 —— 人工确认是否可接受（重名/离职/拼写差异）
SELECT creator, COUNT(*) AS cnt
  FROM products
 WHERE creator_id IS NULL AND creator IS NOT NULL AND creator <> ''
 GROUP BY creator
 ORDER BY cnt DESC;
-- 预期：少量行；若某个姓名明明存在于 users 却匹配不上，检查是否有多余空格

-- ─────────────────────────────────────────────────────────────────────────────
-- 10. 材质关联回填（V23 §5）—— 最关键的一项
-- ─────────────────────────────────────────────────────────────────────────────
-- 仍有「旧列有材质码、但关联表一行都没有」的产品（预期 0 行）
SELECT p.id, p.company_code, p.material
  FROM products p
 WHERE p.material IS NOT NULL AND p.material <> ''
   AND NOT EXISTS (SELECT 1 FROM product_materials pm WHERE pm.product_id = p.id);
-- ⚠️ 非 0 行说明：旧列里的材质码在 materials 字典里不存在（JOIN 不上），需人工补字典或修数据。
--    这些产品在「按材质筛选」时会消失。

-- 旧列有值、关联表也有的产品数（预期 = 回填覆盖数）
SELECT COUNT(*) AS with_legacy_and_link
  FROM products p
 WHERE p.material IS NOT NULL AND p.material <> ''
   AND EXISTS (SELECT 1 FROM product_materials pm WHERE pm.product_id = p.id);

-- 完全没有材质的产品数（允许存在：新建产品若未选材质就是 0 条）
SELECT COUNT(*) AS no_material_at_all
  FROM products p
 WHERE NOT EXISTS (SELECT 1 FROM product_materials pm WHERE pm.product_id = p.id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 附：chk_products_status 中文变成 '???' 时的修复（确认第 5 步有问题再执行）
-- ─────────────────────────────────────────────────────────────────────────────
-- ALTER TABLE products DROP CHECK chk_products_status;
-- SET NAMES utf8mb4;
-- ALTER TABLE products
--   ADD CONSTRAINT chk_products_status CHECK (status IN ('正常','测试中','停产'));
