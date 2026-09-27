-- V12__add_default_sort_indexes.sql
-- 目的：为三张表的**默认排序**补覆盖索引，消除全表扫描 + filesort（架构评审 P0-3 / A-25）。
--   背景：后台与前台列表都按固定顺序翻页（分页必须有确定顺序，见 common/StableSort），
--   但 baseline 里没有任何索引能支撑这些 ORDER BY —— 于是每条列表查询都退化成
--   `type=ALL` + `Using filesort`：先全表读进内存、再排序，最后才 LIMIT 20。
--   表小的时候看不出差别，一旦到万行级，首页一次列表就是一次全表排序。
--
-- 影响：**纯加索引，不改任何列、不动数据**。存量查询结果完全不变（索引只影响执行计划）；
--   写入侧有轻微成本（每张表多一棵 B+ 树需要维护），相对读收益可忽略。
-- 风险：大表加索引会锁表（MySQL 8 的 `ALGORITHM=INPLACE` 期间仍允许并发读，但写会等待）。
--   目标表当前行数都很小（本机 products 15 行、news/case 各 0 行），实际是瞬时完成。
--   若现网表已很大，请放到低峰期执行。
-- 回滚：DROP INDEX `idx_<表>_<后缀>` ON `<表>`;（逐条执行，见文末）

-- ─────────────────────────────────────────────────────────────────────────────
-- 索引设计：为什么是这几列、顺序为什么这么排
-- ─────────────────────────────────────────────────────────────────────────────
-- 1) products：后台列表 `StableSort.descending("createdAt")` → `ORDER BY created_at DESC, id DESC`
--    （ProductService:351 走 `findAll(pageable)`）。
--    MySQL 8 支持真正的**降序索引**，直接把两列都声明成 DESC，优化器即可用索引顺序直接取数，
--    彻底免掉 filesort。**不带 status 前缀**是刻意的：后台列表不加状态过滤（全量翻页），
--    而 status 的区分度很低（"正常/测试中/停产"），前置它会让优化器无法用索引满足排序。
-- 2) news_articles：两种排序形态，各给一条索引 ——
--    · 后台分页：`ORDER BY created_at DESC, id DESC`          → idx_news_default_sort
--    · 前台已发布：`WHERE status='PUBLISHED' ORDER BY sort_order ASC,
--                  published_at DESC, created_at DESC`（OP-14 口径）
--      → idx_news_published_sort。status 作**等值前缀**、其余按 ORDER BY 顺序，
--      使过滤 + 排序一次性由索引完成。
-- 3) case_projects：同理两条 ——
--    · 后台分页：`ORDER BY created_at DESC, id DESC`          → idx_case_default_sort
--    · 前台已发布：`WHERE status='PUBLISHED' ORDER BY sort_order ASC, created_at DESC`
--      → idx_case_published_sort
--
-- 为什么 id 要跟着 created_at（而不是只建 created_at）：created_at 在 products 里是**秒级**
--   `datetime`、在 news/case 里是 `datetime(6)`，都**不保证唯一**。批量导入 / 并发写入落在
--   同一秒（或同一微秒）即并列，而并列部分的相对顺序由执行计划决定 → 翻页时同一行可能重复
--   出现或被跳过（OP-95 的完整口径）。`StableSort` 追加主键 id 作为唯一兜底键，索引必须把
--   id 一起带上，否则"排序确定"只在应用层成立、索引层仍会退化成 filesort。
-- ─────────────────────────────────────────────────────────────────────────────

-- products：后台列表默认排序
ALTER TABLE `products`
  ADD KEY `idx_products_default_sort` (`created_at` DESC, `id` DESC) COMMENT '后台列表默认排序（created_at DESC, id DESC）';

-- news_articles：后台分页默认排序
ALTER TABLE `news_articles`
  ADD KEY `idx_news_default_sort` (`created_at` DESC, `id` DESC) COMMENT '后台分页默认排序（created_at DESC, id DESC）';

-- news_articles：前台已发布列表（status 等值 + 展示序）
ALTER TABLE `news_articles`
  ADD KEY `idx_news_published_sort` (`status`, `sort_order`, `published_at` DESC, `created_at` DESC) COMMENT '前台已发布列表（OP-14 排序口径）';

-- case_projects：后台分页默认排序
ALTER TABLE `case_projects`
  ADD KEY `idx_case_default_sort` (`created_at` DESC, `id` DESC) COMMENT '后台分页默认排序（created_at DESC, id DESC）';

-- case_projects：前台已发布列表（status 等值 + 展示序）
ALTER TABLE `case_projects`
  ADD KEY `idx_case_published_sort` (`status`, `sort_order`, `created_at` DESC) COMMENT '前台已发布列表';

-- 回滚（逐条执行）：
--   DROP INDEX `idx_products_default_sort`  ON `products`;
--   DROP INDEX `idx_news_default_sort`      ON `news_articles`;
--   DROP INDEX `idx_news_published_sort`    ON `news_articles`;
--   DROP INDEX `idx_case_default_sort`      ON `case_projects`;
--   DROP INDEX `idx_case_published_sort`    ON `case_projects`;
