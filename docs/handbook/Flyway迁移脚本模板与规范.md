# Flyway 迁移脚本编写模板与规范

> **基线**：`main` @ `238a967` · 适用于 `klearvoy-backend/src/main/resources/db/migration/`
> **配套文档**：[Flyway 现网核验与 ddl-auto 切换手顺](./Flyway现网核验与ddl-auto切换手顺.md)（含 §2.3.1 接入前的基线演练结论）
> **定位**：选定"保留并推进 Flyway"后，这是日常改表的唯一操作入口。

---

## 一、铁律（四条）

1. **已提交到生产的迁移脚本永不修改**。发现写错 → 新增 `V{n+1}__fix_*.sql`，不要改旧文件（Flyway 用 checksum 校验，改旧文件会导致所有环境的迁移失败）。
2. **版本号严格递增、不复用**。下一个版本号 = `SELECT MAX(version) FROM flyway_schema_history` 的结果 + 1。
3. **一个迁移只做一件可描述的事**。便于出问题时定位与回滚。
4. **写脚本前先想清楚能否回滚**。MySQL 的 DDL 多数不支持事务回滚（`ALTER TABLE` 会隐式提交），所以"回滚"实际是"再写一个反向脚本"。

---

## 二、命名规范

```
V{版本号}__{snake_case_描述}.sql

V1__baseline.sql               ← 已存在，12 张表基线
V2__add_product_weight.sql     ← 给 products 加 weight 列
V3__create_inquiries_table.sql ← 新建询价表
V4__add_index_files_status.sql ← 加索引
V5__fix_products_status_type.sql ← 修正上一个脚本的类型问题
```

- 双下划线 `__` 分隔版本号与描述，**不能写成一个下划线**；
- 描述用小写 + 下划线，说明"做了什么"，不要写 `update1` / `test`。

> ⚠️ **上面 `V2 ~ V5` 是编造的示例（只为说明命名格式），不是仓库里真实的迁移脚本。**
> 真实脚本已到 **`V1 ~ V21`**：`V2` 系列英名与 slug、`V3` 用户 token 版本、`V4` 字典种子、
> `V5` 文件敏感标记、`V6` 乐观锁版本列、`V7` 建 4 张 `*_translations` 翻译表、
> **`V8 ~ V11` 把产品/系列/新闻/案例的多语言字段搬进翻译表并删掉旧列（破坏性）**、
> **`V12` 给三张内容表的默认排序列补索引**（架构评审 P0-3，纯加索引）、
> **`V13 ~ V21`** 建 8 张产品字典/译文表、扩 `products` 列并建 3 张关系表、灌字典与 2026 产品种子、回填变体/修图修数据，末了 `V21` 清除历史测试产品（删数据）。
> **新脚本的版本号一律取"现有最大版本 + 1"**——当前最大是 `V21`，所以下一个是 `V22`；
> 别照抄示例里的数字，那会和已存在的脚本重号（Flyway 会直接报重复版本）。

---

## 三、模板

### 3.1 加列（最常用）

```sql
-- V2__add_product_weight.sql
-- 目的：产品主数据增加"净重"字段，用于详情页规格表
-- 影响：products 表；旧数据 weight 为 NULL
-- 回滚：ALTER TABLE products DROP COLUMN weight;

ALTER TABLE `products`
  ADD COLUMN `weight_kg` decimal(10,2) DEFAULT NULL COMMENT '净重（kg）' AFTER `image_paths`;
```

**配套动作**：同步改实体，否则 `ddl-auto=validate` 会因"实体有、库里也有但类型不符"或"实体缺列"而启动失败（见 §五）。

### 3.2 加索引

```sql
-- V3__add_index_products_created_at.sql
CREATE INDEX `idx_products_created_at` ON `products` (`created_at`);
```

### 3.3 新建表

```sql
-- V4__create_inquiries_table.sql
CREATE TABLE `inquiries` (
  `id` bigint(20) NOT NULL AUTO_INCREMENT,
  `product_id` bigint(20) DEFAULT NULL COMMENT '关联产品，可空',
  `contact_email` varchar(255) NOT NULL,
  `content` text,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_inquiries_product_id` (`product_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='询价记录表';
```

### 3.4 改列类型（高风险，务必先备份）

```sql
-- V5__widen_products_company_code.sql
-- 目的：company_code 从 varchar(50) 扩到 varchar(80)
-- 注意：MySQL 8 改 varchar 长度通常为 INSTANT/INPLACE，但仍建议低峰期执行并先备份
ALTER TABLE `products` MODIFY COLUMN `company_code` varchar(80) NOT NULL COMMENT '公司产品编码';
```

### 3.5 数据修补（`UPDATE` 而非 DDL）

```sql
-- V6__backfill_product_weight.sql
-- 目的：把历史 NULL 的净重补一个默认值（示例：按材质粗估，实际按业务规则）
UPDATE `products` SET `weight_kg` = 0 WHERE `weight_kg` IS NULL;
```

> 大批量 `UPDATE` 会锁表：分页执行或低峰期跑，并在脚本里加注释说明。

---

## 四、执行流程

```powershell
# 1) 写脚本
#    klearvoy-backend/src/main/resources/db/migration/V2__add_product_weight.sql

# 2) 本地先跑（dev profile 会自动执行迁移）
cd klearvoy-backend; mvn spring-boot:run
#    看日志：Migrating schema `klearvoy_db` to version "2 - add product weight"

# 3) 核对本地库
mysql -uroot -p klearvoy_db -e "SELECT version,description,success FROM flyway_schema_history ORDER BY installed_rank; DESC products;"

# 4) 跑测试（实体与库结构一致性由 ddl-auto=validate 在启动时兜底）
mvn -B test

# 5) 提交（脚本与实体改动放同一个提交，便于回溯）
git add -A; git commit -m "feat(backend): 产品增加净重字段并补 V2 迁移"

# 6) 发布：现网备份 → 部署新 jar（Flyway 启动时自动执行）→ 核对 flyway_schema_history → 冒烟
```

---

## 五、与实体的同步（`validate` 模式下的硬约束）

切到 `ddl-auto=validate` 后，**迁移脚本与实体必须严格对应**，否则启动失败：

| 脚本做了 | 实体必须同步 |
|---|---|
| `ADD COLUMN weight_kg` | `@Column(name = "weight_kg") private BigDecimal weightKg;` |
| 列名 `weight_kg` | `@Column(name = "weight_kg")`（默认驼峰转下划线，但显式写更稳） |
| `varchar(80)` | `@Column(length = 80)`（长度不参与 validate，但保持一致便于阅读） |
| `decimal(10,2)` | `BigDecimal` + `@Column(precision = 10, scale = 2)` |
| `NOT NULL` | `@Column(nullable = false)` |
| 新建表 `inquiries` | 新增 `@Entity @Table(name = "inquiries")` |

**顺序建议**：先写脚本 → 再改实体 → 本地跑一次启动（`validate` 会立刻告诉你对不对）。

---

## 六、常见错误对照

| 现象 | 原因 | 处理 |
|---|---|---|
| `FlywayException: Validate failed: Migration checksum mismatch` | 改动了已执行的脚本 | 恢复原脚本，改为新增 `V{n+1}__fix_*.sql` |
| `Found non-empty schema but no schema history table` | 库里已有表但没基线 | 确认 `baseline-on-migrate: true` 生效；已有库首次启动会打 BASELINE |
| `Detected resolved migration not applied to database` | 本地有更高版本脚本、现网没跑 | 正常，部署新 jar 即执行 |
| 启动报 `SchemaManagementException: missing column/table` | 脚本没加、实体却加了 | 补迁移脚本 |
| 启动报 `wrong column type` | 脚本类型与实体不符 | 改脚本（新增 `V{n+1}`）或调整实体 |
| 迁移执行到一半失败 | DDL 隐式提交，无法自动回滚 | 手工把库恢复到中间状态，再补 `V{n+1}__fix_*.sql` |

---

**修订记录**

| 版本 | 日期 | 说明 |
|---|---|---|
| v1.0 | 2026-09（基线 `238a967`） | 首版：四条铁律、命名规范、5 类模板、执行流程、实体同步约束、常见错误对照 |
| v1.1 | 2026-09-27 | 版本指针 `V11` → **`V12`**（新增 `V12__add_default_sort_indexes.sql`，架构评审 P0-3：三张内容表默认排序索引）；下一个版本号改为 `V13` |
| v1.2 | 2026-10-06 | 「配套文档」去掉已删除的《Flyway-迁移准备报告》，改指《Flyway 现网核验与 ddl-auto 切换手顺》§2.3.1（接入前基线演练结论）。 |
