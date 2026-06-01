-- ==============================================
-- Klearvoy 数据库初始化脚本
-- 包含用户表和产品相关表结构
-- ==============================================

-- ==============================================
-- 用户表 (users)
-- 存储系统用户信息
-- ==============================================
CREATE TABLE IF NOT EXISTS users (
                                     id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
                                     email VARCHAR(255) NOT NULL UNIQUE COMMENT '用户邮箱，用于登录',
                                     password VARCHAR(255) NOT NULL COMMENT '加密后的密码',
                                     name VARCHAR(100) NOT NULL COMMENT '用户姓名',
                                     phone VARCHAR(20) COMMENT '联系电话',
                                     company VARCHAR(255) COMMENT '所属公司',
                                     role VARCHAR(50) DEFAULT 'USER' COMMENT '用户角色：ADMIN/USER',
                                     enabled BOOLEAN NOT NULL DEFAULT TRUE COMMENT '是否启用',
                                     created_at DATETIME NOT NULL COMMENT '创建时间',
                                     updated_at DATETIME COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户信息表';
-- 删除旧索引（MySQL 8.0.29+ 支持 IF EXISTS，老版本用 ALTER TABLE 更安全）
-- DROP INDEX IF EXISTS idx_users_email ON users;
CREATE INDEX idx_users_email ON users(email) COMMENT '邮箱索引，加速登录查询';

-- 采购商画像字段（B2B 外贸）
ALTER TABLE users ADD COLUMN IF NOT EXISTS country VARCHAR(100) COMMENT '国家/地区';
ALTER TABLE users ADD COLUMN IF NOT EXISTS position VARCHAR(100) COMMENT '职位';
ALTER TABLE users ADD COLUMN IF NOT EXISTS source_channel VARCHAR(100) COMMENT '了解渠道';



-- ==============================================
-- 系列表 (series)
-- 用于管理产品系列分类
-- ==============================================
CREATE TABLE IF NOT EXISTS series (
                                      id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
                                      name VARCHAR(100) NOT NULL UNIQUE COMMENT '系列名称（如：1条形、2条形、Gola C型）',
                                      description VARCHAR(500) COMMENT '系列描述说明'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品系列表';

-- ==============================================
-- 材质表 (materials)
-- 用于管理产品材质字典
-- ==============================================
CREATE TABLE IF NOT EXISTS materials (
                                         id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
                                         code VARCHAR(20) NOT NULL UNIQUE COMMENT '材质代码（如：ZA-锌合金、SS-不锈钢、AL-铝合金、BR-黄铜）',
                                         name VARCHAR(100) NOT NULL COMMENT '材质名称（如：锌合金、不锈钢）'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='材质字典表';

-- ==============================================
-- 安装方式表 (installation_methods)
-- 用于管理产品安装方式字典
-- ==============================================
CREATE TABLE IF NOT EXISTS installation_methods (
                                                    id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
                                                    code VARCHAR(20) NOT NULL UNIQUE COMMENT '安装方式代码（如：LM、LQ、ZA、LJ、LT）',
                                                    name VARCHAR(100) NOT NULL COMMENT '安装方式名称（如：螺钉安装、粘接安装）'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='安装方式字典表';

-- ==============================================
-- 产品表 (products)
-- 产品主数据表，存储所有五金产品信息
-- ==============================================
CREATE TABLE IF NOT EXISTS products (
                                        id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
                                        company_code VARCHAR(50) NOT NULL UNIQUE COMMENT '公司产品编码（如：LM-ZA-1001）',
                                        name_cn VARCHAR(200) NOT NULL COMMENT '产品名称（中文）',
                                        name_en VARCHAR(200) NOT NULL COMMENT '产品名称（英文）',
                                        installation_method VARCHAR(50) NOT NULL COMMENT '安装方式代码',
                                        material VARCHAR(50) NOT NULL COMMENT '材质代码',
                                        series_id BIGINT NOT NULL COMMENT '系列ID（关联series表）',
                                        subtype VARCHAR(50) COMMENT '子类型（如：1条形、2条形、1旋钮）',
                                        status VARCHAR(20) NOT NULL DEFAULT '正常' COMMENT '产品状态：正常/测试中/停产',
                                        creator VARCHAR(50) NOT NULL COMMENT '创建人姓名',
                                        remark TEXT COMMENT '备注说明（如：工厂推荐新品、样品测试中）',
                                        image_path VARCHAR(500) COMMENT '产品图片路径',
                                        created_at DATETIME NOT NULL COMMENT '创建日期',
                                        updated_at DATETIME COMMENT '更新日期',
                                        FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品主数据表';

-- ==============================================
-- 产品表索引（先删后建，使用 ALTER TABLE 兼容所有 MySQL 8.0 版本）
-- ==============================================
ALTER TABLE products DROP INDEX IF EXISTS idx_products_company_code;
CREATE INDEX idx_products_company_code ON products(company_code) COMMENT '我司编码索引';

ALTER TABLE products DROP INDEX IF EXISTS idx_products_material;
CREATE INDEX idx_products_material ON products(material) COMMENT '材质索引';

ALTER TABLE products DROP INDEX IF EXISTS idx_products_status;
CREATE INDEX idx_products_status ON products(status) COMMENT '状态索引';

ALTER TABLE products DROP INDEX IF EXISTS idx_products_series_id;
CREATE INDEX idx_products_series_id ON products(series_id) COMMENT '系列ID索引';


-- ==============================================
-- 文件表 (files)
-- 存储上传到OSS的文件元数据
-- ==============================================
CREATE TABLE IF NOT EXISTS files (
                                     id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
                                     original_name VARCHAR(500) NOT NULL COMMENT '原始文件名',
                                     file_name VARCHAR(500) NOT NULL COMMENT '存储文件名（UUID+后缀）',
                                     file_url VARCHAR(500) NOT NULL COMMENT 'OSS访问URL',
                                     file_path VARCHAR(500) NOT NULL COMMENT 'OSS存储路径（不含bucket）',
                                     file_type VARCHAR(100) NOT NULL COMMENT '文件类型（MIME）',
                                     business_type VARCHAR(50) NOT NULL COMMENT '业务类型（avatar/products/videos/document）',
                                     business_id VARCHAR(100) COMMENT '关联业务ID',
                                     file_size BIGINT NOT NULL COMMENT '文件大小（字节）',
                                     suffix VARCHAR(20) COMMENT '文件后缀（.jpg/.mp4等）',
                                     uploader_id BIGINT COMMENT '上传者用户ID',
                                     uploader_name VARCHAR(100) COMMENT '上传者姓名',
                                     created_at DATETIME NOT NULL COMMENT '上传时间',
                                     updated_at DATETIME COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='文件元数据表';

-- ==============================================
-- 文件表索引（先删后建）
-- ==============================================
ALTER TABLE files DROP INDEX IF EXISTS idx_files_business_type;
CREATE INDEX idx_files_business_type ON files(business_type) COMMENT '业务类型索引';

ALTER TABLE files DROP INDEX IF EXISTS idx_files_business_id;
CREATE INDEX idx_files_business_id ON files(business_id) COMMENT '业务ID索引';

ALTER TABLE files DROP INDEX IF EXISTS idx_files_uploader_id;
CREATE INDEX idx_files_uploader_id ON files(uploader_id) COMMENT '上传者ID索引';
