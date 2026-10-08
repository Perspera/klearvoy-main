# A5 发版：现网 Flyway `V13~V21` + 切 `JPA_DDL_AUTO=validate`（执行包 + 执行结果）

> **日期**：2026-10-05（执行包生成 → 当日执行闭环）
> **对应跟踪项**：`优化点.md` §1 **OP-75** / `未完成任务清单` §一 **A5**
> **依据手顺**：《[Flyway 现网核验与 ddl-auto 切换手顺](../../docs/handbook/Flyway现网核验与ddl-auto切换手顺.md)》§三 补记 / §五 / §六 · 《[部署手顺](../../docs/handbook/部署手顺.md)》§5.1 / §5.2 / §5.3
> **⚠️ 本文件不含任何真实口令/IP**；服务器地址用 `<SERVER_IP>`，凭据一律现场从 `/etc/klearvoy/env` 读。

---

## 版本与合并说明

本文件由两份同日文档合并而成（2026-10-07 文档整理）：

| 原文件 | 性质 | 处置 |
|---|---|---|
| `Klearvoy-A5执行包-现网V13V21发版与ddl-auto切换-2026-10-05.md`（177 行） | **计划面**：现状实测、三条硬约束、五步命令与验收判据、回滚方案 | 并入本文 §0~§3、§7~§8 |
| `Klearvoy-A5发版执行结果与V14自愈修复-2026-10-05.md`（150 行） | **结果面**：阶段 1~5 执行记录、V14 自愈修复、最终线上状态 | 并入本文 §4~§6、§9 |

合并判据沿用本仓既定口径：**保留全部事实、判据与验证证据；只删重复的 TL;DR 与成员索引；按「计划 → 结果」重排**。
两份原文件已删除。**结果已闭环**：§4「阶段 2 首次发版失败回滚」的失败在 §5 被修复、§6 重发成功，
所以下文保留的失败记录是**经过验证已被解决的问题**，不是待办。

---

## 0. 执行前现状（2026-10-05 实测，已核验）

| 项 | 实测值 |
|---|---|
| `MAX(version)` | **12**（`V1/BASELINE` + `V2 ~ V12` 全 `success=1`） |
| 业务表数 | **16**（`SHOW TABLES` 17 行，含记账表） |
| `products` 行数 | 10 |
| `V8 ~ V11` 删列 | ✅ 已于 **2026-09-24** 执行完毕（不可逆、当时**无备份**） |
| 待跑迁移 | **`V13 ~ V21`，共 9 个**（仅 `V21` 破坏性） |
| 服务 | `active`；jar = `/opt/klearvoy/klearvoy-backend-1.0.0.jar`（70.5 MB，`klearvoy:klearvoy`，2026-09-29 07:10） |
| `JPA_DDL_AUTO` | 未显式设置（0）—— 即当前仍是 `application.yml` 默认的 `update` |
| `CORS_ALLOWED_ORIGINS` | 已设置（1）—— 缺它新 jar 起不来 |
| `/root/backup/` | ⚠️ **不存在**（从未备份过） |

---

## 1. ⚠️ 先读：三条硬约束

1. **顺序不可颠倒**：必须**先发版**（让 Flyway 跑完 `V13~V21`）**→ 再核验 → 最后才切 `validate`**。
   提前切会因实体引用 `V13/V14` 建的表而不存在，抛 `SchemaManagementException`，**服务起不来**。
   （实体层 27 个 `@Table` vs 现网 16 张表。）
2. **`V21` 会删数据**：`DELETE FROM product_images` + `DELETE p FROM products p`（清除 15 条历史测试产品）。
   部署判据现在会把它判为 `destructive` ⇒ **`deploy` 必须加 `-AllowDestructive`**（这是 2026-10-05 判据修复后的预期行为，不是故障）。
3. **备份是硬要求**：`V13~V20` 会灌入/修改产品数据（`V16` 导入 2026 产品、`V17` 回填、`V18/V19/V20` 改数据），
   `V21` 删数据。**备份必须在第一次重启之前做完**（§2）。

---

## 2. 第 1 步：备份（务必先做）

```powershell
# 在服务器上执行；备份目录此前不存在，需先建
ssh <SSH_USER>@<SERVER_IP> "sudo mkdir -p /root/backup && sudo mysqldump --single-transaction \
  --routines --triggers klearvoy_db | gzip > /root/backup/klearvoy_db_before_V13-V21_20261005.sql.gz && \
  ls -lh /root/backup/"
```

**验收判据**：`ls -lh` 能看到非零大小文件。
**为什么是 `--single-transaction`**：`V16` 会大批 INSERT，加锁备份会与发版互相阻塞。

---

## 3. 第 2~5 步：发版 → 核验 → 切 `validate`

> 命令块与验收判据按本仓惯例从略复述，**完整可复制步骤以手顺为准**：
> 《[Flyway 现网核验与 ddl-auto 切换手顺](../../docs/handbook/Flyway现网核验与ddl-auto切换手顺.md)》§三 / §五 / §六 · 《[部署手顺](../../docs/handbook/部署手顺.md)》§5。
> 此处只保留**本次实际用到的动作序列与判据要点**。

| 步 | 动作 | 验收判据 |
|---|---|---|
| 2 | 上传新 jar 到 `/opt/klearvoy/incoming/` | 文件大小与本地构建产物一致 |
| 3 | `release.sh deploy --yes --allow-destructive` | Flyway 跑完 `V13~V21`；`MAX(version)=21` |
| 4 | 核验：`SHOW TABLES` / `products` 计数 / 公开接口 200 | 业务表 **27**（+记账表 = 28 行）；`products` 209 |
| 5 | 切 `JPA_DDL_AUTO=validate` 并重启 | 启动日志 **`Successfully validated 22 migrations`**；无 `SchemaManagementException` |

---

## 4. 执行结果：阶段 1~2（备份成功，首次发版**失败并回滚**）

- **阶段 1 备份** ✅ 按 §2 完成，`/root/backup/` 首次建立。
- **阶段 2 首次发版** ❌ **失败，已回滚**。

根因：`Table 'klearvoy_db.product_images' doesn't exist`。

**为什么 dev 绿、现网红**：现网 `V1` 是走 Flyway **BASELINE** 打标记、**从未真正执行脚本**，
该表在现网从来不存在；而 dev 库是从 `V1` 完整跑起的，真建了这张表。
⇒ 这是一类**测试环境掩盖生产事实**的缺陷，不是手误。

---

## 5. 修复：方案 A —— 让 `V14` 自愈

在 `V14` 的 `ALTER TABLE product_images` 之前补 `CREATE TABLE IF NOT EXISTS`（定义与 `V1` **逐字一致**），
使该迁移无论目标库里有没有这张表都能跑通。

**`flyway repair()` 不可直接用的原因**：它有副作用——会把当时未成功的 `V13` 也标成 `type='DELETE'` 的**墓碑行**。
⇒ 处置：**手工删除墓碑行** + 手工 `INSERT` `V14` 的 `success=1`，checksum 记 **`839996392`**。

> **教训（已登记）**：迁移脚本引用"历史遗留表"时，`CREATE TABLE IF NOT EXISTS` **不是美化，是必需**。

---

## 6. 结果：阶段 3~5 全部闭环 ✅

| 项 | 最终线上状态 |
|---|---|
| `MAX(version)` | **21** |
| 表数 | **27 业务表 + 1 记账表 = 28** |
| `products` | **209** 行 |
| `product_images` | **208** 行，**带 `variant_id`** |
| `JPA_DDL_AUTO` | **`validate`** |
| 启动日志 | **`Successfully validated 22 migrations`** |
| 旁证 | `PLAN_PENDING` 由 9 → **7**，印证 `V13`/`V14` 记账已修好 |

仓库侧提交：`9f8456f` + `fed4ca5`（后者同时收口四份文档）。

---

## 7. 回滚（30 秒内可回，但有边界）

- 能回滚的**只有** `JPA_DDL_AUTO=validate` 这一个开关（改回 `update` 重启即可）。
- **回滚不了已经跑过的迁移** —— `V21` 删掉的 15 条产品**只能靠 §2 的备份恢复**。
- ⇒ 所以「切换要选低峰期」+「§2 备份必须先做」两条都不是建议。

---

## 8. 切换成功后：回仓库收尾

现网验证通过后，把仓库默认值也改为 `validate`（让新环境默认安全）：

```yaml
# klearvoy-backend/src/main/resources/application.yml
spring:
  jpa:
    hibernate:
      ddl-auto: ${JPA_DDL_AUTO:validate}   # 原为 ${JPA_DDL_AUTO:update}
```

```powershell
cd klearvoy-backend; ./mvnw.cmd -B test
```

> 生产仍由 `/etc/klearvoy/env` 的 `JPA_DDL_AUTO` 显式控制，仓库默认值只影响新环境与本地。
> `DdlAutoProductionCheck` **留着**——之后只要有人在服务器上把它设回 `update`，prod 启动仍会打 ERROR。

---

## 9. 收尾清单（完成后要同步的文档）

| # | 文件 | 改什么 |
|---|---|---|
| 1 | `优化点.md` §1 | **删掉 OP-75 行**（§1 由 5 条 → 4 条）；§3 导航追加；修订记录加一行 |
| 2 | `优化点.md` §0 | 「🔧 待人工操作」**2 → 1**（只剩 A3）；括号 `A3 / A5` → `A3` |
| 3 | `未完成任务清单` §一 | A5 行改 ✅ 完成（附本次核验读数） |
| 4 | 《Flyway 现网核验》手顺 | 顶部进度块改「已完成」；§三 补记补实际执行结果；修订记录 v1.6 |
| 5 | `部署手顺.md` | §0.3 快照的 Flyway 行改「已到 V21、27 张表」；修订记录 v2.8 |
| 6 | 守卫 | 跑 `node scripts/check-doc-tables.mjs docs CODE_WIKI.md` |

> ⚠️ **别忘 §8 那步仓库侧默认值切换** —— 它是 OP-75 标题里的后半句，不切等于没完成。

---

## 附：遗留

`git push origin main` 尚未执行（需 `git -c http.proxy=http://127.0.0.1:7897 push origin main`）。
