-- V25__add_contact_version.sql
-- 目的：给联系表单加乐观锁版本号（OP-44 遗留）。
--   背景：V6 当时把 contacts 排除在外（"单字段状态流转"），但处理动作是
--   findById → 改字段 → save：两个管理员同时处理同一条留言时，后提交者会静默覆盖
--   前者的 admin_reply / status / replied_by / replied_at，两边都显示"更新成功"。
--   本脚本只加列，不改状态取值域——**存量脏状态值（如历史 REPLIED）照常可读**，
--   状态白名单只在写入路径生效（见 ContactService#updateContactStatus）。
-- 为什么 NOT NULL DEFAULT 0：@Version 是 Long（包装类型），Hibernate 对 NULL 版本视为
--   "尚未持久化"，存量行必须显式给 0，否则首次更新会走 insert 分支而不是 update。
-- 影响：contacts 表加一列；存量行 version=0，行为与改动前一致（首次保存时正常 +1）。
-- 回滚：ALTER TABLE `contacts` DROP COLUMN `version`;

ALTER TABLE `contacts` ADD COLUMN `version` BIGINT NOT NULL DEFAULT 0 COMMENT '乐观锁版本号（OP-44）';
