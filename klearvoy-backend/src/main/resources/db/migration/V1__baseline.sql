-- V1__baseline.sql
-- Klearvoy klearvoy_db 初始结构基线（2026-09 由现库 mysqldump 生成，Flyway 使用）
SET NAMES utf8mb4;


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
DROP TABLE IF EXISTS `case_projects`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `case_projects` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `description` text,
  `description_en` text,
  `image` varchar(500) DEFAULT NULL,
  `sector` varchar(50) NOT NULL,
  `sort_order` int(11) NOT NULL,
  `status` varchar(20) NOT NULL,
  `title` varchar(200) NOT NULL,
  `title_en` varchar(200) DEFAULT NULL,
  `updated_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `contacts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `contacts` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `admin_reply` text,
  `company` varchar(255) DEFAULT NULL,
  `created_at` datetime(6) DEFAULT NULL,
  `email` varchar(255) NOT NULL,
  `message` text NOT NULL,
  `name` varchar(100) NOT NULL,
  `phone` varchar(50) DEFAULT NULL,
  `status` varchar(20) DEFAULT NULL,
  `subject` varchar(500) DEFAULT NULL,
  `updated_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `files`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `files` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT COMMENT '主键ID，自增',
  `original_name` varchar(500) NOT NULL COMMENT '原始文件名',
  `file_name` varchar(500) NOT NULL COMMENT '存储文件名（UUID+后缀）',
  `file_url` varchar(500) NOT NULL COMMENT 'OSS访问URL',
  `file_path` varchar(500) NOT NULL COMMENT 'OSS存储路径（不含bucket）',
  `file_type` varchar(100) NOT NULL COMMENT '文件类型（MIME）',
  `business_type` varchar(50) NOT NULL COMMENT '业务类型（avatar/products/videos/document）',
  `business_id` varchar(100) DEFAULT NULL COMMENT '关联业务ID',
  `file_size` bigint(20) NOT NULL COMMENT '文件大小（字节）',
  `suffix` varchar(20) DEFAULT NULL COMMENT '文件后缀（.jpg/.mp4等）',
  `uploader_id` bigint(20) DEFAULT NULL COMMENT '上传者用户ID',
  `uploader_name` varchar(100) DEFAULT NULL COMMENT '上传者姓名',
  `created_at` datetime NOT NULL COMMENT '上传时间',
  `updated_at` datetime DEFAULT NULL COMMENT '更新时间',
  PRIMARY KEY (`id`),
  KEY `idx_files_business_type` (`business_type`) COMMENT '业务类型索引',
  KEY `idx_files_business_id` (`business_id`) COMMENT '业务ID索引',
  KEY `idx_files_uploader_id` (`uploader_id`) COMMENT '上传者ID索引'
) ENGINE=InnoDB  DEFAULT CHARSET=utf8mb4 COMMENT='文件元数据表';
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `installation_methods`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `installation_methods` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT COMMENT '主键ID，自增',
  `code` varchar(20) NOT NULL COMMENT '安装方式代码（如：LM、LQ、ZA、LJ、LT）',
  `name` varchar(100) NOT NULL COMMENT '安装方式名称（如：螺钉安装、粘接安装）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`)
) ENGINE=InnoDB  DEFAULT CHARSET=utf8mb4 COMMENT='安装方式字典表';
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `materials`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `materials` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT COMMENT '主键ID，自增',
  `code` varchar(20) NOT NULL COMMENT '材质代码（如：ZA-锌合金、SS-不锈钢、AL-铝合金、BR-黄铜）',
  `name` varchar(100) NOT NULL COMMENT '材质名称（如：锌合金、不锈钢）',
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`)
) ENGINE=InnoDB  DEFAULT CHARSET=utf8mb4 COMMENT='材质字典表';
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `news_articles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `news_articles` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `category` varchar(50) NOT NULL,
  `content` text,
  `content_en` text,
  `created_at` datetime(6) NOT NULL,
  `featured` bit(1) NOT NULL,
  `image` varchar(500) DEFAULT NULL,
  `published_at` datetime(6) DEFAULT NULL,
  `sort_order` int(11) NOT NULL,
  `status` varchar(20) NOT NULL,
  `summary` text,
  `summary_en` text,
  `title` varchar(200) NOT NULL,
  `title_en` varchar(200) DEFAULT NULL,
  `updated_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `operation_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `operation_logs` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `action` varchar(20) NOT NULL,
  `created_at` datetime(6) NOT NULL,
  `detail` text,
  `ip` varchar(50) DEFAULT NULL,
  `operator_id` bigint(20) DEFAULT NULL,
  `operator_name` varchar(100) DEFAULT NULL,
  `target_id` bigint(20) DEFAULT NULL,
  `target_name` varchar(500) DEFAULT NULL,
  `target_type` varchar(30) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB  DEFAULT CHARSET=utf8mb4;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `product_images`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `product_images` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `created_at` datetime(6) NOT NULL,
  `image_path` varchar(500) NOT NULL,
  `sort_order` int(11) DEFAULT NULL,
  `product_id` bigint(20) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `FKqnq71xsohugpqwf3c9gxmsuy` (`product_id`),
  CONSTRAINT `FKqnq71xsohugpqwf3c9gxmsuy` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
) ENGINE=InnoDB  DEFAULT CHARSET=utf8mb4;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `products`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `products` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT COMMENT '主键ID，自增',
  `company_code` varchar(50) NOT NULL COMMENT '公司产品编码（如：LM-ZA-1001）',
  `name_cn` varchar(200) NOT NULL COMMENT '产品名称（中文）',
  `name_en` varchar(200) NOT NULL COMMENT '产品名称（英文）',
  `installation_method` varchar(50) NOT NULL COMMENT '安装方式代码',
  `material` varchar(50) NOT NULL COMMENT '材质代码',
  `series_id` bigint(20) NOT NULL COMMENT '系列ID（关联series表）',
  `subtype` varchar(50) DEFAULT NULL COMMENT '子类型（如：1条形、2条形、1旋钮）',
  `status` varchar(20) NOT NULL DEFAULT '正常' COMMENT '产品状态：正常/测试中/停产',
  `creator` varchar(50) NOT NULL COMMENT '创建人姓名',
  `remark` text COMMENT '备注说明（如：工厂推荐新品、样品测试中）',
  `image_path` varchar(500) DEFAULT NULL COMMENT '产品图片路径',
  `created_at` datetime NOT NULL COMMENT '创建日期',
  `updated_at` datetime DEFAULT NULL COMMENT '更新日期',
  `image_paths` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `company_code` (`company_code`),
  KEY `idx_products_company_code` (`company_code`) COMMENT '我司编码索引',
  KEY `idx_products_material` (`material`) COMMENT '材质索引',
  KEY `idx_products_status` (`status`) COMMENT '状态索引',
  KEY `idx_products_series_id` (`series_id`) COMMENT '系列ID索引',
  CONSTRAINT `products_ibfk_1` FOREIGN KEY (`series_id`) REFERENCES `series` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB  DEFAULT CHARSET=utf8mb4 COMMENT='产品主数据表';
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `series`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `series` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT COMMENT '主键ID，自增',
  `name` varchar(100) NOT NULL COMMENT '系列名称（如：1条形、2条形、Gola C型）',
  `description` varchar(500) DEFAULT NULL COMMENT '系列描述说明',
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB  DEFAULT CHARSET=utf8mb4 COMMENT='产品系列表';
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `system_settings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `system_settings` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `description` varchar(500) DEFAULT NULL,
  `label` varchar(255) DEFAULT NULL,
  `setting_group` varchar(50) NOT NULL,
  `setting_key` varchar(100) NOT NULL,
  `setting_type` varchar(20) NOT NULL,
  `setting_value` text,
  `updated_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UK_nm18l4pyovtvd8y3b3x0l2y64` (`setting_key`)
) ENGINE=InnoDB  DEFAULT CHARSET=utf8mb4;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `users` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `email` varchar(255) NOT NULL,
  `password` varchar(255) NOT NULL,
  `name` varchar(100) NOT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `company` varchar(255) DEFAULT NULL,
  `role` varchar(50) DEFAULT 'USER',
  `enabled` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL,
  `updated_at` datetime DEFAULT NULL,
  `country` varchar(100) DEFAULT NULL COMMENT '国家/地区',
  `position` varchar(100) DEFAULT NULL COMMENT '职位',
  `source_channel` varchar(100) DEFAULT NULL COMMENT '了解渠道',
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  KEY `idx_users_email` (`email`) COMMENT '邮箱索引，加速登录查询'
) ENGINE=InnoDB  DEFAULT CHARSET=utf8mb4;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

