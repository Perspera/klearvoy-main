-- V3__add_user_token_version.sql
-- 目的：JWT 撤销机制（OP-33）。此前 logout/改密后旧 token 在 24h 有效期内仍然可用——
--   filter 每请求重载用户，但只校验签名与过期，无任何服务端撤销依据。
--   加 token_version 后：签发时把当前版本写进 JWT 的 ver 声明；filter 每请求比对
--   声明与 users.token_version，不一致即拒绝；改密/重置密码时版本 +1，全部旧 token 即时失效。
-- 影响：users 表加一列；存量 token 无 ver 声明，按 0 处理、存量行默认 0 —— 平滑发布，无强制重登。
-- 回滚：ALTER TABLE `users` DROP COLUMN `token_version`;

ALTER TABLE `users`
  ADD COLUMN `token_version` BIGINT NOT NULL DEFAULT 0 COMMENT 'JWT 撤销版本号：签发进 ver 声明，改密/重置密码时 +1 使旧 token 失效' AFTER `password`;
