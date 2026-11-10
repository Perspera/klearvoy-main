# Flyway 现网核验与 ddl-auto 切换手顺
> **脱敏说明（2026-09-14，OP-28）**：本文档中 `<SERVER_IP>`/`<SSH_USER>` 为占位符，实际值见本机运维记录，勿外发、勿写回真实值。`ssh <SSH_USER>@<SERVER_IP>` 需密钥登录。

> **基线**：`main` @ `3047ed7`（2026-09）· 现网服务器 `<SERVER_IP>`（Ubuntu 26.04，MySQL 8.4 本机库 `klearvoy_db`）
> **定位**：说明"为什么要核验"并给出核验 → 切换 → 回滚的完整步骤。
>
> ⚠️ **前置事实（2026-09 更正）**：Flyway 是**本地新引入、尚未部署**的（引入提交 `f06fcd7`，线上跑的仍是旧 jar）。
> 因此**现网当前没有 `flyway_schema_history`**——本手顺的核验是**部署之后**的动作，不是部署前的。
> 部署前的核对是另一件事：**V1 基线脚本与真实库结构是否一致**，已用本地演练完成（见 §2.3）。
>
> ✅ **进度（2026-09-18）**：两件能在本地做的事都已做完 —— §2.3（V1 脚本 vs 真实库结构）与
> §四（干跑演练：四个场景 + 一个对照实验，见该节的表格）。**现在只剩 §2.1 这一件必须连现网才能做的核验**；
> 它通过后按 §五 切换即可。
>
> ✅ **进度（2026-10-05，已执行完毕）**：**本手顺的核验 → 切换 → 回滚准备全部走完，A5 / OP-75 已关闭。**
> 按 v1.5 得出的**硬顺序**，本轮把三步一次做完：**发版跑到 `V21` 全绿 → 核验（§四 R6）→ 按 §五 切 `validate`**。
> 真机执行读数：发版 `Successfully applied 7 migrations to schema klearvoy_db, now at version v21`；
> 记账 **21 条全 `success=1`**、`success=0` **0 条**、业务表 **27 + 1 记账 = 28**；切 `validate` 后重启日志
> `Successfully validated 22 migrations`、`Started KlearvoyBackendApplication in 33.269 seconds`，
> **无任何 `SchemaManagementException`**；冒烟公开页与详情页全绿。**详细步骤读数见 §五「切换执行结果」。**
> ⚠️ 过程里修掉一起事故（`product_images` 表在现网从来不存在，dev 与现网表集合不一致）——
> 修法是在 `V14` 里补 `CREATE TABLE IF NOT EXISTS` 实现自愈，见 §五。
> 仓库默认值已随之由 `update` 切为 `validate`（见 §七）。
>
> ✅ **仓库脚本（对照 main）**：2026-10-05 的进度块是**当天的现网读数**，不是仓库天花板。2026-11-04 记到的 V25 / 28 张业务表同样只是当天仓库。
> `db/migration/` 现为 **V1 ~ V26**（26 个脚本）。`V22` 加软删除列、联系人回复字段、审计归档表 `operation_logs_archive`（无 `@Entity`）；`V23` 统一时间精度 / `featured` 类型 / `utf8mb4_0900_ai_ci` / `products.creator_id`。`V22`/`V23` 脚本头声明**不含 `DROP`/`DELETE`**（头注释里「V25（删列）」是起草时的句子；Flyway 校验和含注释，不改已入库脚本）。`V24` 删冗余索引并改两处外键（`DROP INDEX` / `DROP FOREIGN KEY`，不删列、不删行、不新增表；发版需 `--allow-destructive`）。**已入库的 `V25__add_contact_version.sql` 只给 `contacts` 加 `version`，不删列、不新增表。** `V26__create_email_outbox.sql` 建 `email_outbox`（审核邮件队列，有实体，只建表）。全量空库是 **29 张业务表** + 1 记账 = `SHOW TABLES` **30** 行。删 `products.material` / `image_path` / `image_paths` 的草稿仍在 `deliverables/db-migration-V22-V25/V25__drop_legacy_product_columns.sql`，**未进 `db/migration/`，不要执行、不要复制进去**（文件名里的 V25 已与联系人脚本撞号）。`Product` 三个字段仍在。`migration-verify` 在 `.github/workflows/migration-verify.yml`，不在 `ci.yml`；push 到 main 每次跑，pull_request 仅当命中迁移目录、`verify-migrations.sh` 或该工作流时跑。判定表与 `verify-migrations.sh` 的登记值按 **V26 / 29 张业务表**（V24/V25 不新增表，V26 新增 1 张；`EXPECTED_BUSINESS_TABLES` 默认 29；`MIN_MIGRATIONS` 是下限 24，不是版本上限）。下一个新脚本从 **V27** 起。
>
> ✅ **进度（2026-10-05，核验首次真机执行）**：**§2.1 现网核验首次真机执行完成** —— 实现在网停在 **`MAX(version)=12`**、
> 记账 12 条全 `success=1`、业务表 **16 张**（详见 §三 补记）。⚠️ **核验的结论不是"可以切了"，而是
> 得出一条硬顺序：必须先发版跑完 `V13 ~ V21`、之后才能切 `validate`** ——
> 实体层 27 个 `@Table` vs 现网 16 张表，缺的 11 张正是 `V13`/`V14` 建的，提前切会让服务起不来。
> ⚠️ 同批更正了本文件三处「写死版本号 / 写死迁移数」的过期判据（修订记录 **v1.5**）。
>
> ⚠️ **进度（2026-09-22）**：迁移脚本此后又新增 **`V7 ~ V21`**（`V7` 建 4 张翻译表，`V8 ~ V11` 是
> "把存量双语字段搬进翻译表、再删掉原列"的**破坏性迁移**，见 §八；`V13 ~ V21` 建 8 张产品字典/译文表、加 3 张关系表、灌种子与 2026 产品数据、回填/修图修数据）。因此 §一 / §三 / §五 / §八 里
> "12 张表"的说法**已过期 —— 当时据此改成 27 张业务表、21 个迁移脚本；当前仓库以文首对照 main 那条为准（V1~V26 / 29 张业务表；V26 建 email_outbox。已入库 V25 不删列）**。§四 的 R1~R4 是 2026-09-18 当时的
> 记录（**保留原文不改**），本次全量重跑另记为 **R5**。
>
> **关联文档**：[Flyway 迁移脚本模板与规范](./Flyway迁移脚本模板与规范.md) · [DBX连接线上数据库手顺](./DBX连接线上数据库手顺.md) · [部署手顺](./部署手顺.md) · [优化点跟踪表](./优化点.md)
> **凭证安全**：本文档不含任何真实口令；密码一律现场从服务器 `/etc/klearvoy/env` 读取。

---

## 一、这一步到底在做什么（先读这一节）

### 1.1 两套"谁定义表结构"的机制，同时存在

| 机制 | 作用 | 现状 |
|---|---|---|
| **Flyway** | 用 `db/migration/V{n}__*.sql` 脚本**声明式**地定义表结构，每次执行都记一条到 `flyway_schema_history` | 已接入（`V1__baseline.sql` 为 12 张表的基线，main 上此后 **`V2 ~ V26`** 演进到全量空库 **29 张业务表**） |
| **Hibernate `ddl-auto`** | 由 JPA 实体**反向推导**表结构，可自动改库 | 现为 `validate`（2026-10-05 起，默认 `${JPA_DDL_AUTO:validate}`） |

`update` 的含义是：**Hibernate 会按实体自动改生产库的表结构**——加列、改类型，静默进行、无记录、无审计、无回滚。这正是要关掉它的原因。

### 1.2 为什么要先核验，不能直接切

把 `ddl-auto` 从 `update` 改成 `validate` 后，Hibernate 在**启动时**会逐表逐列比对"实体定义"与"真实库结构"：

- 一致 → 正常启动，此后 Hibernate **只读**，表结构演进唯一由 Flyway 决定；
- 不一致 → **启动直接失败**（`SchemaManagementException`），服务起不来。

所以这不是"改个配置"，而是**把一次潜在的表结构分歧从"静默容忍"变成"启动即失败"**。切换前必须确认两件事：

1. 现网库里 **Flyway 基线记录已存在**（否则说明现网表结构不是 Flyway 建的，切 `validate` 风险不可控）；
2. 现网**真实表结构**与实体定义一致（本次核验只能间接判断，见 §三 判定表）。

### 1.3 `flyway_schema_history` 是什么

Flyway 每次执行迁移都往这张表写一行。关键列：

| 列 | 含义 |
|---|---|
| `version` | 迁移版本号，基线为 `1` |
| `type` | `BASELINE`（已有库首次启动时打的基线标记，**不执行 SQL**）/ `SQL`（真正执行了脚本） |
| `success` | `1` 成功 / `0` 失败 |
| `installed_on` | 执行时间 |

两种合法状态：

- **已有库**：`version=1, type=BASELINE, success=1` —— 说明该库在接入 Flyway 前就存在，Flyway 只做了标记，表结构仍是历史遗留（可能由更早的 Hibernate `update` 生成）；
- **全新库**：`version=1, type=SQL, success=1` —— 说明是 Flyway 执行 `V1__baseline.sql` 建的 12 张表（此后 main 上 `V2 ~ V26` 继续演进，全量空库 29 张业务表）。

**两者都可切 `validate`**，但"已有库"那一种更需要确认实体与库是否漂移——因为它从未经过 Flyway 校验。

---

## 二、核验手顺

> **顺序很重要**：Flyway 尚未部署 → **先部署新 jar**（首次启动会自动 baseline）→ 再按 §2.1 核验 → 通过后才切 `validate`。
> 部署前能做的核对是 §2.3（V1 与真实库结构一致性），已完成。

### 2.3 部署前核对：V1 基线 vs 真实库结构（已完成，2026-09）

这是**唯一能在部署前做的、且真正有意义的核对**。已用本地真实库演练完成：

| 演练 | 方法 | 结果 |
|---|---|---|
| V1 脚本可执行性 | 空库直接执行 `V1__baseline.sql` | ✅ 无报错，建表 **12/12** |
| V1 与真实库结构一致性 | 导出本机 `klearvoy_db` 结构 → 导入临时库 → 与 V1 建的表逐表比对 | ✅ **12 张表完全一致**（唯一多出的是 `flyway_schema_history`，Flyway 自身记账表） |

> 本节只验 `V1__baseline.sql` 本身（该文件自 2026-09-09 引入后**从未改动**，仍是 12 张业务表）。
> `V2 ~ V21` 之后的演进由 §四 的干跑演练覆盖，最新一次全量重跑见 **R5**。

复现命令（本机，任意时刻可重跑）：

```powershell
$mysql='D:\MySQL\mysql\bin\mysql.exe'; $dump='D:\MySQL\mysql\bin\mysqldump.exe'
# 空库跑 V1
& $mysql -uroot -p<密码> -e "DROP DATABASE IF EXISTS kv_drill_v1; CREATE DATABASE kv_drill_v1 CHARACTER SET utf8mb4;"
& $mysql -uroot -p<密码> kv_drill_v1 -e "source <仓库>/klearvoy-backend/src/main/resources/db/migration/V1__baseline.sql"
& $mysql -uroot -p<密码> -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='kv_drill_v1';"   # 期望 12
# 用完清理
& $mysql -uroot -p<密码> -e "DROP DATABASE kv_drill_v1;"
```

> **注意**：现网库是由旧版 jar 的 Hibernate `update` 建出来的，理论上可能与 V1 存在差异。但差异只在"旧实体曾经建过的列"上，且 2026-09 首次部署时 Flyway 只打 BASELINE 标记、不执行 SQL，当时 `ddl-auto` 仍是 `update`，**不会造成破坏**。真正的列级差异会在切 `validate` 时暴露（见 §四 干跑 + §五 切换）。

#### 2.3.1 演练结论明细（原《Flyway-迁移准备报告》并入，2026-10-06）

> 本节内容原为独立文档《Flyway-迁移准备报告》（2026-09 的接入前演练记录）；2026-10-06 文档精简时**整份并入本节，该独立文档已删除**。以下为演练当时的结论，保留原文事实。

**① 现有整库备份不能直接当 V1 基线（编码损坏）。** 演练时实测 `klearvoy-backend/klearvoy_backup.sql` 实为 **UTF-16LE（BOM `FF FE`）**；转 UTF-8 后导入在第 89 行报语法错误（`ERROR 1064 … near '鍘熷鏂囦欢鍚?`）——备份内的中文字段/表注释是**双重编码乱码**，含破坏字符串引号的字符，MySQL 8 无法完整解析。⇒ 该备份**只可作数据恢复**用途，**不可作 Flyway V1 基线脚本**。

**② 表结构与现库无漂移（表/列级）。** 逐表列数对照（备份 vs 现库，**全部一致**）：

| 表 | 列数 |
|---|---|
| case_projects | 11 |
| contacts | 11 |
| files | 14 |
| installation_methods | 3 |
| materials | 3 |
| news_articles | 15 |
| operation_logs | 10 |
| product_images | 5 |
| products | 15 |
| series | 3 |
| system_settings | 8 |
| users | 13 |

表清单：备份 **12 张 = 现库 12 张**（名称完全一致）；逐表列数全部一致；归一化 `AUTO_INCREMENT` 后 DDL 行差异主要是列注释乱码与自增值，**非结构性差异**。⇒ V1 基线结构风险低。

**③ V1 基线的正确生成方式**（发布窗口用现网/预发库重新导出，**不要改那份 UTF-16 备份**）：

```bash
mysqldump -u<user> -p --no-data --skip-comments \
  --default-character-set=utf8mb4 --compact klearvoy_db \
  > V1__baseline.sql
```

**④ 接入方式与一处必须移除的配置。** `pom.xml` 加 `flyway-core` + `flyway-mysql`（**版本由 Boot BOM 决定、不写版本号**）；`application.yml` 开 `enabled: true` + `baseline-on-migrate: true` + `baseline-version: 1`（已有库自动基线化、跳过重复执行 V1；全新空库正常执行 V1 建表）。⚠️ **必须移除 `spring.jpa.defer-datasource-initialization: true`**——它与 Flyway 产生循环依赖导致启动失败（`Circular depends-on relationship between 'flyway' and 'entityManagerFactory'`），且它在 MySQL 下本就无效（`data.sql` 从不执行）。

**⑤ 演练产物（gitignored，仅留档）。** `logs/schema-drill/live_struct.sql`（现库结构导出）、`logs/schema-drill/backup_struct.sql`（备份结构导入导出，因编码未成功）、`logs/schema-drill/backup_full.sql`（UTF-16 → UTF-8 转换副本）；临时库 `klearvoy_drill_flyway` 已清理。

### 2.0 部署后前置检查

```powershell
# ① SSH 通不通（需要 root 密码）
ssh <SSH_USER>@<SERVER_IP> "echo ok"

# ② 后端服务状态与新 jar 时间戳
ssh <SSH_USER>@<SERVER_IP> "systemctl is-active klearvoy-backend; ls -l --time-style=long-iso /opt/klearvoy/*.jar"

# ③ 确认现网是否已显式设置过 JPA_DDL_AUTO（应无输出）
ssh <SSH_USER>@<SERVER_IP> "sudo grep -c '^JPA_DDL_AUTO=' /etc/klearvoy/env || echo 0"

# ④ 确认现网 env 里有 CORS 白名单（**应为 1**；0 = 缺失，新 jar 会直接起不来）
#    application-prod.yml 里 app.cors.allowed-origin-patterns: ${CORS_ALLOWED_ORIGINS} 没有默认值。
#    注意变量名就是 CORS_ALLOWED_ORIGINS —— Spring 松散绑定只认 APP_CORS_ALLOWED_ORIGIN_PATTERNS，
#    写成那个虽然也能起来，但与文档不一致（2026-09-18 修，见 OP-32）。
ssh <SSH_USER>@<SERVER_IP> "sudo grep -c '^CORS_ALLOWED_ORIGINS=' /etc/klearvoy/env || echo 0"

# ⑤ 部署前必须有的备份（**新增，2026-09-22**）：V8~V11 会 DROP COLUMN，跑之前先 mysqldump
#    完整命令见 §5.1；这里只做"备份是否已存在"的检查（应能看到刚才那个 .sql.gz）。
ssh <SSH_USER>@<SERVER_IP> "ls -lh /root/backup/ | tail -5"
```

### 2.1 一条命令看全貌（部署后执行）

按部署设计，现网 MySQL 只绑 `127.0.0.1:3306`、3306 未对公网开放，因此**必须经 SSH 在服务器本机执行**（不要尝试直连）：

```powershell
ssh <SSH_USER>@<SERVER_IP> "sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysql -u\"\$U\" klearvoy_db -e \"SELECT version, description, type, success, installed_on FROM flyway_schema_history ORDER BY installed_rank; SELECT COUNT(*) AS table_count FROM information_schema.tables WHERE table_schema='klearvoy_db'; SHOW TABLES;\" ; }"
```

该命令做三件事：

1. 从 `/etc/klearvoy/env` 读取库账号密码（**不经过命令行历史泄露**，用 `MYSQL_PWD` 环境变量传入）；
2. 列出 `flyway_schema_history` 全部记录；
3. 统计 `klearvoy_db` 的表数量并列出表名。

### 2.2 想看实体与现网列是否一致（可选，更稳）

```powershell
# 导出全部表的列结构，便于和实体逐列比对
ssh <SSH_USER>@<SERVER_IP> "sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysqldump -u\"\$U\" --no-data --skip-comments --compact --default-character-set=utf8mb4 klearvoy_db; }" > logs\prod-structure.sql
```

导出后与 `klearvoy-backend/src/main/resources/db/migration/` 下的迁移脚本（`V1__baseline.sql` 是基线，
main 上 `V2 ~ V26` 是增量）做 diff，可提前发现列级漂移。

---

## 三、判定标准（把输出对照此表）

| 观察结果 | 判定 | 下一步 |
|---|---|---|
| 有 `version=1` / `type=BASELINE` / `success=1`，**且 `V2 ~ V26` 全部 `success=1`**，业务表 = 29（+ `flyway_schema_history`） | ✅ 基线正确、增量迁移已补齐到 main | 可切 `validate`（先做 §四 演练）。停在 `V21` / 27 张表是 2026-10-05 的现网读数，相对当前 main 还缺 `V22` ~ `V26` |
| 有 `version=1` / `type=SQL` / `success=1`，**且 `V2 ~ V26` 全部 `success=1`**，业务表 = 29（+ `flyway_schema_history`） | ✅ 全新库正常建表 | 可切 `validate`（先做 §四 演练） |
| 有 `V1` 记录但**缺后续版本**（`MAX(version) < 26`，或业务表少于 29） | ❌ 相对 main 上的脚本还没跑完（启动中途失败 / 部署的 jar 不含新迁移） | **先别切**：查日志与 jar 版本，补齐后重查。⚠️ **`MAX(version)` 对照仓库最高版本**——别写死"停在 12 / 停在 21"，那两版都出现过（见 §三补记与文首 2026-10-31 注） |
| 表里**没有** `flyway_schema_history` | ❌ 新 jar 还没跑起来（或部署未生效） | **先别切**：确认部署的是含 Flyway 的 jar，重启后重查 |
| `flyway_schema_history` 存在但某条 `success=0` | ❌ 迁移失败过 | **先别切**：查失败原因（`description` / 日志）；⚠️ 若失败的是 `V8 ~ V11`，**它可能已经删掉了部分列**，先确认数据是否已备份再决定补救 |
| 业务表数量 ≠ 29（或缺少关键表如 `products` / `users`） | ❌ 结构异常或另有手工表 | **先别切**：先排查。⚠️ 判据是「与 `EXPECTED_BUSINESS_TABLES`（`scripts/verify-migrations.sh`，当前登记 **29**）对齐」，不是硬编码 —— 表数会随新增迁移变化。`operation_logs_archive` 算业务表、没有 `@Entity`；`email_outbox` 也算，且有实体 |
| `success=1` 但 `type` 既非 BASELINE 也非 SQL | ⚠️ 非预期状态 | 贴输出给我判定 |

> ### 📌 §三补记：2026-10-05 现网实测（判定表的判据出处）
>
> 本节的判据**不是推测**——2026-10-05 用 §2.1 的命令对现网 `klearvoy_db` 实测，结果为：
>
> ```
> MAX(version) = 12   记账 12 条（V1 BASELINE + V2~V12 全 success=1）   业务表 16 张
> V2~V12 installed_on：2026-09-24 07:58:35 ~ 07:58:37（V12 为 2026-09-29 07:14:50）
> ```
>
> 即现网停在 **`V12`** —— 这是一个**合法且健康的中间态**（每条都 `success=1`、无失败记录），
> 但**离 `V21` 还差 9 个迁移（`V13 ~ V21`）**：
>
> | 迁移 | 内容 | 破坏性 |
> |---|---|---|
> | `V13` | 建 8 张产品字典/译文表 | 否 |
> | `V14` | `products` 加 `sht_model`/`category_id`/`style_id`/`needs_review` 等列 + 建 `product_materials`/`product_finishes`/`product_variants` + `product_images` 扩列 | 否 |
> | `V15` | 灌产品字典种子 | 否 |
> | `V16` | 导入 2026 产品数据 | 否 |
> | `V17` | 回填 2026 变体/安装方式/默认值 | 否 |
> | `V18` | 修 2026 图片路径 | 否 |
> | `V19` | 修 2026 重复 code 图片 | 否 |
> | `V20` | 修 `files` 表幻影 `file_path` | 否 |
> | `V21` | 清除历史测试产品（`DELETE`） | ⚠️ **是（删数据）** |
>
> **⚠️ 由此得出一条硬顺序（本次核验最重要的结论）**：**必须先部署新 jar、让 Flyway 跑完 `V13 ~ V21`，之后才能切 `validate`。** 理由：
>
> 实体层现有 **27 个 `@Table` 映射**（`grep -rhoP '@Table\(name\s*=\s*"\K[^"]+'` 实测），而现网只有 **16 张**业务表 ——
> 缺的 11 张正是 `V13`/`V14` 建的（`product_categories`、`product_styles`、`surface_finishes`、
> `product_materials`、`product_finishes`、`product_variants`、`product_images` 及各 `*_translations`）。
> **`validate` 一启动就会因"表不存在 / 列不存在"抛 `SchemaManagementException`**（对照 §四 R3 那组对照实验的形态）。
>
> ⇒ 若在 `V13 ~ V21` 之前切 `validate`，**服务起不来**。正确顺序：**发版（含 9 个待跑迁移 + §5.1 强制备份）→ 核验到 `V21` 全绿 → 再切 `validate`**。
>
> ⚠️ **同批修正的文档错误**：`优化点.md` v2.98 曾写「生产若**已应用到 `V20`**，本次上线**只待跑 `V21`**」——
> 该前提**不成立**（实测只到 `V12`，待跑的是 9 个）。该修订记录行按"历史陈述不回改"的规矩**保留原文**，
> 由 `优化点.md` v3.00 追加更正。

> **首次部署的预期结果**：现网库已有 12 张表 → 新 jar 首次启动时 Flyway 走 `baseline-on-migrate`
> （`baseline-version: 1`），写入 **`V1 / BASELINE / success=1`**（不执行建表 SQL），随后**依次执行当时尚未应用的版本**（main 上现为 `V2 ~ V26`）：
> 给 `series` 加 `name_en`/`slug`、给 `users` 加 `token_version`、灌字典种子、给 `files` 加 `sensitive`、
> 给各业务表加 `version`、建 4 张翻译表并把产品 / 系列 / 新闻 / 案例的多语言字段**搬进去**，
> **最后 4 个（`V8 ~ V11`）删掉原列**。
>
> 所以对照 **当前 main** 的终点是 **26 条记录全部 `success=1` + 29 张业务表**（+1 张记账表 = `SHOW TABLES` **30** 行）。2026-10-05 现网停在 21 条 / 27 张业务表，那是当天读数。`V22` 新增的是 `operation_logs_archive`，`V26` 新增的是 `email_outbox`。
>
> ⚠️ **`V8 ~ V11` 是破坏性迁移**（`DROP COLUMN`，MySQL DDL 隐式提交、无法整体回滚）：
> **跑之前必须先 `mysqldump` 备份**（§5.1）。另注意脚本头部那几条"人工校验查询"**只是注释、
> Flyway 不会执行**——要自己先跑一遍、确认结果为 0 行，否则等于无条件删列。
>
> ℹ️ **顺带解释一个容易吓到人的细节**：`V1__baseline.sql` 是 mysqldump 产物，头部对 12 张表
> 逐个写着 `DROP TABLE IF EXISTS \`xxx\`;`。这在**已有库**上**不会执行** —— `baseline-on-migrate`
> 只把它记成 `V1 / BASELINE` 就跳过，所以现网数据不受影响；只有在**空库**路径上它才真正建表，
> 而此时本来就没有表可删。真正需要备份的是 `V8 ~ V11`，不是 `V1`。

---

## 四、切换前必做：本地干跑演练（✅ 已完成，2026-09-18；2026-09-22 补 R5）

`validate` 的风险是"启动失败"，所以必须先在本地用真实库干跑。**本节已不再是"建议"，而是已执行的记录**：
四个场景全部跑过，其中一个是对照实验（故意制造漂移，确认校验真的会拦）。

| # | 场景 | 怎么造的 | 结果 |
|---|---|---|---|
| R1 | **已有库 + validate**（现网首次部署后的形态） | 直接用本机 `klearvoy_db`（`V1/BASELINE/success=1` + V2~V6，13 张表） | ✅ `Started KlearvoyBackendApplication`，无 schema 异常 |
| R2 | **全新空库 → Flyway 建全 → validate**（灾备重建 / 新环境） | `CREATE DATABASE kv_drill_fresh`（空），Flyway 执行 V1~V6 | ✅ 6 条迁移全部 `type=SQL`、13 张表、validate 通过 |
| R3 | **对照实验：漂移库 + validate（期望失败）** | 在 R2 的库上 `ALTER TABLE news_articles DROP COLUMN title_en` | ✅ **如预期启动失败**：`SchemaManagementException: Schema-validation: missing column [title_en] in table [news_articles]`，端口未监听 |
| R4 | **V1 结构 + 首次开 Flyway + validate，且在同一次重启里完成**（现网首启路径 + 最激进的部署顺序） | 空库只灌 `V1__baseline.sql`（12 张表、无 `flyway_schema_history`） | ✅ `Successfully baselined schema with version: 1` → `applied 5 migrations` → validate 通过 |
| R5 | **全量迁移重跑（V1~V11 齐备后补做，2026-09-22）** | 空库 `kv_doc_check`，Flyway 执行 **V1~V11**，并加 `--spring.jpa.hibernate.ddl-auto=validate` | ✅ `Successfully applied 11 migrations … now at version v11` → `Started KlearvoyBackendApplication`；库内 **16 张业务表 + `flyway_schema_history` = `SHOW TABLES` 17 行**，11 条记录全 `success=1`、`V1` 为 `type=SQL` |

> 📌 **R1 / R2 的"13 张表 / V2~V6"是 2026-09-18 当时的记录，保留原文不改。** 那时迁移只到 `V6`，
> 表数是 `SHOW TABLES` 的行数 = **12 张业务表 + 1 张 `flyway_schema_history`**。（§九 决策记录里
> "11 张表"是更早草稿的数字，同属历史陈述。）此后新增 `V7 ~ V26`，main 上全量空库现为 **29 张业务表**；
> 最新一次全量重跑见 **R5**。

**R3 是这批演练里最重要的一步**：没有它，"R1/R2 启动成功"可能只是**校验压根没跑**（例如配置写错、
校验被跳过），那结论就是假的。它证明 `validate` 确实在逐列比对，于是 R1/R2/R4 的"启动成功"才有意义。

**R4 的额外收获**：现网不必"先部署新 jar → 核验 → 再切 validate"分两次重启。
**部署 + 切 `validate` 放在同一次重启里也是安全的**（Flyway 会先打 BASELINE、再补尚未应用的版本，main 上现为 `V2 ~ V26`，然后才轮到
Hibernate 校验），所以切换窗口可以更短。当然 §2.1 的核验仍然值得做——它验的是**现网真实结构**，
而本节验的是**仓库里的迁移脚本与实体**，两者不能互相替代。

复现命令（本机，任意时刻可重跑；用完记得删库）：

```powershell
# R1：已有库 + validate（不动 application.yml，只覆盖本次进程）
cd klearvoy-backend
$env:JAVA_HOME='D:\Developmenttools\jdk-21'
./mvnw.cmd -B spring-boot:run "-Dspring-boot.run.arguments=--server.port=8081 --spring.jpa.hibernate.ddl-auto=validate"

# R2：空库由 Flyway 建全 + validate
mysql -uroot -p<密码> -e "DROP DATABASE IF EXISTS kv_drill_fresh; CREATE DATABASE kv_drill_fresh CHARACTER SET utf8mb4;"
./mvnw.cmd -B spring-boot:run "-Dspring-boot.run.arguments=--server.port=8082 --spring.datasource.url=jdbc:mysql://localhost:3306/kv_drill_fresh?useSSL=false&serverTimezone=UTC&allowPublicKeyRetrieval=true&characterEncoding=utf8 --spring.jpa.hibernate.ddl-auto=validate"

# R4：V1 结构 + 首次开 Flyway + validate（现网首启路径）
mysql -uroot -p<密码> -e "DROP DATABASE IF EXISTS kv_drill_legacy; CREATE DATABASE kv_drill_legacy CHARACTER SET utf8mb4;"
mysql -uroot -p<密码> kv_drill_legacy -e "source <仓库>/klearvoy-backend/src/main/resources/db/migration/V1__baseline.sql"
./mvnw.cmd -B spring-boot:run "-Dspring-boot.run.arguments=--server.port=8084 --spring.datasource.url=jdbc:mysql://localhost:3306/kv_drill_legacy?useSSL=false&serverTimezone=UTC&allowPublicKeyRetrieval=true&characterEncoding=utf8 --spring.jpa.hibernate.ddl-auto=validate"

# R5：空库跑全量 V1~V11 + validate（2026-09-22 补做；等价于 R2 的全量版）
mysql -uroot -p<密码> -e "DROP DATABASE IF EXISTS kv_doc_check; CREATE DATABASE kv_doc_check CHARACTER SET utf8mb4;"
./mvnw.cmd -B spring-boot:run "-Dspring-boot.run.arguments=--server.port=8085 --spring.datasource.url=jdbc:mysql://localhost:3306/kv_doc_check?useSSL=false&serverTimezone=UTC&allowPublicKeyRetrieval=true&characterEncoding=utf8 --spring.jpa.hibernate.ddl-auto=validate"
# 启动日志应出现：Successfully applied 11 migrations … now at version v11 + Started KlearvoyBackendApplication
mysql -uroot -p<密码> -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='kv_doc_check';"   # 期望 17（16 业务 + 记账表）
# 用完清理
mysql -uroot -p<密码> -e "DROP DATABASE kv_drill_fresh; DROP DATABASE kv_drill_legacy; DROP DATABASE kv_doc_check;"
```

> ⚠️ **端口必须显式给**：本机环境里 `spring-boot:run` 会把 `server.port` 解析成进程环境里的某个值
> （实测 52753），仓库 `application.yml` 的 8080 被盖掉，直接报 `Port 52753 was already in use`。
> 用 `--server.port=808x` 显式指定即可绕开。
>
> ⚠️ **`--spring.datasource.url` 要显式覆盖**：`config/application-dev.yml` 里的 `spring.datasource.url`
> 优先级高于 `application.yml`（它由 `spring.config.import` 引入），所以演练指向别的库必须走命令行参数
> （命令行参数优先级最高）。
>
> ⚠️ **这里的 17 只适用于「空库」（如 `kv_doc_check`），别拿它去对现网**（2026-09-24 澄清）：
> - **空库**：V1 **会执行**（建 12 张）+ V7（建 4 张 `*_translations`）= 16 业务表，+1 记账表 = **17** ✅；
> - **已有库（现网）**：V1 是 **baseline、不执行**，表由 Hibernate（`ddl-auto=update`）按**实体**建
>   ⇒ `V1` 里的 `product_images`（**无任何实体映射**的遗留表）现网**从来不存在**
>   ⇒ 15 业务表 + 1 记账表 = **16** ✅。
>
> 所以**两个数都对，前提不同**。`release.sh` 的核验段现在只报数、不再硬编码期望值，
> 免得再出现"每次上线都打印一行像异常、实际正常的 16（期望 17）"。

**每次新增 `V{n}__*.sql` 之后都应该重跑 R2**（空库建全 + validate）。这条最便宜、也最容易漏：
迁移脚本与实体一旦漂移，`validate` 会在**下次部署启动时**才报出来，而那时是生产环境。
（**2026-09-22 已按此重跑过一次全量 —— 见 R5**，`V7 ~ V11` 新增后正是最该跑的时候。）

> ✅ **2026-09-23 已固化为一条命令：`bash scripts/verify-migrations.sh`**。它把 R2 的全套动作
> 打包成一条命令 —— 建一次性 scratch 库（名字固定前缀 `kv_migrate_verify_*`，**绝不碰 `klearvoy_db`**）
> → Flyway 从空库建全 **仓库里现有的 `V1~V26`** → 断言 `flyway_schema_history` **每条 `success=1` 且条数 == 迁移文件数**
> → 断言业务表 **29 张**（登记值 `EXPECTED_BUSINESS_TABLES`）→ 断言 `ddl-auto=validate` **通过** → drop scratch 库。退出码 0（通过）/ 1（失败）。
> 脚本注释里曾经写「只覆盖到 `V1~V11`」，那是建脚本时的缺口描述，**不是当前范围**。
>
> 它还有两条**防空转**设计（失效的守卫比没有守卫更危险）：扫到的迁移脚本低于下限即**拒绝通过**；
> 表数/迁移数用**登记制常量**（`EXPECTED_BUSINESS_TABLES`），有意增删表时会红、提醒你确认。
> **以后新增 `V{n}__*.sql` 后请跑它**（下面那段手工 PowerShell 保留作"原理 / 可读版"，两者等价）。
>
> 已挂进 CI：`.github/workflows/migration-verify.yml`（**#23 已合入**，不在 `ci.yml`）。MySQL 8 service container。
> push 到 main **每次都跑**；pull_request 到 main **仅当**改动命中迁移目录、`scripts/verify-migrations.sh` 或该工作流文件时跑。
> 这补上了"后端单测用 H2 + Flyway 关闭、迁移 SQL 在自动化里从没跑过"的证据缺口。本工作流核验的是仓库里的 `V1~V26`（V25 只给 contacts 加 version，V26 建 email_outbox）。删产品遗留列的草稿不在迁移目录，工作流不会跑它。

> 演练只影响本机进程与临时库，不修改 `application.yml`，也不动现网。

---

## 五、切换（判定通过后执行）

### 5.1 先备份（务必）

```powershell
ssh <SSH_USER>@<SERVER_IP> "mkdir -p /root/backup && sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysqldump -u\"\$U\" --single-transaction --routines --triggers klearvoy_db | gzip > /root/backup/klearvoy_db_\$(date +%Y%m%d_%H%M).sql.gz; }; ls -lh /root/backup/"
```

> ⚠️ **本次部署这一步不是"建议"而是"必须"**：新 jar 会执行 `V8 ~ V11`，它们**删列**
> （`products.name_cn/name_en`、`series.name/name_en/description`、`news_articles` 6 列、
> `case_projects` 4 列）。MySQL 的 DDL 隐式提交，**删了就不能整体回滚**，只能靠这份 dump 恢复。
> 备份完成后**先确认文件非空**（`ls -lh` 看到合理体积），再继续 §5.2。

### 5.2 切 `validate`（改服务器环境变量，不改仓库）

```powershell
ssh <SSH_USER>@<SERVER_IP> "echo 'JPA_DDL_AUTO=validate' | sudo tee -a /etc/klearvoy/env && sudo systemctl restart klearvoy-backend"
```

> 部署新 jar 与切 `validate` **可以放在同一次重启里**（§四 R4 已演练：Flyway 先打 BASELINE、再补
> `V2 ~ V21`，之后才轮到 Hibernate 校验）。但 §2.1 的核验仍建议先做一遍 —— 它验的是现网真实结构，
> 与 §四 验的"仓库脚本 ↔ 实体"是两件事。2026-10-05 之前也可以先只部署（当时 `ddl-auto` 仍是 `update`）、
> 确认服务正常，再单独切 —— 代价是多一次重启。默认值已经是 `validate`，不要为了分两次把生产设回 `update`。
>
> ⚠️ **但"分两次"也有代价**（那是默认还是 `update` 时的做法）：如果第一次只部署、让 Flyway 跑完 `V8 ~ V11` 删了列，而 `ddl-auto` 还是
> `update`，此时旧代码/新代码与库已经**不可逆地对齐到新结构**了 —— 万一要回退，只能连库一起回退。
> 所以**备份必须在第一次重启之前做完**，无论选哪种顺序。

> ⚠️ **prod 下不是 `validate` 会中止启动**：`application.yml` 的默认值已是 `${JPA_DDL_AUTO:validate}`。
> 漏配环境变量不会退回 `update`。若有人把它设成别的值，`DdlAutoProductionCheck` 在 **prod profile**
> 下先打一条 ERROR（落 `logs/klearvoy-backend-error.log`），再抛异常让启动失败。
> §5.3 看到这条 = 进程上的值不是 `validate`，不是"只记一条日志、服务照常跑"。
> 它**打一条 ERROR 后中止启动**（fail-fast，2026-10-07 起）：Hibernate 改生产表结构是数据损坏风险，
> 且 MySQL 的 DDL 隐式提交不可回滚 —— 所以表现是"服务起不来"，而不是"起来了但日志里有红字"。
> 部署脚本的 readiness 门禁会因此判定失败、中止本次发布（**不会把错配的服务放上线**）；
> 真正该 fail-fast 的"实体与库不一致"仍由 `validate` 自己负责。

### 5.3 观察启动（关键）

```powershell
# 等待 10 秒后看状态
ssh <SSH_USER>@<SERVER_IP> "sleep 10; systemctl is-active klearvoy-backend"
# 若为 active，看日志确认无 schema 异常
ssh <SSH_USER>@<SERVER_IP> "sudo journalctl -u klearvoy-backend --since '2 min ago' --no-pager | tail -40"
```

启动日志里**应当看到 Flyway 的报告**：`Successfully baselined schema with version: 1`（已有库首次）
→ `Successfully applied N migrations` → `now at version v21`，之后才是
`Started KlearvoyBackendApplication`。**没有这几行就说明迁移没跑**，按 §三 判定表处理。

> ⚠️ **`N` 取决于现网当时停在哪一版，别照抄数字**（2026-10-05 更正）：原文写死「`applied 20 migrations`」，
> 那是"现网从零开始"的假设。**实测现网 2026-10-05 停在 `V12`** ⇒ 本次预期是 **`applied 9 migrations`**
> （`V13 ~ V21`）。**以当时的 `now at version v21` 为准**，
> `N` 只是过程量；写死它会让"数字不对"看起来像故障（这正是 OP-105 那类"同一句话只许有一个事实源"的坑）。
> ⚠️ **`v21` / `MAX(version)=21` 是 2026-10-05 那次切换的读数。** 仓库里的脚本现已到 `V24`；之后发版的 `now at version` 以 jar 里的最高脚本为准（当前是 `v24`），判定表见 §三。

### 5.4 功能冒烟

```powershell
curl.exe -s https://www.klearvoy.com/api/public/health/readiness
```

期望 `{"status":"UP","checks":{"db":"UP",...}}`。再打开官网首页 / 产品列表 / 后台登录各点一下。

> ⚠️ **本次要额外验一条**：`V8 ~ V11` 把多语言字段从主表搬进了翻译表，所以**产品名 / 系列名 /
> 新闻标题 / 案例标题现在都从翻译表读**。冒烟时请**实际打开一个产品详情页与一个新闻详情页**，
> 确认名称、标题、正文都正常显示（而不是空白）—— 这是判断"搬字段有没有搬干净"最直接的信号。

### 5.5 ✅ 切换执行结果（2026-10-05 真机实测，A5 / OP-75 关闭）

> 本节是**已执行的事实记录**（不是步骤）。§5.1 ~ §5.4 的步骤即本轮实际走过的路径。

**① 发版（含备份）**：用修正后 jar 走 `deploy --allow-destructive --yes`（`V21` 的 `DELETE` 已由 v2.98 的 DML 判据拦住 ⇒ 必须带该参数）。启动日志：
`Flyway：Successfully applied 7 migrations to schema klearvoy_db, now at version v21`、`已应用迁移版本：1 2 3 … 20 21`；
`readiness` → `{"db":"UP","oss":"UP"}`；服务 `active`；`SHOW TABLES` = **28 行**（27 业务表 + 1 记账表），与本地一致。

**② 独立核验（查库、非脚本自报）**：`MAX(version) = 21`、`success=1` 记录 **21 条**、`success=0` 记录 **0 条**、
表数 **28**、`products` **209** 行、`product_images` **208** 行（**9 列含 `variant_id`**）、`product_variants` **350** 行。

**③ 切 `validate`（§5.2）**：`echo "JPA_DDL_AUTO=validate" | tee -a /etc/klearvoy/env` → restart。启动日志：
`Successfully validated 22 migrations`、`Started KlearvoyBackendApplication in 33.269 seconds`、
`Current version of schema klearvoy_db: 21` / `Schema klearvoy_db is up to date. No migration necessary.`；
**无任何 `SchemaManagementException`、无 DDL 相关 ERROR**。`DdlAutoProductionCheck` 的最后一条 WARN 时间戳是
**05:39:50（切换前的旧进程 PID 1050449）**，切换后（05:42 起、新进程 PID 1051117）**无新增** ⇒ 属"已切、且生效"。

**④ 功能冒烟（§5.4）**：前端 `/`、`/products`、`/cases`、`/news`、`/about`、`/contact` 全 **200**；
`/products` 渲染出真实数据（`FI.0166` / `Q-139` / `FI.0135`）；所有页面 `127.0.0.1` 命中 **0**（无 localhost 烘入）。

**⚠️ 过程中的事故与修复（方案 A：V14 自愈建表）**：首次发版失败于
`Table 'klearvoy_db.product_images' doesn't exist`。根因：现网 `V1` 走 **BASELINE 模式**（只打标记、**不执行建表 SQL**），
而 `product_images` 在现网**从来不存在**（现网库更早由 Hibernate `ddl-auto=update` 按实体生成）；dev 库从 `V1` 全量跑起、
**真建了该表** ⇒ 两侧表集合不一致，dev 绿而现网红。
**修法**：在 `V14__extend_products_and_relations.sql` 的 `ALTER TABLE product_images` **之前**补
`CREATE TABLE IF NOT EXISTS product_images (...)`（定义与 `V1__baseline.sql` **逐字一致**）→ 迁移自愈；
配合手工补完现网 `V14` 剩余语句 + `flyway repair` + 手工修 `flyway_schema_history`
（删 `V13` 的 `type='DELETE'` 墓碑行、INSERT `V14` 成功记录 checksum `839996392`）。
**验证**：scratch 库从 `V1 ~ V21` 全量跑绿（`MIGRATED=21`、`TABLES=28`、`FAILED_ROWS=0`、`product_images.variant_id 存在=true`），
且 scratch 里 `V14` 的 checksum = `839996392`，与现网记账**完全一致**（闭环自洽）。

---

## 六、回滚（30 秒，随时可用）

```powershell
ssh <SSH_USER>@<SERVER_IP> "sudo sed -i '/^JPA_DDL_AUTO=/d' /etc/klearvoy/env && sudo systemctl restart klearvoy-backend && sleep 10 && systemctl is-active klearvoy-backend"
```

> ⚠️ **2026-10-05 起这条已不再"回退到 `update`"**：仓库默认值已切为 `validate`（§七），删掉 `/etc/klearvoy/env` 的
> `JPA_DDL_AUTO=` 后，`ddl-auto` 会**落回默认的 `validate`**，服务行为**与切换后一致**（不再回到 `update`）。
> 要让 Hibernate 重新能改库，必须**显式**给 `JPA_DDL_AUTO=update`（**不建议**，会重开双轨分叉）。
> 本节命令的物理作用（删该行 + 重启）不变，但语义已变 —— 保留原文说明会被误读成"回退到 update"。

> ⚠️ **这条只回滚了环境变量，回滚不了已经跑过的迁移。** 如果新 jar 已经执行过 `V8 ~ V11`（删列），
> **旧 jar 换回去也起不来** —— 它读的正是已被删掉的列（`products.name_cn` 等）。
> 这时唯一的回滚路径是**连库一起回滚**（§5.1 的 `mysqldump` 备份 + 换回旧 jar），
> 而 MySQL 的 DDL 隐式提交意味着**迁移本身不能整体回滚**。
> 所以"跑 `V8 ~ V11` 之前先备份"是硬要求，不是可选项。

> **注意**：`validate` 失败时服务是**起不来**的（不是跑起来再报错），所以切换要选低峰期，且回滚命令要提前准备好。

---

## 七、切换成功后回仓库做最后一步

> ✅ **已完成（2026-10-05）**：现网切换验证通过后，仓库默认值已由 `update` 切为 `validate`（见下方代码块，
> `application.yml` 的 `ddl-auto: ${JPA_DDL_AUTO:validate}`，并补了说明切换依据的注释）；
> 同批在 `V14__extend_products_and_relations.sql` 补了 `CREATE TABLE IF NOT EXISTS product_images (...)` 自愈建表（见 §5.5）。
> ⚠️ **本节的 `git commit` / `git push` 由主理人执行，本任务只改文档与代码、不做 git 操作。**
> 下面保留步骤原文供理解与复核。

现网验证通过后，把仓库默认值也改为 `validate`（让新环境默认安全），并删掉 `application.yml` 里的 TODO 注释：

```yaml
# klearvoy-backend/src/main/resources/application.yml
spring:
  jpa:
    hibernate:
      ddl-auto: ${JPA_DDL_AUTO:validate}   # 原为 ${JPA_DDL_AUTO:update}
```

```powershell
cd klearvoy-backend; mvn -B test
cd ..; git add -A
git commit -m "config(backend): 现网 Flyway 基线确认后将 ddl-auto 默认值切为 validate"
git push origin main
```

> **切完默认值之后，`DdlAutoProductionCheck` 仍然留着**——它从"补默认值不安全的缺口"变成一条常驻守卫：
> 之后只要有人在服务器上把 `JPA_DDL_AUTO` 设回 `update`（或 `none`、`create-drop`），prod 启动会打 ERROR 并中止启动。
> 这条不需要额外维护，也别顺手删掉。

> 生产仍由 `/etc/klearvoy/env` 的 `JPA_DDL_AUTO` 显式控制，仓库默认值只影响新环境与本地。

---

## 八、风险与边界

| 风险 | 说明 | 缓解 |
|---|---|---|
| **`V8 ~ V11` 删列不可逆** | 4 个"搬字段进翻译表、再删原列"的迁移（`products` 2 列 / `series` 3 列 + 1 索引 / `news_articles` 6 列 / `case_projects` 4 列）。MySQL DDL 隐式提交、**无法整体回滚**；脚本头部那几条"人工校验查询"**只是注释、Flyway 不执行** | **部署前 `mysqldump` 备份（§5.1）**；自己先跑一遍脚本头部的人工校验查询、确认 0 行；低峰期执行；回滚只能连库一起回滚（§六） |
| 切换后启动失败 | 实体与现网结构有漂移 | 先做 §四 本地干跑（**R5 已含 V1~V11 全量**）；切换选低峰期；回滚命令就绪 |
| 现网表结构非 Flyway 所建 | `type=BASELINE` 说明历史结构遗留 | 用 §2.2 导出结构 diff 后再决定 |
| 手工改过生产表 | Flyway 不校验、`validate` 会发现 | 核验时导出结构比对；必要时先补 `V{n}__*.sql` 固化 |
| 误删环境变量 | `sed` 删多了 | 只删 `^JPA_DDL_AUTO=` 开头的行；备份 `/etc/klearvoy/env` |

---

## 九、决策记录：为什么保留 Flyway（2026-09 复议）

### 9.1 问题

"一定要引入 Flyway 吗？"——不是必须。但**当前状态比"用或不用"都糟**：

- Flyway 认为表结构由 `V1__baseline.sql` + 后续 `V{n}__*.sql` 决定；
- Hibernate `update` 认为表结构由 JPA 实体决定、可随时自动改。

两套真相并存 → **实体一改，Hibernate 就改库，而 Flyway 的历史记录完全不知情**；下次有人用 V1 基线建新库，得到的是旧结构。所以真正的决策不是"引不引"，而是**二选一，然后关掉另一套**。

### 9.2 三方案对比

| | **A. 完整用 Flyway（已选）** | B. 弃用 Flyway，只用 Hibernate | C. 保持现状（双轨） |
|---|---|---|---|
| 表结构真相 | 迁移脚本，单一 | 实体类，单一 | 两个，会漂移 ❌ |
| 改表流程 | 写 `V{n}__*.sql` + 重启 | 改实体字段 + 重启 | 谁最后跑谁赢 |
| 新环境/测试库 | Flyway 自动建 | 启动自动建 | 看运气 |
| 可审计 / 可回滚 | ✅ / ✅ | ❌ / ⚠️ 手工改回 | ❌ / ❌ |
| 日常摩擦 | 每次改表多写一个文件 | 最省事 | 省事但埋雷 |

### 9.3 选定 A 的理由

1. 已付出接入成本（依赖 + 基线 + 演练报告），弃用等于把成本归零、回到"实体即真相"——正是审核报告判为"无法审计、无法回滚、prod 字段错改无痕"的模式；
2. 这是对外承接采购商的站点（**16 张表**、真实客户数据；本节作决策时记为 11 张，此后经 `V2 ~ V11` 演进到 16 张），生产结构变更需可追溯、可恢复；
3. Flyway 的实际代价只有"改表时多写一个迁移文件"；
4. 收尾只差一步现网核验（一条命令），且回滚 30 秒。

### 9.4 若将来改为方案 B（退出清单，仅备查）

```powershell
# 1) 代码回退
git revert <引入 Flyway 的提交>        # 或手工删除：pom 依赖、application.yml 的 flyway 段、db/migration/ 目录
# 2) 现网清理（仅在现网已执行过 Flyway 时需要）
ssh <SSH_USER>@<SERVER_IP> "sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysql -u\"\$U\" klearvoy_db -e 'DROP TABLE flyway_schema_history;'; }"
# 3) 把 ddl-auto 恢复为 update，并删除 /etc/klearvoy/env 中的 JPA_DDL_AUTO
```

> 是否执行第 2 步取决于 §二 核验结果：**现网从未执行过 Flyway → 无需 DROP**。

> ⚠️ **若现网已跑过 `V8 ~ V11`，方案 B 的代价会大得多**：那些被删的列只能从 §5.1 的备份里恢复，
> 而"退出 Flyway"本身并不还原它们。此时应改为**方案 A 的变体**（保留 Flyway、只把 `ddl-auto` 切回 `update`），
> 而不是真的删掉迁移目录 —— 否则"实体即真相"会立刻把已删的列按实体定义重新加回来（空值），
> 造成数据丢失。**先备份、再决定。**

---

**修订记录**

| 版本 | 日期 | 说明 |
|---|---|---|
| v1.0 | 2026-09（基线 `06f99e4`） | 首版：说明 ddl-auto 切换语义与前置核验必要性、核验命令、判定表、本地干跑、切换与回滚、切换后仓库收尾 |
| v1.1 | 2026-09 | 新增 §九 决策记录：三方案对比、选定"保留并推进 Flyway"的理由、方案 B 退出清单（备查） |
| v1.2 | 2026-09 | **顺序更正**：Flyway 是本地新引入、尚未部署（线上仍是旧 jar，无 `flyway_schema_history`），故核验是**部署后**动作；新增 §2.3 部署前核对（V1 与真实库结构一致性，已完成：空库 12/12、与现库逐表一致） |
| v1.3 | 2026-09-22 | **按当前代码重新核对，修掉一批会误导操作的过期事实。** ① **表数 12 → 16**、**迁移 `V1+V2 → V1~V11`**（`V7` 建 4 张翻译表）—— 原写在 §1.1 / §1.3 / §三 判定表 / §三 预期结果 / §九 四处；② **重点标注 `V8 ~ V11` 是破坏性迁移**（`DROP COLUMN`），新增 §八 风险行、§5.1 备份警告、§六 回滚警告（"只回滚 `validate`，回滚不了已跑过的迁移；旧 jar 换回去也起不来"）、§5.2 顺序警告、§9.4 退出方案警告；③ 新增 §2.0 第 ⑤ 条"部署前确认备份已存在"；④ §三 判定表补"有 `V1` 但缺 `V2 ~ V11`"与"某条 `success=0`（若失败在 `V8 ~ V11` 可能已删列）"两行；⑤ **新增 §四 R5**：2026-09-22 全量重跑 `V1 ~ V11`（`Successfully applied 11 migrations` + `validate` 通过，16 张业务表 / 17 行 `SHOW TABLES`），兑现本节"每次新增 `V{n}` 之后都应重跑 R2"的规矩；⑥ §四 补注说明 R1/R2 的"13 张表"= 12 业务 + 1 记账表（历史记录保留原文不改）、§九 的"11 张表"为更早草稿数字；⑦ §5.3 补"启动日志应出现 Flyway 报告"、§5.4 补"实际打开详情页确认翻译表读得到内容"两条可判读信号；⑧ §三 补注 `V1__baseline.sql` 头部的 `DROP TABLE IF EXISTS` 在已有库上**不会执行**（`baseline-on-migrate` 只记标记），以免读者误以为现网会被删表。**⚠️ 未改动**：§二（`seq` 命令与引号 bug 记录）、§四 R1~R4 的原文、§九 的决策论述。 |
| v1.4 | 2026-09-23 | **把 §四 的"每次新增 `V{n}` 后重跑 R2"固化成一条命令**：新增 `scripts/verify-migrations.sh`（建一次性 scratch 库 → Flyway 建全 `V1~V11` → 断言全 `success=1` / 业务表 16 张 / `validate` 通过 → 清理；绝不碰 `klearvoy_db`；带防空转下限）。§四 补注指向该脚本，并说明已挂进 CI（`migration-verify` job，MySQL service container）——补上"迁移 SQL 在自动化里从没跑过"的证据缺口。**⚠️ 未改动**：§一 / §二 / §三 / §五 / §六 / §八 / §九 的正文与 §四 R1~R5 的记录。 |
| v1.5 | 2026-10-05 | **§2.1 现网核验首次真机执行，抓到一批"文档假设与现网实际不符"的判据。**<br>**实测事实**（用 §2.1 原命令对现网 `klearvoy_db`，2026-10-05）：`MAX(version) = 12`、记账 12 条（`V1` BASELINE + `V2~V12` 全 `success=1`）、业务表 **16 张**。即现网停在 **`V12`**（合法健康的中间态），**离 `V21` 差 9 个迁移**。<br>**改动**：<br>① §三 判定表两行去硬编码 —— 「表数停在 12」改为「`MAX(version) < 21`，或表数少于 27」（**`MAX(version)` 是唯一判据**，写死版本号会让下次过期）；「表数量 ≠ 27」补注「判据是与 `EXPECTED_BUSINESS_TABLES` 对齐、不是硬编码 27」。<br>② §三 新增 **补记**：记本次实测读数 + `V13~V21` 九个待跑迁移逐个说明（仅 `V21` 破坏性）+ **本次最重要的结论「硬顺序」** —— 必须先发版跑完 `V13~V21` 才能切 `validate`。依据：实体层 **27 个 `@Table` 映射** vs 现网 **16 张**表，缺的 11 张正是 `V13`/`V14` 建的 ⇒ 提前切 `validate` 会因"表/列不存在"抛 `SchemaManagementException`、**服务起不来**。<br>③ §5.3 去掉写死的「`applied 20 migrations`」改为 `N` 并补注（本次预期 `applied 9 migrations`；以 `now at version v21` 与 `MAX(version)=21` 为准）—— 避免"数字不对看起来像故障"。<br>**同批更正**：`优化点.md` v2.98 的「生产若已应用到 `V20`，只待跑 `V21`」前提不成立；该行按"历史陈述不回改"保留原文，由 `优化点.md` **v3.00** 追加更正。<br>**⚠️ 未改动**：§二 / §四 R1~R5 / §5.1 / §六 / §八 / §九 的正文（历史记录与设计论述）。 |
| v1.6 | 2026-10-05 | **本手顺执行完毕（A5 / OP-75 关闭）：发版跑到 `V21` → 核验 → 切 `validate`，三步全绿；并记录一起 V14 自愈建表的事故修复。**<br>**起因**：v1.5 核验得出「硬顺序」——必须先发版跑完 `V13~V21` 才能切 `validate`；本轮把三步一次做完。**真机读数**：发版 `Successfully applied 7 migrations … now at version v21`、`readiness {"db":"UP","oss":"UP"}`、服务 `active`、`SHOW TABLES` **28 行**（27 业务 + 1 记账）；核验 `MAX(version)=21`、`success=1` **21 条**、`success=0` **0 条**、`products` 209 / `product_images` 208（9 列含 `variant_id`）/ `product_variants` 350；切 `validate` 后 `Successfully validated 22 migrations`、`Started … in 33.269 seconds`、**无 `SchemaManagementException`**、`DdlAutoProductionCheck` 切换后**无新增 WARN**；冒烟六页全 200、`127.0.0.1` 命中 0。<br>**新增 §5.5「切换执行结果」**（已执行的事实记录，§5.1~§5.4 是本轮走过的路径）。<br>**改动**：① §五 新增 **§5.5** 记本次四步读数 + 事故修复；② 顶部进度块标「已执行完毕」；③ §六 回滚口径更正（默认值已切 `validate` ⇒ 删环境变量后**落回 `validate`**、不再回到 `update`；要重开双轨必须显式设 `update`）；④ §七 标「已完成」并注明本节的 `git commit`/`push` 由主理人执行、本任务不做 git 操作。<br>**⚠️ 过程中的事故（方案 A 修复）**：首次发版失败于 `Table 'klearvoy_db.product_images' doesn't exist` —— 现网 `V1` 走 BASELINE（只打标记不建表）而该表**从来不存在**，dev 从 `V1` 全量跑起却真建了它 ⇒ 表集合不一致、dev 绿现网红。修法：在 `V14__extend_products_and_relations.sql` 的 `ALTER TABLE product_images` 前补 `CREATE TABLE IF NOT EXISTS`（与 `V1` 逐字一致，自愈）+ 手工补完现网 `V14` 剩余语句 + `flyway repair` + 手工修 `flyway_schema_history`（删 `V13` 的 `type='DELETE'` 墓碑行、INSERT `V14` 成功记录 checksum `839996392`）；scratch 库 `V1~V21` 全量跑绿且 `V14` checksum 与现网**完全一致**（闭环）。<br>**⚠️ 未改动**：§二 / §四 R1~R5 / §5.1 备份命令 / §八 / §九 的正文（历史记录与设计论述）；§5.5 为新增，不覆盖任何历史读数。 |
| v1.7 | 2026-10-06 | **文档精简：原独立文档《Flyway-迁移准备报告》整份并入 §2.3.1**（保留其独有结论——备份为 UTF-16LE 不可作 V1 基线、12 张表列/表级零漂移对照、V1 生成命令、移除 `spring.jpa.defer-datasource-initialization` 的理由、演练产物路径），该独立文档已删除；「关联文档」去掉失效链接。 |
| v1.8 | 2026-10-31 | **活指令里的迁移天花板从 V21 / 27 张改为 main 上的 V1~V23 / 28 张业务表。** 文首补 2026-10-31 注；§1.1、§1.3、§三判定表、首次部署终点、§四 `verify-migrations.sh` 说明同步。2026-10-05 的 `MAX(version)=21` 与 §5.5、§三补记保留为当天事实。`V24`（PR #21）标为未合并。R1~R5 的时点记录不回改。 |
| v1.9 | 2026-10-31 | **与 main 合并后改 CI 口径。** #23 已合入：`migration-verify` 在 `.github/workflows/migration-verify.yml`，不在 `ci.yml`。push 到 main 每次跑；改了迁移相关路径的 PR 也跑。文首与 §四 的「仍只在 push / #23 未合并」改为这一条。 |
| v1.10 | 2026-10-31 | **活指令天花板改为仓库里的 V1~V24（24 个脚本，业务表仍是 28）。** `V24` 已进入 `db/migration/`（删冗余索引并改外键，不删列、不新增表；发版需 `--allow-destructive`）。**V25 未纳入。** v1.8 把 V24 标成未合并，那是当时的事实，不回改。2026-10-05 的 `MAX(version)=21` 仍是当天读数。 |
| v1.11 | 2026-11-04 | **活指令改为 V1~V25（25 个脚本，业务表仍是 28）。** 已入库的 V25 只给 contacts 加 version。删产品遗留列的草稿仍在 deliverables，文件名撞号，不要执行、不要移入 migration。文首、§一过期指针、§四 R2 说明同步。v1.10 写「V25 未纳入」是当天的事实，不回改。 |
| v1.12 | 2026-11-10 | **活指令天花板改为仓库里的 V1~V26（26 个脚本，29 张业务表）。** `V26__create_email_outbox.sql` 建 `email_outbox`。`EXPECTED_BUSINESS_TABLES` 默认 29。下一个新脚本从 V27 起。§5.2 里「默认仍是 update、自检只打日志」改为默认 `validate`、prod 非 validate 中止启动。v1.11 写 V1~V25 / 28 张是当天的事实，不回改。 |
