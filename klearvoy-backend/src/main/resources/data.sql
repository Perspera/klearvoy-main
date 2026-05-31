-- ==============================================
-- Klearvoy 数据库初始化数据脚本
-- 包含系列、材质、安装方式等基础数据
-- ==============================================

-- ==============================================
-- 系列数据
-- ==============================================
INSERT IGNORE INTO series (id, name, description) VALUES (1, '1条形', '单条形拉手系列');
INSERT IGNORE INTO series (id, name, description) VALUES (2, '2条形', '双条形拉手系列');
INSERT IGNORE INTO series (id, name, description) VALUES (3, 'Gola C型', 'C型拉手系列');
INSERT IGNORE INTO series (id, name, description) VALUES (4, '旋钮', '旋钮拉手系列');
INSERT IGNORE INTO series (id, name, description) VALUES (5, '嵌入式', '嵌入式拉手系列');
INSERT IGNORE INTO series (id, name, description) VALUES (6, '隐藏式', '隐藏式拉手系列');

-- ==============================================
-- 材质数据
-- ==============================================
INSERT IGNORE INTO materials (code, name) VALUES ('ZA', '锌合金');
INSERT IGNORE INTO materials (code, name) VALUES ('SS', '不锈钢');
INSERT IGNORE INTO materials (code, name) VALUES ('AL', '铝合金');
INSERT IGNORE INTO materials (code, name) VALUES ('BR', '黄铜');
INSERT IGNORE INTO materials (code, name) VALUES ('PL', '塑料');
INSERT IGNORE INTO materials (code, name) VALUES ('WO', '实木');

-- ==============================================
-- 安装方式数据
-- ==============================================
INSERT IGNORE INTO installation_methods (code, name) VALUES ('LM', '螺钉安装');
INSERT IGNORE INTO installation_methods (code, name) VALUES ('LQ', '粘接安装');
INSERT IGNORE INTO installation_methods (code, name) VALUES ('ZA', '自攻螺丝安装');
INSERT IGNORE INTO installation_methods (code, name) VALUES ('LJ', '铆钉安装');
INSERT IGNORE INTO installation_methods (code, name) VALUES ('LT', '卡扣安装');
INSERT IGNORE INTO installation_methods (code, name) VALUES ('WL', '无孔安装');

-- ==============================================
-- 演示产品数据
-- 产品编码规则: 安装方式-材质-序号
-- ==============================================
INSERT IGNORE INTO products (company_code, name_cn, name_en, installation_method, material, series_id, subtype, status, creator, remark, created_at) VALUES
('LM-ZA-1001', '现代简约拉手 A款', 'Modern Minimalist Handle Type A', 'LM', 'ZA', 1, '1条形', '正常', 'Admin', '热销款，适合现代简约风格橱柜', NOW()),
('LM-ZA-1002', '经典欧式拉手 B款', 'Classic European Handle Type B', 'LM', 'ZA', 1, '1条形', '正常', 'Admin', '欧式设计，适合古典风格家具', NOW()),
('LQ-SS-2001', '不锈钢双条拉手', 'Stainless Steel Double Bar Handle', 'LQ', 'SS', 2, '2条形', '正常', 'Admin', '不锈钢材质，防腐蚀性能优异', NOW()),
('LM-AL-3001', '铝合金C型拉手', 'Aluminum C-Shape Handle', 'LM', 'AL', 3, 'Gola C型', '正常', 'Admin', '轻量化设计，适合高端橱柜', NOW()),
('ZA-BR-4001', '黄铜旋钮 Classic', 'Brass Knob Classic', 'ZA', 'BR', 4, '旋钮', '正常', 'Admin', '黄铜材质，复古风格', NOW()),
('LM-ZA-4002', '锌合金旋钮 Modern', 'Zinc Alloy Knob Modern', 'LM', 'ZA', 4, '旋钮', '正常', 'Admin', '现代风格旋钮，多种表面处理可选', NOW()),
('LJ-AL-5001', '铝合金嵌入式拉手', 'Aluminum Recessed Handle', 'LJ', 'AL', 5, '嵌入式', '正常', 'Admin', '嵌入式设计，节省空间', NOW()),
('LT-SS-6001', '不锈钢隐藏式拉手', 'Stainless Steel Concealed Handle', 'LT', 'SS', 6, '隐藏式', '正常', 'Admin', '隐藏式设计，极简风格首选', NOW()),
('LM-ZA-1003', '北欧风格拉手 C款', 'Nordic Style Handle Type C', 'LM', 'ZA', 1, '1条形', '正常', 'Admin', '2026年新款，北欧简约设计', NOW()),
('LQ-AL-2002', '铝合金双条拉手 Plus', 'Aluminum Double Bar Handle Plus', 'LQ', 'AL', 2, '2条形', '正常', 'Admin', '工厂推荐新品，承重力强', NOW());
