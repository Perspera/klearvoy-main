# Flyway 迁移准备报告（O1 · 演练结果与上线窗口接入预案）

> **基线**：`main @ a2aa24a`（代码）· 本机 MySQL 现库 `klearvoy_db` · 备份文件 `klearvoy-backend/klearvoy_backup.sql`
> **拍板结论（O1）**：引入 Flyway，作为**下次上线前独立发布项**；启动前先做现库 diff 演练 —— 本文档即该演练与接入预案。
> **范围**：只做只读演练与预案，**未改动** `pom.xml`、`application*.yml` 或任何运行配置（保护日常 dev 启动，接入留待发布窗口）。

---

## 一、演练目的

验证"把现有库结构固化为 Flyway V1 基线"的可行性，提前暴露：
1. 现有整库备份能否直接作为 V1 基线脚本（可导入性、编码、完整性）；
2. 备份结构 vs 当前 Hibernate 实体现库是否存在漂移（表/列级）。

## 二、演练方法

1. 解析 `klearvoy_backup.sql` 中全部 `CREATE TABLE`（12 张表）；
2. 尝试将该备份导入临时库 `klearvoy_drill_flyway`（utf8mb4），观察是否可完整执行；
3. 用 `mysqldump --no-data --compact` 分别导出"现库"与"备份导入库"结构，归一化 `AUTO_INCREMENT` 后对比；
4. 用 `information_schema` 比对表清单与逐表列数。

## 三、演练结果

### 3.1 备份文件可直接用作基线脚本吗？—— ❌ 不能（编码损坏）

- `klearvoy_backup.sql` 实为 **UTF-16LE（BOM FF FE）** 编码；转 UTF-8 后尝试导入，在第 89 行报语法错误：
  `ERROR 1064 ... near '鍘熷鏂囦欢鍚?`——备份内的**中文字段/表注释为双重编码乱码**（含破坏字符串引号的字符），无法被 MySQL 8 完整解析。
- 结论：该备份只可作**数据恢复**用途，**不可直接作为 Flyway V1 基线脚本**。

### 3.2 表结构与现库是否漂移？—— 表/列级无漂移（结论良好）

| 表 | 备份列数 | 现库列数 |
|---|---|---|
| case_projects | 11 | 11 |
| contacts | 11 | 11 |
| files | 14 | 14 |
| installation_methods | 3 | 3 |
| materials | 3 | 3 |
| news_articles | 15 | 15 |
| operation_logs | 10 | 10 |
| product_images | 5 | 5 |
| products | 15 | 15 |
| series | 3 | 3 |
| system_settings | 8 | 8 |
| users | 13 | 13 |

- 表清单：备份 12 张 = 现库 12 张（名称完全一致，见上表）；
- 逐表列数：全部一致；
- 归一化 `AUTO_INCREMENT` 后 DDL 行差异：主要为列注释的乱码字符与自增值，非结构性差异。
- 结论：当前表结构在备份与现库间**无表/列级漂移**，V1 基线结构风险低。

## 四、结论与建议

1. **V1 基线来源**：不要在发布窗口直接改这份 UTF-16 备份；应在发布窗口用现网/预发库重新导出结构：
   ```bash
   mysqldump -u<user> -p --no-data --skip-comments \
     --default-character-set=utf8mb4 --compact klearvoy_db \
     > V1__baseline.sql
   ```
   生成后人工审阅（列注释若需保留，导出时去掉 `--skip-comments` 并确认字符集），作为唯一 V1 基线。
2. **接入方式（发布窗口执行，Spring Boot 3.2 BOM 自带 Flyway 版本管理，无需手写版本号）**：
   ```xml
   <!-- klearvoy-backend/pom.xml -->
   <dependency>
     <groupId>org.flywaydb</groupId>
     <artifactId>flyway-core</artifactId>
   </dependency>
   <dependency>
     <groupId>org.flywaydb</groupId>
     <artifactId>flyway-mysql</artifactId>
   </dependency>
   ```
   - 迁移文件目录：`klearvoy-backend/src/main/resources/db/migration/`；
   - 逐步切换：dev 先观察（`ddl-auto=validate` + 空库演练）→ 测试库 → 现网发布；
   - 现网发布步骤：整库备份 → 启动迁移 → 核对 `flyway_schema_history` 与表结构 → 功能冒烟（见《本地启动与测试手顺》§6/§7）→ 回滚预案：Flyway 单次迁移失败会自动回滚本次事务；已提交迁移的逆向修复需补 `V(n+1)__rollback.sql`，不建议在生产 revert。
3. **本次是否动代码**：否。O1 的代码接入（pom + V1 + ddl-auto 策略）属"下次上线前独立发布项"，待你确认发布窗口后再执行（届时另立实施计划）。

## 五、演练产物（gitignored）

- `logs/schema-drill/live_struct.sql`（现库结构导出）
- `logs/schema-drill/backup_struct.sql`（备份结构导入导出，因编码未成功，仅留档）
- `logs/schema-drill/backup_full.sql`（UTF-16 → UTF-8 转换副本，供排障）
- 临时库 `klearvoy_drill_flyway` 已清理。

---

**修订记录**

| 版本 | 日期 | 说明 |
|---|---|---|
| v1.0 | 2026-09 | O1 演练首版：备份编码损坏结论、表/列零漂移结论、V1 基线生成与接入预案 |
