
CREATE TABLE IF NOT EXISTS users (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    name VARCHAR(100) NOT NULL,
    phone VARCHAR(20),
    company VARCHAR(255),
    role VARCHAR(50) DEFAULT 'USER',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME NOT NULL,
    updated_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- 系列表
CREATE TABLE IF NOT EXISTS series (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    description VARCHAR(500)
);

-- 材质表
CREATE TABLE IF NOT EXISTS materials (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL
);

-- 安装方式表
CREATE TABLE IF NOT EXISTS installation_methods (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL
);

-- 产品表
CREATE TABLE IF NOT EXISTS products (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    company_code VARCHAR(50) NOT NULL UNIQUE,
    name_cn VARCHAR(200) NOT NULL,
    name_en VARCHAR(200) NOT NULL,
    installation_method VARCHAR(50) NOT NULL,
    material VARCHAR(50) NOT NULL,
    series_id BIGINT NOT NULL,
    subtype VARCHAR(50),
    status VARCHAR(20) NOT NULL DEFAULT '正常',
    creator VARCHAR(50) NOT NULL,
    remark TEXT,
    image_path VARCHAR(500),
    created_at DATETIME NOT NULL,
    updated_at DATETIME,
    FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE
);

-- 产品表索引
CREATE INDEX IF NOT EXISTS idx_products_company_code ON products(company_code);
CREATE INDEX IF NOT EXISTS idx_products_material ON products(material);
CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
CREATE INDEX IF NOT EXISTS idx_products_series_id ON products(series_id);
