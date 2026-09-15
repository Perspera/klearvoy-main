-- V5__add_file_sensitive_flag.sql
-- 目的：敏感文档私有化（OP-48 遗留 / C6 后半）。
--   背景：含密钥/凭据的文档（部署配置、口令清单、密钥导出等）此前和产品图一样落进公共读桶，
--   拿到 URL 就能永久读取——URL 会出现在浏览器历史、日志、转发消息里，一旦泄露无法吊销。
--   做法：files 加 sensitive 标记；标记为敏感的文件写入**私有 bucket**，file_url 置 NULL
--   （不给任何可直接访问的地址），只能经鉴权端点换取 10 分钟有效的预签名下载链接。
-- 为什么必须独立桶而不是换前缀：OSS 的 ACL 是**桶级**的。公共读桶里把对象放到 private/ 前缀下，
--   它依然是公共读的——"换个前缀"给的是心理安慰，不是访问控制。
-- 影响：files 加一列；file_url 放开 NOT NULL（敏感文件没有公开 URL）。存量行 sensitive=0，
--   行为与改动前完全一致 —— 平滑发布，无数据迁移。
-- 回滚：UPDATE `files` SET `sensitive` = 0; 然后
--   ALTER TABLE `files` DROP COLUMN `sensitive`;
--   ALTER TABLE `files` MODIFY COLUMN `file_url` varchar(500) NOT NULL COMMENT 'OSS访问URL';
--   （回滚前须先确认没有 file_url 为 NULL 的敏感行，否则第二条会失败）

ALTER TABLE `files`
  ADD COLUMN `sensitive` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否敏感（含密钥/凭据的文档）：1=存私有bucket且不暴露公开URL' AFTER `uploader_name`;

ALTER TABLE `files`
  MODIFY COLUMN `file_url` varchar(500) NULL COMMENT 'OSS访问URL；敏感文件为NULL（仅可通过预签名下载）';

-- 敏感文件按标记检索（对账/审计时最常用的过滤条件）
ALTER TABLE `files`
  ADD KEY `idx_files_sensitive` (`sensitive`);
