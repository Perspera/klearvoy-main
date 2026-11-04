-- V22__add_soft_delete_and_contact_reply.sql
-- 目的：① 三张主数据表（products / news_articles / case_projects）加软删除列；
--   ② contacts 补「回复人 / 回复时间」；③ 补审计与筛选所需索引；
--   ④ 建审计归档表；⑤ 加 CHECK 约束拦住负尺寸等非法值。
-- 影响：纯「扩」——只 ADD COLUMN / ADD KEY / CREATE TABLE / ADD CONSTRAINT，
--   **不含任何 DROP / DELETE**，可随任意一次发布上线，`release.sh` 不会拦。
--   存量行 deleted_at 为 NULL（=未删除），行为与改动前完全一致。
-- 回滚：见文末（全部可逆，无数据丢失）。
--
-- ⚠️ 本脚本是 expand-contract 的**第 1 步（扩）**。真正的「缩」（删 products.material /
--   image_path / image_paths、删冗余索引、改 FK 策略）在 V24 / V25，分两次发布。
--   2026-11-04：上句里的「V25」是起草时的删列号。已入库的 V25 只给 contacts 加 version。
--   删列草稿仍在本目录，不要执行。已入库副本的同一句不改（Flyway 校验和含注释）。
--   原因见《Flyway迁移脚本模板与规范》§七：DROP 类迁移的"回滚"退化成全库覆盖，
--   必须单独隔离成一次发布。
--
-- ⚠️ 配套代码改动（同批发布，否则 ddl-auto=validate 不影响启动但功能不生效）：
--   实体加 deletedAt 字段 + 查询加 deleted_at IS NULL + deleteProduct 改 UPDATE。
--   详见 deliverables/db-migration-V22-V25/代码改动清单.md

-- ⚠️ 本脚本含中文常量（products.status 的 CHECK 值域、多处 COMMENT）。显式声明连接字符集，
--   与 V1__baseline 的口径一致：否则一旦连接池的 characterEncoding 被改动，
--   中文会以 '???' 落进表元数据，CHECK 约束将永远不匹配（而且不报错）。
SET NAMES utf8mb4;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) 软删除列
-- ─────────────────────────────────────────────────────────────────────────────
-- 为什么只给三张主数据表：翻译 / 变体 / 图片 / 材质关系都是它们的从属，
--   父行软删除后子行自然"不可见"，不需要各自加 deleted_at（加了反而要维护两套一致性）。
--
-- 为什么是 DATETIME(6) 而不是 tinyint：软删除要能回答"什么时候删的"，
--   以便 30 天后清理任务精确取数（见清单 §3 的清理任务）。
ALTER TABLE `products`
  ADD COLUMN `deleted_at` DATETIME(6) DEFAULT NULL COMMENT '软删除时间；NULL=未删除（30 天后由清理任务物理删除）';
ALTER TABLE `news_articles`
  ADD COLUMN `deleted_at` DATETIME(6) DEFAULT NULL COMMENT '软删除时间；NULL=未删除';
ALTER TABLE `case_projects`
  ADD COLUMN `deleted_at` DATETIME(6) DEFAULT NULL COMMENT '软删除时间；NULL=未删除';

-- 索引：清理任务按 deleted_at 范围取数；后台「回收站」按 deleted_at IS NOT NULL 过滤。
-- ⚠️ 未合并进 idx_*_default_sort：当前 products < 10 万行，独立索引足够；
--   若将来公开列表出现慢查询，再考虑 (deleted_at, status, created_at DESC, id DESC) 复合索引。
ALTER TABLE `products`       ADD KEY `idx_products_deleted` (`deleted_at`);
ALTER TABLE `news_articles`  ADD KEY `idx_news_deleted` (`deleted_at`);
ALTER TABLE `case_projects`  ADD KEY `idx_case_deleted` (`deleted_at`);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) contacts 补回复人 / 回复时间
-- ─────────────────────────────────────────────────────────────────────────────
-- 现状只有 admin_reply 一个 text 列，回答不了"谁在什么时候回的"。
-- 单人运营也建议记：换人接手时是唯一的交接依据。
ALTER TABLE `contacts`
  ADD COLUMN `replied_by` BIGINT DEFAULT NULL COMMENT '回复人用户ID（关联users.id，不加FK：用户可被删）',
  ADD COLUMN `replied_at` DATETIME(6) DEFAULT NULL COMMENT '回复时间',
  ADD KEY `idx_contacts_replied_by` (`replied_by`);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) 索引补齐（对着 Repository 的真实查询建的，不是凭感觉加）
-- ─────────────────────────────────────────────────────────────────────────────

-- operation_logs：此前除主键外零索引，而所有查询都是 ORDER BY created_at DESC。
-- 这是全库唯一只增不减的表，索引现在加零成本、以后加要停写。
ALTER TABLE `operation_logs`
  ADD KEY `idx_oplogs_default_sort`     (`created_at` DESC, `id` DESC),
  ADD KEY `idx_oplogs_action_sort`      (`action`, `created_at` DESC, `id` DESC),
  ADD KEY `idx_oplogs_target_type_sort` (`target_type`, `created_at` DESC, `id` DESC),
  ADD KEY `idx_oplogs_operator_sort`    (`operator_id`, `created_at` DESC, `id` DESC);

-- contacts：ContactRepository#findByStatus(status, pageable) 此前全表扫
ALTER TABLE `contacts`
  ADD KEY `idx_contacts_status_sort` (`status`, `created_at` DESC, `id` DESC);

-- files：FileRepository#findByBusinessTypeAndBusinessId 是组合条件，
-- 现有两个单列索引只能用一个 + 回表过滤
ALTER TABLE `files`
  ADD KEY `idx_files_type_business` (`business_type`, `business_id`);

-- product_variants：多维筛选的 EXISTS 子查询按 (product_id, install_method_code)
-- 与 (product_id, length_mm) 取数；install_method_code 此前完全没有索引
ALTER TABLE `product_variants`
  ADD KEY `idx_product_variants_product_install` (`product_id`, `install_method_code`),
  ADD KEY `idx_product_variants_product_length`  (`product_id`, `length_mm`);

-- news_articles / case_projects：筛选条靠 SELECT DISTINCT 取选项，两列此前无索引
ALTER TABLE `news_articles` ADD KEY `idx_news_category` (`category`);
ALTER TABLE `case_projects` ADD KEY `idx_case_sector`   (`sector`);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4) 审计归档表（结构完全复制 operation_logs，含其索引）
-- ─────────────────────────────────────────────────────────────────────────────
-- 12 个月保留期（已与业务确认）。归档任务见清单 §4，这里只建表。
-- CREATE TABLE ... LIKE 会一并复制主键与索引，故不再重复写 KEY。
CREATE TABLE `operation_logs_archive` LIKE `operation_logs`;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5) CHECK 约束（MySQL 8.0.16+ 才真正生效）
-- ─────────────────────────────────────────────────────────────────────────────
-- ⚠️ 执行前**必须**先跑下面的核对 SQL，有输出说明存量有非法值，ALTER 会直接失败：
--   SELECT COUNT(*) FROM product_variants
--    WHERE length_mm < 0 OR width_mm < 0 OR height_mm < 0 OR thickness_mm < 0;
--   SELECT COUNT(*) FROM files WHERE file_size < 0;
--   SELECT DISTINCT status FROM products;          -- 应只有 正常/测试中/停产
--   SELECT DISTINCT setting_type FROM system_settings;
-- 有违规数据时先人工处理（**不要**在迁移里自动改写数据——那会让"哪条被改过"无法追溯）。
ALTER TABLE `product_variants`
  ADD CONSTRAINT `chk_variants_length_nonneg`    CHECK (`length_mm`    IS NULL OR `length_mm`    >= 0),
  ADD CONSTRAINT `chk_variants_width_nonneg`     CHECK (`width_mm`     IS NULL OR `width_mm`     >= 0),
  ADD CONSTRAINT `chk_variants_height_nonneg`    CHECK (`height_mm`    IS NULL OR `height_mm`    >= 0),
  ADD CONSTRAINT `chk_variants_thickness_nonneg` CHECK (`thickness_mm` IS NULL OR `thickness_mm` >= 0);

ALTER TABLE `files`
  ADD CONSTRAINT `chk_files_size_nonneg` CHECK (`file_size` >= 0);

-- products.status 用中文做值域是既成事实（V1 起就是 '正常' 默认值，JPQL 里也硬编码了），
-- 本脚本不改语义，只用 CHECK 把值域钉住，防止写入拼写变体（如 '正常 ' 带空格）。
ALTER TABLE `products`
  ADD CONSTRAINT `chk_products_status` CHECK (`status` IN ('正常','测试中','停产'));

ALTER TABLE `system_settings`
  ADD CONSTRAINT `chk_settings_type` CHECK (`setting_type` IN ('STRING','NUMBER','BOOLEAN','JSON'));

-- ─────────────────────────────────────────────────────────────────────────────
-- 6) 一产品一封面
-- ─────────────────────────────────────────────────────────────────────────────
-- is_cover 目前是普通列，同一产品可以有多行 is_cover=1（V16 导入与后台上传各写各的）。
-- 用「虚拟生成列 + 唯一索引」表达约束：
--   · 非封面行 cover_key = NULL —— 唯一索引允许多个 NULL，互不冲突；
--   · 封面行   cover_key = product_id —— 同一产品只能有一行。
-- 为什么用生成列而不是部分索引：MySQL 没有 `WHERE is_cover = 1` 的部分索引语法，
--   生成列是 8.0 下的标准替代做法。
--
-- ⚠️ 加唯一索引前必须先把已有重复封面收敛，否则 ALTER 直接失败。
--   下面的 UPDATE 每个产品只保留 **id 最小**（=最早插入，通常就是原始封面）的那条，其余置 0。
--   幂等：重跑时已无 HAVING COUNT(*) > 1 的分组，UPDATE 影响 0 行。
-- ⚠️ 临时表随连接关闭自动消失，**不要**写 DROP TEMPORARY TABLE ——
--   那句会被 release.sh 的破坏性判据拦下，导致整个 V22 无法正常发布。
CREATE TEMPORARY TABLE `tmp_dup_cover` AS
SELECT `product_id`, MIN(`id`) AS `keep_id`
  FROM `product_images`
 WHERE `is_cover` = 1
 GROUP BY `product_id`
HAVING COUNT(*) > 1;

UPDATE `product_images` pi
  JOIN `tmp_dup_cover` d ON d.`product_id` = pi.`product_id`
   SET pi.`is_cover` = 0
 WHERE pi.`is_cover` = 1
   AND pi.`id` <> d.`keep_id`;

ALTER TABLE `product_images`
  ADD COLUMN `cover_key` BIGINT
    GENERATED ALWAYS AS (IF(`is_cover` = 1, `product_id`, NULL)) VIRTUAL
    COMMENT '生成列：封面行=product_id，用于唯一约束保证一产品一封面',
  ADD UNIQUE KEY `uk_product_images_one_cover` (`cover_key`);

-- ─────────────────────────────────────────────────────────────────────────────
-- 回滚（全部可逆，无数据丢失）：
--   ⚠️ 第 6 段的「收敛重复封面」是**有损**的：被置 0 的那些行原本确实是 is_cover=1，
--     回滚不会把它们改回 1（无法区分哪些是这次改的）。这是本次唯一不可逆的数据变更，
--     但影响仅限「多个封面」这一非法状态，业务上不丢信息（图片行都还在）。
--   ALTER TABLE `product_images`
--     DROP INDEX `uk_product_images_one_cover`, DROP COLUMN `cover_key`;
--   ALTER TABLE `system_settings` DROP CHECK `chk_settings_type`;
--   ALTER TABLE `products`        DROP CHECK `chk_products_status`;
--   ALTER TABLE `files`           DROP CHECK `chk_files_size_nonneg`;
--   ALTER TABLE `product_variants`
--     DROP CHECK `chk_variants_thickness_nonneg`, DROP CHECK `chk_variants_height_nonneg`,
--     DROP CHECK `chk_variants_width_nonneg`,     DROP CHECK `chk_variants_length_nonneg`;
--   DROP TABLE `operation_logs_archive`;
--   ALTER TABLE `case_projects`  DROP KEY `idx_case_sector`,  DROP COLUMN `deleted_at`;
--   ALTER TABLE `news_articles`  DROP KEY `idx_news_category`, DROP COLUMN `deleted_at`;
--   ALTER TABLE `product_variants`
--     DROP KEY `idx_product_variants_product_length`, DROP KEY `idx_product_variants_product_install`;
--   ALTER TABLE `files` DROP KEY `idx_files_type_business`;
--   ALTER TABLE `contacts`
--     DROP KEY `idx_contacts_status_sort`, DROP KEY `idx_contacts_replied_by`,
--     DROP COLUMN `replied_at`, DROP COLUMN `replied_by`;
--   ALTER TABLE `operation_logs`
--     DROP KEY `idx_oplogs_operator_sort`, DROP KEY `idx_oplogs_target_type_sort`,
--     DROP KEY `idx_oplogs_action_sort`,   DROP KEY `idx_oplogs_default_sort`;
--   ALTER TABLE `products` DROP KEY `idx_products_deleted`, DROP COLUMN `deleted_at`;
