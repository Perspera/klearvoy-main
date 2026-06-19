-- ==============================================
-- Klearvoy 数据库初始化脚本
-- 可重复执行（所有建表使用 IF NOT EXISTS）
-- 索引均内联在建表语句中，避免重复创建报错
-- ==============================================

-- ==============================================
-- 用户表 (users)
-- 存储系统用户信息
-- ==============================================
CREATE TABLE IF NOT EXISTS users (
    id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
    email VARCHAR(255) NOT NULL UNIQUE COMMENT '用户邮箱，用于登录（UNIQUE自动建索引）',
    password VARCHAR(255) NOT NULL COMMENT '加密后的密码',
    name VARCHAR(100) NOT NULL COMMENT '用户姓名',
    phone VARCHAR(20) COMMENT '联系电话',
    company VARCHAR(255) COMMENT '所属公司',
    country VARCHAR(100) COMMENT '国家/地区',
    position VARCHAR(100) COMMENT '职位',
    source_channel VARCHAR(100) COMMENT '了解渠道',
    role VARCHAR(50) DEFAULT 'USER' COMMENT '用户角色：ADMIN/USER',
    enabled BOOLEAN NOT NULL DEFAULT TRUE COMMENT '是否启用',
    created_at DATETIME NOT NULL COMMENT '创建时间',
    updated_at DATETIME COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户信息表';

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
-- 案例表 (case_projects)
-- 存储成功案例/项目展示数据
-- ==============================================
CREATE TABLE IF NOT EXISTS case_projects (
    id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
    title VARCHAR(200) NOT NULL COMMENT '案例标题（中文）',
    title_en VARCHAR(200) COMMENT '案例标题（英文）',
    description TEXT COMMENT '案例描述（中文）',
    description_en TEXT COMMENT '案例描述（英文）',
    sector VARCHAR(50) NOT NULL COMMENT '行业分类：office/hotel/hospital/education/residential/retail',
    image VARCHAR(500) COMMENT '封面图片URL',
    status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED' COMMENT '状态：PUBLISHED/DRAFT',
    sort_order INT NOT NULL DEFAULT 0 COMMENT '排序序号',
    created_at DATETIME NOT NULL COMMENT '创建时间',
    updated_at DATETIME COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='案例项目表';

-- ==============================================
-- 新闻表 (news_articles)
-- 存储新闻动态数据
-- ==============================================
CREATE TABLE IF NOT EXISTS news_articles (
    id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
    title VARCHAR(200) NOT NULL COMMENT '新闻标题（中文）',
    title_en VARCHAR(200) COMMENT '新闻标题（英文）',
    summary TEXT COMMENT '摘要（中文）',
    summary_en TEXT COMMENT '摘要（英文）',
    content TEXT COMMENT '正文内容（中文）',
    content_en TEXT COMMENT '正文内容（英文）',
    category VARCHAR(50) NOT NULL COMMENT '分类：product/exhibition/company/industry',
    image VARCHAR(500) COMMENT '封面图片URL',
    status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED' COMMENT '状态：PUBLISHED/DRAFT',
    featured BOOLEAN NOT NULL DEFAULT FALSE COMMENT '是否精选/置顶',
    sort_order INT NOT NULL DEFAULT 0 COMMENT '排序序号',
    published_at DATETIME COMMENT '发布时间',
    created_at DATETIME NOT NULL COMMENT '创建时间',
    updated_at DATETIME COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='新闻文章表';

-- ==============================================
-- 产品表 (products)
-- 产品主数据表，存储所有五金产品信息
-- ==============================================
CREATE TABLE IF NOT EXISTS products (
    id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
    company_code VARCHAR(50) NOT NULL UNIQUE COMMENT '公司产品编码（UNIQUE自动建索引）',
    name_cn VARCHAR(200) NOT NULL COMMENT '产品名称（中文）',
    name_en VARCHAR(200) NOT NULL COMMENT '产品名称（英文）',
    installation_method VARCHAR(50) NOT NULL COMMENT '安装方式代码',
    material VARCHAR(50) NOT NULL COMMENT '材质代码',
    series_id BIGINT NOT NULL COMMENT '系列ID（FOREIGN KEY自动建索引）',
    subtype VARCHAR(50) COMMENT '子类型（如：1条形、2条形、1旋钮）',
    status VARCHAR(20) NOT NULL DEFAULT '正常' COMMENT '产品状态：正常/测试中/停产',
    creator VARCHAR(50) NOT NULL COMMENT '创建人姓名',
    remark TEXT COMMENT '备注说明（如：工厂推荐新品、样品测试中）',
    image_path VARCHAR(500) COMMENT '产品封面图片路径',
    image_paths JSON COMMENT '产品多图路径 (JSON数组)',
    created_at DATETIME NOT NULL COMMENT '创建日期',
    updated_at DATETIME COMMENT '更新日期',
    FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE,
    INDEX idx_products_material (material) COMMENT '材质索引，加速按材质筛选',
    INDEX idx_products_status (status) COMMENT '状态索引，加速按状态筛选'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='产品主数据表';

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
    updated_at DATETIME COMMENT '更新时间',
    INDEX idx_files_business_type (business_type) COMMENT '业务类型索引',
    INDEX idx_files_business_id (business_id) COMMENT '业务ID索引',
    INDEX idx_files_uploader_id (uploader_id) COMMENT '上传者ID索引'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='文件元数据表';

-- ==============================================
-- 系统设置表 (system_settings)
-- 存储系统配置项（key-value模式），支持分组管理
-- ==============================================
CREATE TABLE IF NOT EXISTS system_settings (
    id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
    setting_key VARCHAR(100) NOT NULL UNIQUE COMMENT '设置键名（如：site_name, contact_email）',
    setting_value TEXT COMMENT '设置值',
    setting_type VARCHAR(20) NOT NULL DEFAULT 'STRING' COMMENT '值类型：STRING/NUMBER/BOOLEAN',
    setting_group VARCHAR(50) NOT NULL DEFAULT 'SITE' COMMENT '分组：SITE/UPLOAD/SECURITY',
    label VARCHAR(255) COMMENT '中文标签（如：网站名称）',
    description VARCHAR(500) COMMENT '字段说明',
    updated_at DATETIME COMMENT '最后修改时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='系统设置表';

-- ==============================================
-- 操作日志表 (operation_logs)
-- 记录管理员操作审计日志
-- ==============================================
CREATE TABLE IF NOT EXISTS operation_logs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
    operator_id BIGINT COMMENT '操作人ID',
    operator_name VARCHAR(100) COMMENT '操作人姓名',
    action VARCHAR(20) NOT NULL COMMENT '操作动作：CREATE/UPDATE/DELETE/LOGIN/REGISTER/EXPORT',
    target_type VARCHAR(30) NOT NULL COMMENT '目标类型：PRODUCT/CONTACT/USER/SERIES/MATERIAL/INSTALL_METHOD/FILE/SETTING',
    target_id BIGINT COMMENT '目标ID',
    target_name VARCHAR(500) COMMENT '目标名称',
    detail TEXT COMMENT '操作详情（中文描述）',
    ip VARCHAR(50) COMMENT '客户端IP',
    created_at DATETIME NOT NULL COMMENT '操作时间',
    INDEX idx_logs_operator (operator_id),
    INDEX idx_logs_action (action),
    INDEX idx_logs_target_type (target_type),
    INDEX idx_logs_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='操作日志表';

-- ==============================================
-- 联系表单表 (contacts)
-- 存储网站联系表单提交数据
-- ==============================================
CREATE TABLE IF NOT EXISTS contacts (
    id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '主键ID，自增',
    name VARCHAR(100) NOT NULL COMMENT '联系人姓名',
    email VARCHAR(255) NOT NULL COMMENT '联系人邮箱',
    phone VARCHAR(50) COMMENT '联系电话',
    company VARCHAR(255) COMMENT '公司名称',
    subject VARCHAR(500) COMMENT '留言主题',
    message TEXT NOT NULL COMMENT '留言内容',
    status VARCHAR(20) DEFAULT 'PENDING' COMMENT '处理状态：PENDING/REPLIED/CLOSED',
    admin_reply TEXT COMMENT '管理员回复内容',
    created_at DATETIME NOT NULL COMMENT '提交时间',
    updated_at DATETIME COMMENT '更新时间'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='联系表单数据表';
