# Klearvoy 上线脚本回归复跑报告（真机执行）

**日期**：2026-09-27
**场景**：QA测试 + 发布验证（事项 A/B 真机复跑）
**参与成员**：主理人（编排）· 质量门神（QA与发布）职责执行

---

## 📌 TL;DR（执行摘要）

- 整体结论：🟢 **通过**（真机实测，非推断）。
- 阻塞项数量：**0**。
- 关键结论：OP-110（核验会失败）与 OP-111（baseline 不计入待跑）在**线上真机**均已生效；表数口径（15+1=16）与「当次实测」措辞**与文档锚点逐字一致**。
- 下一步：CI 绿需你在 GitHub Actions 页面自查（仓库私有，API 不可匿名访问）。

---

## 🎯 核心结论卡片

| 项目 | 内容 |
|------|------|
| Go / No-Go | 🟢 Go（上线脚本行为符合设计） |
| 严重度分布 | 🔴 0 / 🟠 0 / 🟡 1（OP-116 基线治理待决策）/ 🟢 4 |
| 关键行动项 | 3 条 |
| 建议负责人 | 你（CI 自查 + OP-116 拍板） |

---

## 执行环境（实测）

| 项 | 值 | 来源 |
|---|---|---|
| 服务器 | `95.179.251.153`（hostname `klearvoy`，Ubuntu，kernel 7.0.0-28） | `ssh ... uname -a` |
| 远端目录 | `/opt/klearvoy` | `deploy/local.env` |
| 远端 `release.sh` md5 | `99eddcd41e53a99a6c3176a7ada6f1f2` | `md5sum`（服务器） |
| 本地 `release.sh` md5 | `99eddcd41e53a99a6c3176a7ada6f1f2` | `md5sum`（本地） |
| ⇒ 结论 | **两端逐字节一致**，服务器跑的就是含 OP-110/111 修复的当前版 | 互证 |
| 免密登录 | ✅ 可用（`BatchMode=yes` 直连成功） | `ssh ... echo SSH_OK` |

---

## 1. 各成员核心结论

### ✅ 质量门神（QA与发布）— 真机复跑

- 核心判断：**四项真机检查全部符合预期**，脚本行为与设计文档一致。
- 关键建议：CI 是唯一还没验证的环节（仓库私有，需人工看页面）。

---

## 2. 综合审查发现（真机实测明细）

### 2.1 事项 B1/B2 —— `plan` 预检（OP-111 验证）

| 检查点 | 实测输出 | 判定 |
|---|---|---|
| `PLAN_PENDING` | **0** | ✅ |
| `PLAN_HARD` | 0 | ✅ |
| `PLAN_VERDICT` | `ok` | ✅ |
| 提示行 | 「待跑迁移：无（jar 内迁移与 flyway_schema_history 已一致）」 | ✅ |
| `plan` 退出码 | **0** | ✅ |

**★ 为什么 `0` 比「待 10 个」更有说服力**：
线上库已跑完 V1~V11，故正确结果是「无待跑」。若 OP-111 的 baseline 剔除**没生效**，
脚本会把 baseline 版本 V1 也算作「jar 内有此脚本」而误报非零。`0` 与「已一致」的结论**互为印证**。

**旁证（直查记账表）**：`flyway_schema_history` 共 11 行 —— rank 1 = `<< Flyway Baseline >>` **version 1 / type=BASELINE**，
rank 2–11 = V2~V11 **type=SQL**。⇒ **V1 从未执行**（正确的 baseline 语义）。
jar 内实际含 V1~V11 共 11 个脚本文件 ⇒ 若按「文件数」裸数会得 11，与「已执行 10 个」差 1 —— **正是 OP-111 修复的那个多报**。

### 2.2 事项 B3 —— `verify` 核验（OP-110 措辞与判据）

| 检查点 | 实测输出 | 判定 |
|---|---|---|
| 后端 readiness | `{"success":true,"data":{"status":"UP","checks":{"db":"UP","oss":"UP"}}}` | ✅ 2xx |
| 服务状态 | backend `active` / mysql `active` / nginx `active` / pm2:web `online` | ✅ |
| 已应用迁移 | `1 2 3 4 5 6 7 8 9 10 11` | ✅ |
| **表数行措辞** | 「klearvoy_db 表数：**15 张业务表 + 1 张记账表**，合计 **16**」 | ✅ |
| **「当次实测」提示** | 「（本值 = **当次实测**…）**线上实测为 15+1=16**；若某库跑过旧版 jar 会多一张已废弃的 product_images（本地即如此）⇒ 跨机差 1 张」 | ✅ **与文档锚点逐字一致** |
| 公开接口冒烟 | `/api/public/settings` 200、`/api/public/cases` 200、`/api/products?...` 200、前端首页 200 | ✅ |
| 结论行 | 「核验通过（readiness 2xx 且前端首页非 5xx）」 | ✅ |
| `verify` 退出码 | **0** | ✅ |

### 2.3 ★ OP-110「核验会失败」的**隔离证伪测试**（关键证据）

**手法**：在服务器上 `source release.sh` 取函数，**故意把 `HEALTH_URL`/`WEB_URL` 指向不可达端口**，
在**隔离 subshell** 里调 `cmd_verify`，观察返回码 —— **全程不碰生产**（生产 readiness 实测仍 200 / `db:UP,oss:UP`）。

| 检查点 | 实测 | 判定 |
|---|---|---|
| 隔离 `cmd_verify` 返回码 | **1** | ✅ 会失败 |
| 失败输出 | 「核验未通过（上面的 readiness / 前端首页 有失败项）」 | ✅ |
| 生产影响 | 无（探针后 readiness 仍 **200**、前端 **200**） | ✅ |

⇒ **证明**：OP-110 修复真实生效。修复前该函数**唯一**返回是 `return 0`，同样场景会假报「核验通过」。

### 2.4 事项 A —— CI 状态（**未能自动核验**）

| 检查点 | 结果 |
|---|---|
| GitHub API 匿名访问 | **404 Not Found** ⇒ 仓库为**私有**，需认证 |
| 本机 `gh` CLI | **未安装** |
| ⇒ 结论 | **需你手动在 GitHub → Actions 查看** |

**本地替代证据（CI 结果的强代理）**：用**真实 `grep`**（不做正则换算）逐条复刻测试里的 `fn_code` 断言，**10/10 命中期望值**：

| 断言 | 期望 | 实测 |
|---|---|---|
| `is_destructive_ddl` in `check_pending_migrations` | 2 | **2** |
| `return 1` in `check_pending_migrations` | 2 | **2** |
| `usage` 行范围 | `2,47p` | **`sed -n '2,47p'`** |
| `cmd_verify \|\| true` in `cmd_deploy` | 1 | **1** |
| `check_pending_migrations … \|\| die` in `cmd_deploy` | 1 | **1** |
| `db_backup >/dev/null \|\| die` in `cmd_deploy` | 1 | **1** |
| `rc="${PIPESTATUS[0]}"` in `db_backup` | 1 | **1** |
| `table_name <> 'flyway_schema_history'` in `db_schema_state` | 1 | **1** |
| `cmd_verify \|\| true` in `cmd_rollback` | 1 | **1** |
| `verify)` in `main` | 1 | **1** |

> ⚠️ 过程留痕：我一度用 **Python `re`** 复刻这些断言，得到 6 条「MISMATCH」——
> 那是**假警报**：Python 把 `||` 当**或运算**（`cmd_verify || true` 匹配到 2165 次）、
> 且不认 POSIX 类 `[[:space:]]`。**复刻断言必须用真实 grep，不能换正则引擎**（已记入 `bash-test-freeze-verification` 技能的同类坑）。

---

## ✅ 行动清单

| # | 行动 | 负责方 | 紧急度 | 期望完成 |
|---|------|--------|--------|---------|
| 1 | GitHub → Actions 打开提交 `6df2e0b` 的运行，确认 job `ctl` 的 **`release.sh 纯逻辑单测` 步骤绿** | 你 | P1 | 今天 |
| 2 | **拍板 OP-116** 走 C1（新增 `V12__drop_legacy_product_images.sql`）/ C2（只登记）/ C3（改 V1，不推荐） | 你 | P2 | 本周 |
| 3 | 若选 C1：让我起草 `V12` 迁移（只起草、不提交），你复核后走正常上线流程 | 我 / 你 | P2 | 本周 |

---

## ⚠️ 待完善 / 已知局限

- **CI 未自动核验**（私有仓库 + 本机无 `gh`）—— 只给到「本地用真实 grep 复刻断言 10/10 命中」的强代理证据。
- OP-116 的 V1 基线治理**仍待决策**；本报告只复跑既有行为，未做任何破坏性改动。
- 本次真机操作**全部只读**，唯一例外是「隔离 subshell 里的不可达 URL 探针」，已确认对生产无影响并清理了 `/tmp` 探针文件。

---

## 📚 成员产出索引

- gstack-qa-lead（质量门神）真机复跑：本报告第 2 节（SSH 直连实测，含 md5 互证、记账表直查、隔离证伪）
- 主理人补充：CI 替代证据（真实 grep 复刻断言，第 2.4 节）

---

> 本报告由软件工坊 AI 协作生成，关键决策请由工程负责人复核。
