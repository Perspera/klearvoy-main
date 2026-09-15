-- V6__add_optimistic_lock_version.sql
-- 目的：为后台可编辑的内容表加乐观锁版本号（OP-49 遗留）。
--   背景：后台是"先查后改"的更新路径，两人同时打开同一条记录编辑时，后提交者会静默
--   覆盖前者的全部改动，而两边界面都显示"保存成功"。光靠 Hibernate 的 @Version 挡不住
--   这种覆盖（事务内读到的版本永远是最新的），必须让客户端把"我读到的版本"带回来比对，
--   服务层不一致即 409（见 common/VersionGuard 与 GlobalExceptionHandler）。
-- 为什么 NOT NULL DEFAULT 0：@Version 是 Long（包装类型），Hibernate 对 NULL 版本视为
--   "尚未持久化"。存量行必须显式给 0，否则第一次更新会走 insert 分支而不是 update。
-- 影响：6 张表各加一列；存量行 version=0，行为与改动前一致（首次保存时正常 +1）。
-- 范围：只覆盖后台有完整编辑表单的内容表。system_settings 是 key-value 批量提交、
--   users/contacts 是单字段状态流转、files/operation_logs 无并发编辑语义，本次不加。
-- 回滚：ALTER TABLE `<表>` DROP COLUMN `version`;（逐表执行）

ALTER TABLE `products`           ADD COLUMN `version` BIGINT NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（OP-49）';
ALTER TABLE `news_articles`      ADD COLUMN `version` BIGINT NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（OP-49）';
ALTER TABLE `case_projects`      ADD COLUMN `version` BIGINT NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（OP-49）';
ALTER TABLE `series`             ADD COLUMN `version` BIGINT NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（OP-49）';
ALTER TABLE `materials`          ADD COLUMN `version` BIGINT NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（OP-49）';
ALTER TABLE `installation_methods` ADD COLUMN `version` BIGINT NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（OP-49）';
