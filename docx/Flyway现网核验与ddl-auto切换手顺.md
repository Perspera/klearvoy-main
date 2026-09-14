# Flyway 现网核验与 ddl-auto 切换手顺
> **脱敏说明（2026-09-14，OP-28）**：本文档中 `<SERVER_IP>`/`<SSH_USER>` 为占位符，实际值见本机运维记录，勿外发、勿写回真实值。`ssh <SSH_USER>@<SERVER_IP>` 需密钥登录。

> **基线**：`main` @ `3047ed7`（2026-09）· 现网服务器 `<SERVER_IP>`（Ubuntu 26.04，MySQL 8.4 本机库 `klearvoy_db`）
> **定位**：说明"为什么要核验"并给出核验 → 切换 → 回滚的完整步骤。
>
> ⚠️ **前置事实（2026-09 更正）**：Flyway 是**本地新引入、尚未部署**的（引入提交 `f06fcd7`，线上跑的仍是旧 jar）。
> 因此**现网当前没有 `flyway_schema_history`**——本手顺的核验是**部署之后**的动作，不是部署前的。
> 部署前的核对是另一件事：**V1 基线脚本与真实库结构是否一致**，已用本地演练完成（见 §2.3）。
>
> **关联文档**：[Flyway-迁移准备报告](./Flyway-迁移准备报告.md) · [Flyway 迁移脚本模板与规范](./Flyway迁移脚本模板与规范.md) · [DBX连接线上数据库手顺](./DBX连接线上数据库手顺.md) · [部署手顺](./部署手顺.md) · [优化执行记录-第二轮](./优化执行记录-第二轮.md)
> **凭证安全**：本文档不含任何真实口令；密码一律现场从服务器 `/etc/klearvoy/env` 读取。

---

## 一、这一步到底在做什么（先读这一节）

### 1.1 两套"谁定义表结构"的机制，同时存在

| 机制 | 作用 | 现状 |
|---|---|---|
| **Flyway** | 用 `db/migration/V{n}__*.sql` 脚本**声明式**地定义表结构，每次执行都记一条到 `flyway_schema_history` | 已接入（`V1__baseline.sql` 为 12 张表的基线） |
| **Hibernate `ddl-auto`** | 由 JPA 实体**反向推导**表结构，可自动改库 | 目前是 `update` |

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
- **全新库**：`version=1, type=SQL, success=1` —— 说明是 Flyway 执行 `V1__baseline.sql` 建的 12 张表。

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

> **注意**：现网库是由旧版 jar 的 Hibernate `update` 建出来的，理论上可能与 V1 存在差异。但差异只在"旧实体曾经建过的列"上，且首次部署时 Flyway 只打 BASELINE 标记、不执行 SQL，`ddl-auto` 仍是 `update`，**不会造成破坏**。真正的列级差异会在切 `validate` 时暴露（见 §四 干跑 + §五 切换）。

### 2.0 部署后前置检查

```powershell
# ① SSH 通不通（需要 root 密码）
ssh <SSH_USER>@<SERVER_IP> "echo ok"

# ② 后端服务状态与新 jar 时间戳
ssh <SSH_USER>@<SERVER_IP> "systemctl is-active klearvoy-backend; ls -l --time-style=long-iso /opt/klearvoy/*.jar"

# ③ 确认现网是否已显式设置过 JPA_DDL_AUTO（应无输出）
ssh <SSH_USER>@<SERVER_IP> "sudo grep -c '^JPA_DDL_AUTO=' /etc/klearvoy/env || echo 0"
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
# 导出 12 张表的列结构，便于和实体逐列比对
ssh <SSH_USER>@<SERVER_IP> "sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysqldump -u\"\$U\" --no-data --skip-comments --compact --default-character-set=utf8mb4 klearvoy_db; }" > logs\prod-structure.sql
```

导出后与 `klearvoy-backend/src/main/resources/db/migration/V1__baseline.sql` 做 diff，可提前发现列级漂移。

---

## 三、判定标准（把输出对照此表）

| 观察结果 | 判定 | 下一步 |
|---|---|---|
| 有 `version=1` / `type=BASELINE` / `success=1`，表数 = 12（+ `flyway_schema_history`） | ✅ 基线正确 | 可切 `validate`（先做 §四 演练） |
| 有 `version=1` / `type=SQL` / `success=1`，表数 = 12（+ `flyway_schema_history`） | ✅ 全新库正常建表 | 可切 `validate`（先做 §四 演练） |
| 表里**没有** `flyway_schema_history` | ❌ 新 jar 还没跑起来（或部署未生效） | **先别切**：确认部署的是含 Flyway 的 jar，重启后重查 |
| `flyway_schema_history` 存在但 `success=0` | ❌ 迁移失败过 | **先别切**：查失败原因（`description` / 日志），必要时补 `V2__*.sql` 修复 |
| 表数量 ≠ 12（或缺少关键表如 `products` / `users`） | ❌ 结构异常或另有手工表 | **先别切**：先排查 |
| `success=1` 但 `type` 既非 BASELINE 也非 SQL | ⚠️ 非预期状态 | 贴输出给我判定 |

> **首次部署的预期结果**：现网库已有 12 张表 → 新 jar 首次启动时 Flyway 走 `baseline-on-migrate`，写入 **`V1 / BASELINE / success=1`**（不执行建表 SQL）。

---

## 四、切换前必做：本地干跑演练（强烈建议）

`validate` 的风险是"启动失败"，所以**先在本地用真实库干跑一次**，成本 1 分钟：

```powershell
cd klearvoy-backend
mvn -B spring-boot:run "-Dspring-boot.run.arguments=--spring.jpa.hibernate.ddl-auto=validate"
```

- 看到 `Started KlearvoyBackendApplication` → 本地库与实体一致，切换风险低；
- 看到 `SchemaManagementException` / `missing column` / `wrong column type` → **先别切生产**，把报错贴出来定位（通常是实体有、库里没有的列，或类型不一致）。

> 演练只影响本机进程，不修改 `application.yml`，也不动现网。

---

## 五、切换（判定通过后执行）

### 5.1 先备份（务必）

```powershell
ssh <SSH_USER>@<SERVER_IP> "mkdir -p /root/backup && sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysqldump -u\"\$U\" --single-transaction --routines --triggers klearvoy_db | gzip > /root/backup/klearvoy_db_\$(date +%Y%m%d_%H%M).sql.gz; }; ls -lh /root/backup/"
```

### 5.2 切 `validate`（改服务器环境变量，不改仓库）

```powershell
ssh <SSH_USER>@<SERVER_IP> "echo 'JPA_DDL_AUTO=validate' | sudo tee -a /etc/klearvoy/env && sudo systemctl restart klearvoy-backend"
```

### 5.3 观察启动（关键）

```powershell
# 等待 10 秒后看状态
ssh <SSH_USER>@<SERVER_IP> "sleep 10; systemctl is-active klearvoy-backend"
# 若为 active，看日志确认无 schema 异常
ssh <SSH_USER>@<SERVER_IP> "sudo journalctl -u klearvoy-backend --since '2 min ago' --no-pager | tail -40"
```

### 5.4 功能冒烟

```powershell
curl.exe -s https://www.klearvoy.com/api/public/health/readiness
```

期望 `{"status":"UP","checks":{"db":"UP",...}}`。再打开官网首页 / 产品列表 / 后台登录各点一下。

---

## 六、回滚（30 秒，随时可用）

```powershell
ssh <SSH_USER>@<SERVER_IP> "sudo sed -i '/^JPA_DDL_AUTO=/d' /etc/klearvoy/env && sudo systemctl restart klearvoy-backend && sleep 10 && systemctl is-active klearvoy-backend"
```

回滚后 `ddl-auto` 回到 `application.yml` 的默认值（当前 `update`），服务行为与切换前完全一致。

> **注意**：`validate` 失败时服务是**起不来**的（不是跑起来再报错），所以切换要选低峰期，且回滚命令要提前准备好。

---

## 七、切换成功后回仓库做最后一步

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

> 生产仍由 `/etc/klearvoy/env` 的 `JPA_DDL_AUTO` 显式控制，仓库默认值只影响新环境与本地。

---

## 八、风险与边界

| 风险 | 说明 | 缓解 |
|---|---|---|
| 切换后启动失败 | 实体与现网结构有漂移 | 先做 §四 本地干跑；切换选低峰期；回滚命令就绪 |
| 现网表结构非 Flyway 所建 | `type=BASELINE` 说明历史结构遗留 | 用 §2.2 导出结构 diff 后再决定 |
| 手工改过生产表 | Flyway 不校验、`validate` 会发现 | 核验时导出结构比对；必要时先补 `V2__*.sql` 固化 |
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
2. 这是对外承接采购商的站点（11 张表、真实客户数据），生产结构变更需可追溯、可恢复；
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

---

**修订记录**

| 版本 | 日期 | 说明 |
|---|---|---|
| v1.0 | 2026-09（基线 `06f99e4`） | 首版：说明 ddl-auto 切换语义与前置核验必要性、核验命令、判定表、本地干跑、切换与回滚、切换后仓库收尾 |
| v1.1 | 2026-09 | 新增 §九 决策记录：三方案对比、选定"保留并推进 Flyway"的理由、方案 B 退出清单（备查） |
| v1.2 | 2026-09 | **顺序更正**：Flyway 是本地新引入、尚未部署（线上仍是旧 jar，无 `flyway_schema_history`），故核验是**部署后**动作；新增 §2.3 部署前核对（V1 与真实库结构一致性，已完成：空库 12/12、与现库逐表一致） |
