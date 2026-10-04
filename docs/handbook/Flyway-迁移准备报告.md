# Flyway 迁移准备报告（O1 · 演练结果与上线窗口接入预案）

> **基线**：`main @ a2aa24a`（代码）· 本机 MySQL 现库 `klearvoy_db` · 备份文件 `klearvoy-backend/klearvoy_backup.sql`
> **拍板结论（O1）**：引入 Flyway，作为**下次上线前独立发布项**；启动前先做现库 diff 演练 —— 本文档即该演练与接入预案。
> **范围**：只做只读演练与预案，**未改动** `pom.xml`、`application*.yml` 或任何运行配置（保护日常 dev 启动，接入留待发布窗口）。
> **后续**：现网基线核验与 `ddl-auto` 切换的完整步骤见《[Flyway 现网核验与 ddl-auto 切换手顺](./Flyway现网核验与ddl-auto切换手顺.md)》。
>
> ⚠️ **本文档是"接入之前"的演练记录（基线 `a2aa24a`），文中三处已被后续改动覆盖**：
> ① 后端 **Spring Boot 3.2.0 → 3.5.16**（提交 `4eb2840`，OP-41），因此 Boot BOM 锁定的 Flyway
> **9.22.3 → 11.7.2**（`pom.xml` 里两个 flyway 依赖不写版本号、由 BOM 决定，故不会出现"文档写 9.22.3
> 但实际跑 11.7.2"之外的偏差）；② 迁移**不再只有 V1**，已扩展到 **`V1 ~ V21`**（`V7` 建 4 张
> `*_translations` 翻译表，`V8 ~ V11` 是搬字段后删列的**破坏性迁移**；`V13` 加 8 张产品字典/译文表、`V14` 加 3 张关系表）——最终 **27 张业务表**；
> ③ `data.sql` 已删除，字典 / 演示数据并入 `V4__seed_dict_data.sql`。
> **正文保留原文不改（它是当时的记录）；现状以《部署手顺》与《Flyway 现网核验与 ddl-auto 切换手顺》为准。**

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
3. **代码接入**：已按 12 号发布窗口提前完成（见文末「六、接入进展」）。

## 五、演练产物（gitignored）

- `logs/schema-drill/live_struct.sql`（现库结构导出）
- `logs/schema-drill/backup_struct.sql`（备份结构导入导出，因编码未成功，仅留档）
- `logs/schema-drill/backup_full.sql`（UTF-16 → UTF-8 转换副本，供排障）
- 临时库 `klearvoy_drill_flyway` 已清理。

---

## 六、接入进展（2026-09，12 号发布窗口前）

**已完成**

1. `pom.xml` 增加 `flyway-core` / `flyway-mysql`（Spring Boot 3.2 BOM 锁定版本 9.22.3）；
2. 生成 `src/main/resources/db/migration/V1__baseline.sql`（11,665 B，12 张表，自现库 `mysqldump` 导出，去除 `AUTO_INCREMENT`，UTF-8 无 BOM）；
3. `application.yml` 开启 Flyway：`enabled: true` + `baseline-on-migrate: true` + `baseline-version: 1`（已有库自动基线化、跳过重复执行 V1；全新空库正常执行 V1 建表）；
4. 移除 `spring.jpa.defer-datasource-initialization: true`——该开关与 Flyway 产生循环依赖导致启动失败（"Circular depends-on relationship between 'flyway' and 'entityManagerFactory'"），且它在 MySQL 下本就无效（`data.sql` 从不执行，见审核报告 8.3-③）；
5. `ddl-auto` 暂维持 `update` 观察，稳定后再切 `validate`。

**本地验证结果（2026-09-09）**

- V1 在全新空库演练：12/12 建表成功，逐表列数与现库**零差异**；
- 本机现有库实际启动：`flyway_schema_history` 写入 `version=1 / type=BASELINE / success=1`（正确基线化，未重复建表）；`/api/public/health`、`/api/public/health/readiness` 均 200；
- `mvn test` 全量通过（exit 0）。

**补充验证（2026-09 复核，本机真实库）**

- 空库直接执行 `V1__baseline.sql`：**无报错，建表 12/12**（脚本自身可执行性）；
- 导出本机 `klearvoy_db` 结构 → 导入临时库 → 与 V1 建表逐表比对：**12 张表完全一致**，唯一多出的是 Flyway 自身记账表 `flyway_schema_history`；
- 临时库已清理（`kv_drill_live` / `kv_drill_v1` 均删除）。

> ⚠️ **部署顺序更正（2026-09）**：Flyway 是**本地新引入、尚未部署**的（引入提交 `f06fcd7`；线上 `https://www.klearvoy.com` 返回 200 但跑的是旧 jar）。
> 因此"现网核对 `flyway_schema_history`"**只能在部署新 jar 之后做**，此前现网并不存在该表。
> 正确顺序：**部署新 jar（首次启动自动写 BASELINE）→ 核对 `V1/BASELINE/success=1` → 本地干跑 `validate` → 切换 → 冒烟**。
> 详见《[Flyway 现网核验与 ddl-auto 切换手顺](./Flyway现网核验与ddl-auto切换手顺.md)》。

**下次部署窗口执行清单**

1. 现网整库备份（`mysqldump` 全量）；
2. 部署新 jar（Flyway 随应用启动自动执行，本机已有库场景为写 BASELINE）；
3. 核对 `flyway_schema_history`：应出现 `V1 / BASELINE / success=1`；
4. 结构/功能冒烟（见《本地启动与测试手顺》§6/§7）；
5. 出问题预案：单次迁移失败自动回滚本次事务；已提交的变更用新增 `V{n+1}__*.sql` 修复，勿 revert 生产迁移。

---

**修订记录**

| 版本 | 日期 | 说明 |
|---|---|---|
| v1.0 | 2026-09 | O1 演练首版：备份编码损坏结论、表/列零漂移结论、V1 基线生成与接入预案 |
| v1.1 | 2026-09（12 号发布窗口前） | 代码接入完成并本地验证通过（空库演练 + 现有库 BASELINE + 全量测试），附发布窗口执行清单 |
| v1.2 | 2026-09-22 | **头部新增"三处已被后续改动覆盖"的指针**（正文保留原文，它是接入前的演练记录）：① Boot **3.2.0 → 3.5.16**（`4eb2840`，OP-41）→ BOM 锁定的 Flyway **9.22.3 → 11.7.2**（已核实 `spring-boot-dependencies-3.5.16.pom` 的 `<flyway.version>`）；② 迁移由"只有 V1"扩展到 **V1~V11**（`V7` 建 4 张翻译表、`V8~V11` 破坏性删列 → **16 张业务表**）；③ `data.sql` 已删除、并入 `V4__seed_dict_data.sql` |
