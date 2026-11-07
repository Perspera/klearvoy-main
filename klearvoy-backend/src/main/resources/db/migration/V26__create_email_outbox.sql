-- V26__create_email_outbox.sql
-- 目的：OP-127 审核邮件的发送队列。注册与审核先落库，信写进这张表，
--   由调度器另开线程投递。SMTP 超时、拒信、没配主机都不得回滚 users 行。
-- 影响：只建 email_outbox。不含 DROP / DELETE / TRUNCATE。
-- 幂等：Flyway 每版只跑一次。dedupe_key 唯一，同一封信重复入队会被拒绝。
-- 回滚：DROP TABLE `email_outbox`;
--
-- dedupe_key 存的是逻辑键的 SHA-256（64 位十六进制），不是原文。
-- 逻辑键含邮箱，最长会超过 InnoDB 唯一索引能稳妥容纳的宽度；哈希定长，冲突空间可忽略。
-- 人读哪封信看 recipient / kind / subject，不看这列。

SET NAMES utf8mb4;

CREATE TABLE `email_outbox` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `dedupe_key` VARCHAR(64) NOT NULL COMMENT '逻辑键的 SHA-256，防同一封信入队两次',
  `kind` VARCHAR(32) NOT NULL COMMENT 'PENDING_REVIEW / ACCOUNT_ENABLED / ACCOUNT_DISABLED',
  `recipient` VARCHAR(255) NOT NULL,
  `subject` VARCHAR(255) NOT NULL,
  `body` TEXT NOT NULL,
  `status` VARCHAR(16) NOT NULL COMMENT 'PENDING / SENT / FAILED',
  `attempts` INT NOT NULL DEFAULT 0,
  `last_error` VARCHAR(500) DEFAULT NULL,
  `created_at` DATETIME NOT NULL,
  `sent_at` DATETIME DEFAULT NULL,
  `next_attempt_at` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_email_outbox_dedupe` (`dedupe_key`),
  KEY `idx_email_outbox_due` (`status`, `next_attempt_at`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='审核邮件队列（OP-127）';
