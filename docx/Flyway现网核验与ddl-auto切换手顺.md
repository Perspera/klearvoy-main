# Flyway 现网核验与 ddl-auto 切换手顺

> **基线**：`main` @ `06f99e4`（2026-09）· 现网服务器 `95.179.251.153`（Ubuntu 26.04，MySQL 8.4 本机库 `klearvoy_db`）
> **定位**：回答"为什么要核验现网 Flyway 状态"并给出可照做的核验 + 切换 + 回滚步骤。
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

## 二、核验手顺（照做）

### 2.0 前置检查

```powershell
# ① SSH 通不通（需要 root 密码）
ssh root@95.179.251.153 "echo ok"

# ② 后端服务当前状态与版本
ssh root@95.179.251.153 "systemctl is-active klearvoy-backend; ls -l /opt/klearvoy/*.jar"

# ③ 确认现网是否已显式设置过 JPA_DDL_AUTO（应无输出）
ssh root@95.179.251.153 "sudo grep -c '^JPA_DDL_AUTO=' /etc/klearvoy/env || echo 0"
```

### 2.1 一条命令看全貌（推荐）

按部署设计，现网 MySQL 只绑 `127.0.0.1:3306`、3306 未对公网开放，因此**必须经 SSH 在服务器本机执行**（不要尝试直连）：

```powershell
ssh root@95.179.251.153 "sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysql -u\"\$U\" klearvoy_db -e \"SELECT version, description, type, success, installed_on FROM flyway_schema_history ORDER BY installed_rank; SELECT COUNT(*) AS table_count FROM information_schema.tables WHERE table_schema='klearvoy_db'; SHOW TABLES;\" ; }"
```

该命令做三件事：

1. 从 `/etc/klearvoy/env` 读取库账号密码（**不经过命令行历史泄露**，用 `MYSQL_PWD` 环境变量传入）；
2. 列出 `flyway_schema_history` 全部记录；
3. 统计 `klearvoy_db` 的表数量并列出表名。

### 2.2 想看实体与现网列是否一致（可选，更稳）

```powershell
# 导出 12 张表的列结构，便于和实体逐列比对
ssh root@95.179.251.153 "sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysqldump -u\"\$U\" --no-data --skip-comments --compact --default-character-set=utf8mb4 klearvoy_db; }" > logs\prod-structure.sql
```

导出后与 `klearvoy-backend/src/main/resources/db/migration/V1__baseline.sql` 做 diff，可提前发现列级漂移。

---

## 三、判定标准（把输出对照此表）

| 观察结果 | 判定 | 下一步 |
|---|---|---|
| 有 `version=1` / `type=BASELINE` / `success=1`，表数 = 12（+ `flyway_schema_history`） | ✅ 基线正确 | 可切 `validate`（先做 §四 演练） |
| 有 `version=1` / `type=SQL` / `success=1`，表数 = 12（+ `flyway_schema_history`） | ✅ 全新库正常建表 | 可切 `validate`（先做 §四 演练） |
| 表里**没有** `flyway_schema_history` | ❌ Flyway 未在现网执行过（可能是旧 jar 仍在跑） | **先别切**：先部署含 Flyway 的 jar 并确认基线写入 |
| `flyway_schema_history` 存在但 `success=0` | ❌ 迁移失败过 | **先别切**：查失败原因（`description` / 日志），必要时补 `V2__*.sql` 修复 |
| 表数量 ≠ 12（或缺少关键表如 `products` / `users`） | ❌ 结构异常或另有手工表 | **先别切**：先排查 |
| `success=1` 但 `type` 既非 BASELINE 也非 SQL | ⚠️ 非预期状态 | 贴输出给我判定 |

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
ssh root@95.179.251.153 "mkdir -p /root/backup && sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysqldump -u\"\$U\" --single-transaction --routines --triggers klearvoy_db | gzip > /root/backup/klearvoy_db_\$(date +%Y%m%d_%H%M).sql.gz; }; ls -lh /root/backup/"
```

### 5.2 切 `validate`（改服务器环境变量，不改仓库）

```powershell
ssh root@95.179.251.153 "echo 'JPA_DDL_AUTO=validate' | sudo tee -a /etc/klearvoy/env && sudo systemctl restart klearvoy-backend"
```

### 5.3 观察启动（关键）

```powershell
# 等待 10 秒后看状态
ssh root@95.179.251.153 "sleep 10; systemctl is-active klearvoy-backend"
# 若为 active，看日志确认无 schema 异常
ssh root@95.179.251.153 "sudo journalctl -u klearvoy-backend --since '2 min ago' --no-pager | tail -40"
```

### 5.4 功能冒烟

```powershell
curl.exe -s https://www.klearvoy.com/api/public/health/readiness
```

期望 `{"status":"UP","checks":{"db":"UP",...}}`。再打开官网首页 / 产品列表 / 后台登录各点一下。

---

## 六、回滚（30 秒，随时可用）

```powershell
ssh root@95.179.251.153 "sudo sed -i '/^JPA_DDL_AUTO=/d' /etc/klearvoy/env && sudo systemctl restart klearvoy-backend && sleep 10 && systemctl is-active klearvoy-backend"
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
ssh root@95.179.251.153 "sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysql -u\"\$U\" klearvoy_db -e 'DROP TABLE flyway_schema_history;'; }"
# 3) 把 ddl-auto 恢复为 update，并删除 /etc/klearvoy/env 中的 JPA_DDL_AUTO
```

> 是否执行第 2 步取决于 §二 核验结果：**现网从未执行过 Flyway → 无需 DROP**。

---

**修订记录**

| 版本 | 日期 | 说明 |
|---|---|---|
| v1.0 | 2026-09（基线 `06f99e4`） | 首版：说明 ddl-auto 切换语义与前置核验必要性、核验命令、判定表、本地干跑、切换与回滚、切换后仓库收尾 |
| v1.1 | 2026-09 | 新增 §九 决策记录：三方案对比、选定"保留并推进 Flyway"的理由、方案 B 退出清单（备查） |
