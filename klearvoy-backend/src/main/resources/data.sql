-- ==============================================
-- Klearvoy 数据库初始化数据脚本
-- 包含系列、材质、安装方式等基础数据
-- ==============================================

-- ==============================================
-- 系列数据
-- ==============================================
INSERT INTO series (id, name, description) VALUES (1, '1条形', '单条形拉手系列');
INSERT INTO series (id, name, description) VALUES (2, '2条形', '双条形拉手系列');
INSERT INTO series (id, name, description) VALUES (3, 'Gola C型', 'C型拉手系列');
INSERT INTO series (id, name, description) VALUES (4, '旋钮', '旋钮拉手系列');
INSERT INTO series (id, name, description) VALUES (5, '嵌入式', '嵌入式拉手系列');
INSERT INTO series (id, name, description) VALUES (6, '隐藏式', '隐藏式拉手系列');

-- ==============================================
-- 材质数据
-- ==============================================
INSERT INTO materials (code, name) VALUES ('ZA', '锌合金');
INSERT INTO materials (code, name) VALUES ('SS', '不锈钢');
INSERT INTO materials (code, name) VALUES ('AL', '铝合金');
INSERT INTO materials (code, name) VALUES ('BR', '黄铜');
INSERT INTO materials (code, name) VALUES ('PL', '塑料');
INSERT INTO materials (code, name) VALUES ('WO', '实木');

-- ==============================================
-- 安装方式数据
-- ==============================================
INSERT INTO installation_methods (code, name) VALUES ('LM', '螺钉安装');
INSERT INTO installation_methods (code, name) VALUES ('LQ', '粘接安装');
INSERT INTO installation_methods (code, name) VALUES ('ZA', '自攻螺丝安装');
INSERT INTO installation_methods (code, name) VALUES ('LJ', '铆钉安装');
INSERT INTO installation_methods (code, name) VALUES ('LT', '卡扣安装');
INSERT INTO installation_methods (code, name) VALUES ('WL', '无孔安装');
