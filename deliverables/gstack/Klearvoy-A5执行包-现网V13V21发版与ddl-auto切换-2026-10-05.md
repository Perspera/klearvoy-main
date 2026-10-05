# A5 执行包 —— 现网 Flyway `V13~V21` 发版 + 切 `JPA_DDL_AUTO=validate`

> **生成时间**：2026-10-05（现网核验已执行完毕）
> **对应跟踪项**：`优化点.md` §1 **OP-75** / `未完成任务清单` §一 **A5**
> **依据手顺**：《[Flyway 现网核验与 ddl-auto 切换手顺](../../docs/handbook/Flyway现网核验与ddl-auto切换手顺.md)》§三 补记 / §五 / §六 · 《[部署手顺](../../docs/handbook/部署手顺.md)》§5.1 / §5.2 / §5.3
> **⚠️ 本包不含任何真实口令/IP**；服务器地址用 `<SERVER_IP>`，凭据一律现场从 `/etc/klearvoy/env` 读。

---

## 0. 现状（2026-10-05 实测，已核验）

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
ssh <SSH_USER>@<SERVER_IP> "mkdir -p /root/backup && sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysqldump -u\"\$U\" --single-transaction --routines --triggers klearvoy_db | gzip > /root/backup/klearvoy_db_\$(date +%Y%m%d_%H%M).sql.gz; }; ls -lh /root/backup/"
```

**验收判据**：`ls -lh` 看到文件**非空**（本项目当前数据量下应为百 KB 以上量级），且时间戳是刚才。

> ⚠️ 2026-09-24 那轮跑 `V8~V11` 删列时**没有备份**（`/root/backup/` 至今不存在）。
> 这次补上，且 `V13~V21` 的写数据量比那次更大。

---

## 3. 第 2 步：发版（含 9 个待跑迁移）

```powershell
# 在仓库根目录执行
./deploy/release.ps1 plan                       # 先看预检结论
```

**预期**：`PLAN_VERDICT=destructive`、`PLAN_PENDING=9`（`V13~V21`）、`PLAN_HARD=1`（仅 `V21`）。
⚠️ `PLAN_PENDING` 若报 **10**，是把 `V1` baseline 也算进去了的旧口径 —— 现在已剔除，应为 **9**。

> ⚠️ 本机 PowerShell 走代理才能连 GitHub（推代码时）；但 `release.ps1` 连的是服务器 SSH，
> **不需要代理**。若 `plan` 报网络错，先确认服务器可达（`ssh <SSH_USER>@<SERVER_IP> "echo ok"`）。

```powershell
# 预检通过、且已确认 §2 备份完成后：
./deploy/release.ps1 deploy -AllowDestructive
```

**执行中应看到**：
- 后端构建 → 上传 → 第 [2] 步按 `--allow-destructive` 放行，并**单独点名**「其中 1 个会**删数据**（DELETE）：`V21`」
- 第 [3] 步备份（脚本自身也会备一次）
- `Successfully applied 9 migrations` → `now at version v21`
- 健康门禁通过

---

## 4. 第 3 步：核验（必须到 `MAX(version)=21`）

```powershell
ssh <SSH_USER>@<SERVER_IP> "sudo grep -E '^DB_(USERNAME|PASSWORD)=' /etc/klearvoy/env | cut -d= -f2- | { read U; read P; MYSQL_PWD=\"\$P\" mysql -u\"\$U\" klearvoy_db -e \"SELECT version, description, type, success FROM flyway_schema_history ORDER BY installed_rank; SELECT COUNT(*) AS table_count FROM information_schema.tables WHERE table_schema='klearvoy_db'; SELECT COUNT(*) AS products FROM products;\"; }"
```

**验收判据（对照《Flyway 现网核验》§三）**：

| 项 | 期望 |
|---|---|
| 记账条数 | **21** |
| `MAX(version)` | **21** |
| 全部 `success` | 全 `1`（无 `0`） |
| 业务表数 | **27**（`SHOW TABLES` 共 28 行） |
| `products` 行数 | 应为 **10 - 15 + 新增**（`V16` 导入 2026 产品、`V21` 删 15 条历史测试产品）—— 以实际业务预期为准，不是固定值 |

**任一不符 → 停在这一步，不要切 `validate`**，按 §三 判定表排查。

---

## 5. 第 4 步：切 `validate`

```powershell
ssh <SSH_USER>@<SERVER_IP> "echo 'JPA_DDL_AUTO=validate' | sudo tee -a /etc/klearvoy/env && sudo systemctl restart klearvoy-backend"
```

```powershell
# 等待 10 秒后看状态
ssh <SSH_USER>@<SERVER_IP> "sleep 10; systemctl is-active klearvoy-backend"
# 若为 active，看日志确认无 schema 异常
ssh <SSH_USER>@<SERVER_IP> "sudo journalctl -u klearvoy-backend --since '2 min ago' --no-pager | tail -40"
```

**⚠️ 关键判读信号**：后端启动时会跑自检 `DdlAutoProductionCheck` ——
**切换后若仍看到它打 ERROR，说明环境变量没生效**（`/etc/klearvoy/env` 没写进去、或服务没真正重启），
此时 `ddl-auto` 其实还是 `update`，属"以为切了其实没切"。

**若启动失败**（`SchemaManagementException`）→ 立刻执行 §7 回滚。

---

## 6. 第 5 步：功能冒烟

```powershell
curl.exe -s https://www.klearvoy.com/api/public/health/readiness      # 期望 {"status":"UP","checks":{"db":"UP",...}}
```

⚠️ **本次要额外验两条**（对应 `V13/V14` 的产品字典与新列）：
1. **产品列表 / 产品详情页实际打开** —— 确认 `category_id` / `style_id` / `sht_model` 等新列已生效、
   产品名与译文正常显示（`V8~V11` 把名称搬进了翻译表）。
2. **后台产品编辑页** —— 打开一个 2026 导入的产品（`V16` 灌入），确认变体 / 材质 / 表面处理
   （`product_variants` / `product_materials` / `product_finishes` 三张 `V14` 新表）能正常读写。

---

## 7. 回滚（30 秒）

```powershell
ssh <SSH_USER>@<SERVER_IP> "sudo sed -i '/^JPA_DDL_AUTO=/d' /etc/klearvoy/env && sudo systemctl restart klearvoy-backend && sleep 10 && systemctl is-active klearvoy-backend"
```

> ⚠️ **这条只回滚 `validate`，回滚不了已跑过的迁移。**
> `V13~V21` 跑完后结构与数据已变：旧 jar 换回去也起不来（结构不匹配），
> `V21` 删掉的 15 条产品**只能靠 §2 的备份恢复**。
> ⇒ 所以「切换要选低峰期」+「§2 备份必须先做」两条都不是建议。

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

## 9. 完成后要同步的文档（收尾清单）

| # | 文件 | 改什么 |
|---|---|---|
| 1 | `优化点.md` §1 | **删掉 OP-75 行**（§1 由 5 条 → 4 条）；§3 导航追加；修订记录加一行 |
| 2 | `优化点.md` §0 | 「🔧 待人工操作」**2 → 1**（只剩 A3）；括号 `A3 / A5` → `A3` |
| 3 | `未完成任务清单` §一 | A5 行改 ✅ 完成（附本次核验读数） |
| 4 | 《Flyway 现网核验》手顺 | 顶部进度块改「已完成」；§三 补记补实际执行结果；修订记录 v1.6 |
| 5 | `部署手顺.md` | §0.3 快照的 Flyway 行改「已到 V21、27 张表」；修订记录 v2.8 |
| 6 | 守卫 | 跑 `node scripts/check-doc-tables.mjs docs CODE_WIKI.md` |

> ⚠️ **别忘 §8 那步仓库侧默认值切换** —— 它是 OP-75 标题里的后半句，不切等于没完成。
