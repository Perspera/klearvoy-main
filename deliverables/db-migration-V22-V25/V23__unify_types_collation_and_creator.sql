-- V23__unify_types_collation_and_creator.sql
-- 目的：① products / files / users 的秒级 datetime 统一为 datetime(6)；
--   ② news_articles.featured 从 bit(1) 统一为 tinyint(1)；
--   ③ 全库显式声明 COLLATE utf8mb4_0900_ai_ci（此前只写 CHARSET，实际值取决于服务器默认）；
--   ④ products 补 creator_id 关联用户（creator 保留为姓名历史快照）。
-- 影响：纯 ALTER TABLE MODIFY / CONVERT / ADD COLUMN / UPDATE 回填，
--   **不含任何 DROP / DELETE**，可随 V22 同批发布，`release.sh` 不会拦。
-- 回滚：见文末（类型可改回、collation 可改回、creator_id 可删；回填值删列即消失）。
--
-- 为什么与 V22 同批：三项都是「统一既有表达方式」，不改业务语义，
--   且都不触发破坏性判据。真正的破坏性变更在 V24（删索引/改 FK）与 V25（删列），
--   2026-11-04：上句里的「V25（删列）」已过时。已入库的 V25 只给 contacts 加 version。
--   删列草稿仍在本目录，不要执行。已入库副本的同一句不改（Flyway 校验和含注释）。
--   那两次必须各自单独发布（《Flyway迁移脚本模板与规范》§七）。

-- ⚠️ 本脚本含中文常量（creator 回填的 JOIN 条件涉及姓名匹配、多处 COMMENT）。
--   显式声明连接字符集，与 V1__baseline 口径一致——否则连接池字符集变化时，
--   中文会以 '???' 参与比较，回填会静默匹配不到任何用户。
SET NAMES utf8mb4;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) 时间精度统一到 datetime(6)
-- ─────────────────────────────────────────────────────────────────────────────
-- 为什么必须改：products.created_at 是秒级，批量导入（V16 一次 208 行）大量落在同一秒，
--   ORDER BY created_at 出现并列，翻页的确定性完全依赖 V12 追加的 id 兜底。
--   精度提上去之后，并列概率大幅下降，id 兜底从「唯一保障」退回「极端情况保险」。
-- 影响：MODIFY COLUMN 会重建表（你的表都很小，瞬时完成）。
--   已有数据不变（秒级值升为微秒级时补 .000000）。
ALTER TABLE `products`
  MODIFY COLUMN `created_at` DATETIME(6) NOT NULL COMMENT '创建日期',
  MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT NULL COMMENT '更新日期';

ALTER TABLE `files`
  MODIFY COLUMN `created_at` DATETIME(6) NOT NULL COMMENT '上传时间',
  MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT NULL COMMENT '更新时间';

ALTER TABLE `users`
  MODIFY COLUMN `created_at` DATETIME(6) NOT NULL,
  MODIFY COLUMN `updated_at` DATETIME(6) DEFAULT NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) 布尔类型统一到 tinyint(1)
-- ─────────────────────────────────────────────────────────────────────────────
-- 全库只有 news_articles.featured 一列是 bit(1)，其余 7 处（enabled / is_cover / is_default /
--   needs_review / sensitive …）都是 tinyint(1)。
-- bit(1) 在 mysqldump / Excel / 部分 BI 工具里显示为 b'1'，运维与对账不友好。
-- ⚠️ 不设 DEFAULT：原列就是 NOT NULL 无默认，加默认会放宽插入约束（行为变更），
--   这里只改类型与注释，保持「必须显式给值」的既有语义。
ALTER TABLE `news_articles`
  MODIFY COLUMN `featured` TINYINT(1) NOT NULL COMMENT '是否推荐/精选（1=是，0=否）';

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) collation 显式统一
-- ─────────────────────────────────────────────────────────────────────────────
-- 背景：全部 DDL 只写 `DEFAULT CHARSET=utf8mb4`，未写 COLLATE ⇒ 实际 collation 由
--   服务器默认值决定（5.7 是 utf8mb4_general_ci，8.0 是 utf8mb4_0900_ai_ci）。
--   本库有多语言内容（ru/ar/he/pl/sr/uk），_0900_ai_ci 对重音与变音符号的比较/排序更准确。
-- ⚠️ 现网已是 8.0.16+，若原本就是 0900_ai_ci，本段是空操作（MySQL 检测到无变化会跳过重建）。
-- ⚠️ **不改 flyway_schema_history**：那是 Flyway 自己的记账表，动它会破坏 checksum 校验。
--
-- 逐表列出而非用存储过程循环：出问题时能一眼看出是哪张表、也便于单表回滚。
ALTER TABLE `users`                             CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `products`                          CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `product_translations`              CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `product_images`                    CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `product_variants`                  CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `product_materials`                 CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `product_finishes`                  CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `product_categories`                CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `product_category_translations`     CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `product_styles`                    CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `product_styles_translations`       CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `surface_finishes`                  CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `surface_finish_translations`       CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `series`                            CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `series_translations`               CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `materials`                         CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `material_translations`             CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `installation_methods`              CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `installation_method_translations`  CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `news_articles`                     CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `news_translations`                 CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `case_projects`                     CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `case_translations`                 CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `contacts`                          CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `files`                             CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `operation_logs`                    CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `operation_logs_archive`            CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
ALTER TABLE `system_settings`                   CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) products.creator_id
-- ─────────────────────────────────────────────────────────────────────────────
-- 现状 creator 是 varchar(50) 存姓名：用户改名后历史记录失联，也无法按人统计。
-- 做法：加 creator_id，按姓名精确匹配 users.name 回填；**匹配不上的保持 NULL（不猜）**。
--   creator 列保留——它是「当时是谁录的」的历史快照，与 operation_logs.operator_name 同理。
ALTER TABLE `products`
  ADD COLUMN `creator_id` BIGINT DEFAULT NULL COMMENT '创建人用户ID（creator 保留为姓名历史快照）',
  ADD KEY `idx_products_creator` (`creator_id`);

-- 回填：只补能精确匹配的。姓名重复时 JOIN 会产生多行 → 用子查询取 MIN(id) 保证一行一值。
-- ⚠️ 姓名重名的情况下这一步会挑到 id 最小的那个用户，属于已知误差；
--   执行后建议人工核对：SELECT creator, COUNT(*) FROM products WHERE creator_id IS NULL GROUP BY creator;
UPDATE `products` p
   SET p.`creator_id` = (
        SELECT MIN(u.`id`) FROM `users` u WHERE u.`name` = p.`creator`
       )
 WHERE p.`creator_id` IS NULL
   AND p.`creator` IS NOT NULL
   AND p.`creator` <> '';

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) 材质关联回填：把「只有旧列、没有关联行」的产品补进 product_materials
-- ─────────────────────────────────────────────────────────────────────────────
-- ⚠️⚠️ **这一步是 V22 代码改动的必要配套，漏了会静默丢数据**：
--   V22 起 findByMaterial / findPublishedByMaterial / 多维筛选全部改为查 product_materials，
--   不再读 products.material。而历史产品（V16 之前的手工录入、或早期后台保存的）
--   很可能**只有** products.material 有值、product_materials 里一行都没有。
--   不回填的话，这些产品在「按材质筛选」时**全部消失**——列表看着正常，一筛选就空。
--
-- 幂等：NOT EXISTS 守卫，重跑不会重复插入（product_materials 还有 (product_id, material_id) 唯一键兜底）。
-- 只补「关联表完全没有该产品任何行」的：已有部分关联行的产品不动（避免把用户主动删掉的材质加回来）。
INSERT INTO `product_materials` (`product_id`, `material_id`, `sort_order`, `source_token`)
SELECT p.`id`, m.`id`, 0, p.`material`
  FROM `products` p
  JOIN `materials` m ON m.`code` = p.`material`
 WHERE p.`material` IS NOT NULL
   AND p.`material` <> ''
   AND NOT EXISTS (SELECT 1 FROM `product_materials` pm WHERE pm.`product_id` = p.`id`);

-- 回填后核对：应为 0 行（否则说明旧列里的材质码在 materials 字典里不存在，需人工处理）
-- SELECT p.id, p.company_code, p.material FROM products p
--  WHERE p.material IS NOT NULL AND p.material <> ''
--    AND NOT EXISTS (SELECT 1 FROM product_materials pm WHERE pm.product_id = p.id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 回滚（无数据丢失）：
--   ALTER TABLE `products` DROP KEY `idx_products_creator`, DROP COLUMN `creator_id`;
--   ALTER TABLE `news_articles` MODIFY COLUMN `featured` BIT(1) NOT NULL;
--   ALTER TABLE `products` MODIFY COLUMN `created_at` DATETIME NOT NULL,
--                          MODIFY COLUMN `updated_at` DATETIME NULL;
--   ALTER TABLE `files`    MODIFY COLUMN `created_at` DATETIME NOT NULL,
--                          MODIFY COLUMN `updated_at` DATETIME NULL;
--   ALTER TABLE `users`    MODIFY COLUMN `created_at` DATETIME NOT NULL,
--                          MODIFY COLUMN `updated_at` DATETIME NULL;
--   （collation 回滚：对每张表再跑一次 CONVERT TO ... COLLATE utf8mb4_general_ci）
--
-- ⚠️ 时间精度回滚会把微秒截断（DATETIME(6) → DATETIME 丢弃小数秒），
--   这不是「无损回滚」。若需保留精度，就不要回滚这一段。
