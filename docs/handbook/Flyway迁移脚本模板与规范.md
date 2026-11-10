# Flyway 迁移脚本编写模板与规范

> **基线**：`main` @ `238a967` · 适用于 `klearvoy-backend/src/main/resources/db/migration/`
> **配套文档**：[Flyway 现网核验与 ddl-auto 切换手顺](./Flyway现网核验与ddl-auto切换手顺.md)（含 §2.3.1 接入前的基线演练结论）
> **定位**：选定"保留并推进 Flyway"后，这是日常改表的唯一操作入口。

---

## 一、铁律（四条）

1. **已提交到生产的迁移脚本永不修改**。发现写错 → 新增 `V{n+1}__fix_*.sql`，不要改旧文件（Flyway 用 checksum 校验，改旧文件会导致所有环境的迁移失败）。
2. **版本号严格递增、不复用**。下一个版本号 = `SELECT MAX(version) FROM flyway_schema_history` 的结果 + 1。
3. **一个迁移只做一件可描述的事**。便于出问题时定位与回滚。
4. **写脚本前先想清楚能否回滚**。MySQL 的 DDL 多数不支持事务回滚（`ALTER TABLE` 会隐式提交），所以"回滚"实际是"再写一个反向脚本"。⚠️ 但 `DROP COLUMN` / `DELETE FROM` 的反向脚本**救不回数据**——这类破坏性变更不要靠"想好怎么回滚"，而是**拆成两次发布**（见 §七）。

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
> 已进入 `db/migration/` 的真实脚本到 **`V1 ~ V26`**（当前最高）：`V2` 系列英名与 slug、`V3` 用户 token 版本、`V4` 字典种子、
> `V5` 文件敏感标记、`V6` 乐观锁版本列、`V7` 建 4 张 `*_translations` 翻译表、
> **`V8 ~ V11` 把产品/系列/新闻/案例的多语言字段搬进翻译表并删掉旧列（破坏性）**、
> **`V12` 给三张内容表的默认排序列补索引**（架构评审 P0-3，纯加索引）、
> **`V13 ~ V21`** 建 8 张产品字典/译文表、扩 `products` 列并建 3 张关系表、灌字典与 2026 产品种子、回填变体/修图修数据，末了 `V21` 清除历史测试产品（删数据）、
> **`V22`** 软删除列、联系人回复人/回复时间、索引与 CHECK、一产品一封面，并建 `operation_logs_archive`、
> **`V23`** 统一若干列为 `DATETIME(6)`、`featured` 改为 `TINYINT(1)`、显式 `utf8mb4_0900_ai_ci`、`products.creator_id`、
> **`V24`** 删冗余索引并改两处外键（含 `DROP INDEX` / `DROP FOREIGN KEY`，不删列、不删行；上线需 `--allow-destructive`）。
> **`V25`** 已入库，文件是 `V25__add_contact_version.sql`：只给 `contacts` 加 `version`，**不删列**。
> **`V26`** 已入库，文件是 `V26__create_email_outbox.sql`：建 `email_outbox`（审核邮件队列），只建表。
> **删 `products.material` / `image_path` / `image_paths`（及 `users.password` 改名）的草稿故意未纳入**，仍在 `deliverables/db-migration-V22-V25/V25__drop_legacy_product_columns.sql`。文件名里的 `V25` 是起草时的号，已经和已入库脚本撞号。`Product` 三个字段仍在。**不要执行这份草稿，不要把它复制进 `db/migration/`。**
> `V22` / `V23` 已入库脚本的文件头仍写「破坏性变更在 V25（删列）」——那是起草时的句子。Flyway 校验和包含注释，**不要为了改这句去改已入库脚本**。
> **新脚本的版本号一律取 `db/migration/` 里现有最大版本 + 1**——当前最大是 `V26`，所以下一个新脚本是 `V27` 或更高。
> 别把 `deliverables/` 里的删列草稿当成已经在迁移目录里，也不要再另写一份同号的 V25。
> 别照抄示例里的数字，那会和已存在的脚本重号（Flyway 会直接报重复版本）。
>
> ⚠️ **写 `DROP` / `DELETE` 类迁移前先读 §七**：这类迁移无法回滚，`deploy/release.sh` 会默认拒绝上线
> （除非显式 `--allow-destructive`）。正确做法是拆成 expand-contract 两次发布，别急着加旗标。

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
#    注：本项目用仓库自带的 Maven Wrapper（`./mvnw`），不依赖本机装 mvn
cd klearvoy-backend; ./mvnw spring-boot:run
#    看日志：Migrating schema `klearvoy_db` to version "2 - add product weight"

# 3) 核对本地库
mysql -uroot -p klearvoy_db -e "SELECT version,description,success FROM flyway_schema_history ORDER BY installed_rank; DESC products;"

# 4) 跑测试（实体与库结构一致性由 ddl-auto=validate 在启动时兜底）
./mvnw -B test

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

## 七、破坏性迁移：拆成 expand-contract 两次发布

> 本节为 OP-133 所加。上面 §一 第 4 条说"回滚 = 再写一个反向脚本"——但 `DROP COLUMN` / `DELETE FROM`
> 的反向脚本**救不回已经丢掉的数据**。所以对破坏性变更，正确做法不是"想好怎么回滚"，而是**别让它一次发生**。

### 7.1 为什么不能一次做完

现网回滚链路的实际能力（`deploy/release.sh`）：

| 层 | 自动回滚靠什么 | 份数 | 破坏性迁移发布后还能回滚吗 |
|---|---|---|---|
| 后端 | `<jar>.prev` + `${JAR_NAME}.<时间戳>` 槽位 | `.prev` 1 份 / 时间戳槽位默认 `KEEP_ROLLBACK_SLOTS=3` 份 | 换回旧 jar **可以**，但旧 jar 遇到"旧列已不存在"会在 `ddl-auto=validate` 下**启动即失败** |
| 前端 | `.next.bak` + `.next.rollback/.next.<时间戳>` 槽位 | `.bak` 1 份 / 时间戳槽位默认 3 份 | 可以（前端与库结构无关） |
| 数据库 | 只有 `mysqldump` 全库备份 | DB dump 默认 `KEEP_BACKUPS=10` 份 | **不行**。MySQL DDL 隐式提交、无法整体回滚；只能 `gunzip -c … \| mysql` **全库覆盖**（= 连发布后新写入的数据一起丢） |

⇒ 只要哪次发布里跑了一个 `DROP COLUMN`，这次发布的"回滚"就退化成"全库覆盖恢复"。
全库覆盖的代价与窗口，跟"换回一个 jar"不是一个量级。

### 7.2 两次发布的分法

| 阶段 | 做什么 | 旧代码还能跑吗 | 回滚代价 |
|---|---|---|---|
| **第 1 次（expand / 扩）** | 只加：`ADD COLUMN`（可空或带默认）、建新表、加索引、回填数据（`UPDATE`）。应用层**双写**新旧两处，读取仍走旧列 | ✅ 能。`deploy_backend` 的 `check_pending_migrations` 不会拦（无 `DROP`/`DELETE`） | 换回旧 jar 即可。**旧列还在** |
| 观察期 | 至少一个发布周期，确认新列数据正确、无遗漏读路径 | ✅ | — |
| **第 2 次（contract / 缩）** | 单独一个迁移做 `DROP COLUMN`（顺手删掉双写代码） | ❌ 旧 jar 已不再需要旧列 | 换回旧 jar **会启动失败**（缺列）；这一步才是真正不可逆的一步 —— 此时**必须**已确认没有回退需求，且备份在手 |

**关键点**：把不可逆的那一步单独隔离成一次发布，它的"回滚代价"才从"整次发布不可回滚"缩小到"只有这一次发布不可回滚，而这次发布不做别的任何事"。

### 7.3 现场拦下时会看到什么

`deploy/release.sh` 的 `check_pending_migrations` 一旦发现待跑迁移含 `DROP`/`DELETE`，会**默认拒绝上线**（fail-closed），打印证据行 + 这段出路：

```
  出路（expand-contract，见《Flyway迁移脚本模板与规范》§七）：
    ① 本次发布只「扩」：新增列/新表 + 双写，旧列**保留**（不 DROP）—— 结构可向后兼容；
    ② 应用切到只读新结构、观察一个发布周期；
    ③ 下一次发布再「缩」：单独一个 DROP 迁移（届时才是真正不可逆的一步）。
  ⇒ 拆成两次之后，回滚第一次发布只需换回旧 jar（旧列还在）；
     合并成一次则旧 jar 会因缺列**启动即失败**（ddl-auto=validate 下必然）。
```

想强行过一次（例如确实已经备份且接受不可逆）加 `--allow-destructive`（`release.ps1` 是 `-AllowDestructive`）。
**脚本只指路、不自动拆脚本**——拆分迁移是语义判断（哪一步能延后、双写怎么写），脚本猜不出来，猜错比不猜更糟。

### 7.4 本仓的历史包袱（已经是既成事实，别再当"待办"）

`V8`~`V11`（四张内容表的多语言字段搬进翻译表后 `DROP COLUMN`）与 `V21`（`DELETE FROM` 清除 15 条历史测试产品）
**都已在 2026-10-05 上线执行完毕**，现网 `MAX(version)=21`。它们不可逆是**过去发生的事**，
不是本节的待处理项；本节适用于**将来**新写的破坏性迁移。

### 7.5 模板：拆分示例

以"给 `products` 换一个状态字段类型"为例（真实场景见 `V8`~`V11` 的字段搬迁）：

```sql
-- V22__add_product_status_code.sql      ← 第 1 次发布：只扩
-- 目的：新增 status_code 列承接新语义，保留旧 status 列
-- 影响：products 表；旧行 status_code 为 NULL，需应用侧回填
-- 回滚：ALTER TABLE `products` DROP COLUMN `status_code`;   ← 无数据丢失，随时可回
ALTER TABLE `products`
  ADD COLUMN `status_code` varchar(32) DEFAULT NULL COMMENT '新状态编码' AFTER `status`;

-- 回填（同一次发布里做，或单独一个迁移）
UPDATE `products` SET `status_code` = `status` WHERE `status_code` IS NULL;
```

应用层此时**双写**：写 `status_code` 时也写 `status`。观察一个发布周期后：

```sql
-- V27__drop_product_status_legacy.sql   ← 第 2 次发布：只缩（不可逆的那一步）
-- 目的：旧 status 列已无人读，删除
-- 影响：products 表；**不可逆** —— 删列后旧 jar 在 validate 下启动即失败
-- 回滚：无。只能从 mysqldump 全库备份恢复
ALTER TABLE `products` DROP COLUMN `status`;
```

> 版本号之间隔了 `V23`~`V26` 是刻意的：两次发布之间还会有别的迁移。**不要为了"连号好看"而把两次发布挤在一起** ——
> 那样就退回"一次做完"了。


---


**修订记录**

| 版本 | 日期 | 说明 |
|---|---|---|
| v1.0 | 2026-09（基线 `238a967`） | 首版：四条铁律、命名规范、5 类模板、执行流程、实体同步约束、常见错误对照 |
| v1.1 | 2026-09-27 | 版本指针 `V11` → **`V12`**（新增 `V12__add_default_sort_indexes.sql`，架构评审 P0-3：三张内容表默认排序索引）；下一个版本号改为 `V13` |
| v1.2 | 2026-10-06 | 「配套文档」去掉已删除的《Flyway-迁移准备报告》，改指《Flyway 现网核验与 ddl-auto 切换手顺》§2.3.1（接入前基线演练结论）。 |
| v1.3 | 2026-10-09 | 新增 **§七 破坏性迁移：拆成 expand-contract 两次发布**（OP-133）：三层回滚能力对照表（后端 `.prev`+3 槽位 / 前端 `.next.bak`+3 槽位 / DB 只有 `KEEP_BACKUPS=10` 份 dump）、两次发布的分法、现场拦截信息长什么样、`V8`~`V11`+`V21` 属既成事实不再当待办、拆分模板示例（`V22` 扩 / `V27` 缩）。另修 §四 执行流程里的 `mvn` → **`./mvnw`**（本项目用仓库自带 Maven Wrapper，原写法与本仓现状不符）。 |
| v1.4 | 2026-10-31 | **命名节的真实脚本范围改到 `V1 ~ V24`。** 下一个新脚本从 `V25` 起。`V25` 删列草稿仍在 `deliverables/db-migration-V22-V25/`，没有进 `db/migration/`。 |
| v1.5 | 2026-11-04 | **命名节改到 `V1 ~ V25`。** 已入库的 V25 是 `add_contact_version`，不是删列。删列草稿仍在 deliverables，文件名撞号，下一个新脚本从 `V26` 起。v1.4 写「下一个从 V25 起」是当天的事实，不回改。 |
| v1.6 | 2026-11-10 | **命名节改到 `V1 ~ V26`。** 已入库的 V26 是 `create_email_outbox`，只建表。下一个新脚本从 `V27` 起。v1.5 写「下一个从 V26 起」是当天的事实，不回改。 |
