-- V25__drop_legacy_product_columns.sql
-- 目的：删除 V14 起被新结构取代的三个遗留列（material / image_path / image_paths），
--   并把 users.password 重命名为 password_hash（它存的是 BCrypt 哈希，原名有误导性）。
-- 影响：**不可逆**。DROP COLUMN 后 MySQL DDL 隐式提交，只能靠 mysqldump 全库覆盖恢复。
--   旧 jar 在本迁移之后**无法启动**（ddl-auto=validate 会因实体字段找不到列而失败）。
--
-- ⚠️⚠️ 这是 expand-contract 的**第 2 步（缩）**，必须**单独一次发布**，
--   且必须满足下面全部前置条件。理由见《Flyway迁移脚本模板与规范》§七：
--   把不可逆的那一步隔离成一次发布，回滚代价才从「整次发布不可回滚」缩小到
--   「只有这一次不可回滚，而这次不做别的任何事」。
--
-- ── 前置条件（缺一不可）──────────────────────────────────────────────────────
-- [ ] 1. V22 / V23 / V24 已上线且观察期已过（至少一个发布周期）。
-- [ ] 2. 代码已改为只读 product_materials / product_images（见清单 §2 / §3），
--        且 `Product` 实体已删除 material / imagePath / imagePaths 三个字段。
--        ⇒ 本迁移与「实体删字段」必须同批发布，否则 validate 启动失败。
-- [ ] 3. 已跑下方核对 SQL，全部返回 0 行。
-- [ ] 4. 已做 mysqldump 全库备份，并确认备份文件大小可信。
--
-- ── 核对 SQL（执行前必须全部为 0 行）────────────────────────────────────────
-- A. 材质：旧列有值、但新表没有对应行的产品（删列后这些产品的材质会凭空消失）
--    SELECT COUNT(*) FROM products p
--     WHERE p.material IS NOT NULL AND p.material <> ''
--       AND NOT EXISTS (SELECT 1 FROM product_materials pm WHERE pm.product_id = p.id);
--
-- B. 材质：旧列值不在新表里（说明历史上被单方面改过，删列会丢掉这个值）
--    SELECT COUNT(*) FROM products p
--     WHERE p.material IS NOT NULL AND p.material <> ''
--       AND NOT EXISTS (SELECT 1 FROM product_materials pm
--                        JOIN materials m ON m.id = pm.material_id
--                       WHERE pm.product_id = p.id AND m.code = p.material);
--
-- C. 图片：旧列有路径、但图片表没有对应行（删列后这些图彻底失联）
--    SELECT COUNT(*) FROM products p
--     WHERE (p.image_path IS NOT NULL OR p.image_paths IS NOT NULL)
--       AND NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id);
--
-- D. 图片：JSON 数组里的某条路径在图片表中不存在（部分迁移）
--    SELECT COUNT(*) FROM products p
--     JOIN JSON_TABLE(p.image_paths, '$[*]' COLUMNS (path VARCHAR(500) PATH '$')) jt
--     WHERE p.image_paths IS NOT NULL
--       AND NOT EXISTS (SELECT 1 FROM product_images pi
--                        WHERE pi.product_id = p.id AND pi.image_path = jt.path);
--
-- ⚠️ A/C/D 任一非 0 时，**先回填再删列**（回填语句见清单 §3），不要在迁移里自动回填：
--   回填是有损判断（哪条是封面、顺序如何），需要人工确认。

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) products 三个遗留列
-- ─────────────────────────────────────────────────────────────────────────────
-- material：单值兼容列，只存排序第一的材质 code（ProductService#replaceMaterials 的 legacyCode）。
--   删除后材质唯一事实源 = product_materials。
--   注：该列上的 idx_products_material 随列一并删除，无需单独 DROP INDEX。
ALTER TABLE `products` DROP COLUMN `material`;

-- image_path / image_paths：图片唯一事实源 = product_images（V14 已把 208 张浮动图迁入）。
ALTER TABLE `products` DROP COLUMN `image_path`;
ALTER TABLE `products` DROP COLUMN `image_paths`;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) users.password → password_hash
-- ─────────────────────────────────────────────────────────────────────────────
-- 只是列名，BCrypt 哈希值不变。改名是为了让审计者一眼看出「存的是哈希不是明文」。
-- ⚠️ 本句不含 DROP，不触发 release.sh 判据，但同样会让旧 jar 启动失败
--   （旧实体按 `password` 找列），故放在本次「不可回滚」发布里。
-- 配套：User 实体 `@Column(name = "password_hash")`，见清单 §5。
ALTER TABLE `users` RENAME COLUMN `password` TO `password_hash`;

-- ─────────────────────────────────────────────────────────────────────────────
-- 回滚：**没有自动回滚**。
--   DROP COLUMN 丢的是真实数据（材质码、图片路径），反向 ADD COLUMN 只能加回空列。
--   唯一退路是 mysqldump 全库覆盖恢复 —— 代价是发布后的新写入一并丢失。
--   ⇒ 所以这次发布**只做这一件事**，不要夹带任何其它变更。
--
--   若只是改错了列名（第 2 步），可单独反向：
--   ALTER TABLE `users` RENAME COLUMN `password_hash` TO `password`;
