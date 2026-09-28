# Klearvoy 上线预检「假失败」根因排查与修复

**日期**：2026-09-24
**场景**：调试复盘 + 全流程交付（根因定位 → 契约修复 → 守卫落地 → 文档同步）
**评审对象**：`D:\个人项目\klearvoy-main`（`deploy/release.sh` 的 `plan` 判据链）
**参与成员**：排障手（根因与爆炸半径）+ 质量门神（契约语义与操作者体验）+ 主理人汇编 + 实现/审计子作业
**团队**：`gstack-plan-verdict`
**性质**：**一次性根因排查**（已修、已加守卫、已同步文档）

---

## 📌 TL;DR（执行摘要）

- **整体结论**：🟢 通过 —— 用户报的「`plan` 失败了」**不是失败**，是一个**设计好的拒绝上线被写成了"脚本崩了"**。已定位、已修、已加守卫。
- **阻塞项数量**：0（本次修复项）；另登记 2 个**有意不做**的待拍板/待做项（OP-110 / OP-111）。
- **关键数字**：`release.sh:1241` 是 `main()` 的 case 臂行号（**不是错误点**，永远是 1241）；真跑 11 个待跑迁移中 4 个破坏性（V8~V11 删列）；本地进程码 **0**。
- **下一步**：用户确认备份后执行 `./deploy/release.ps1 deploy -AllowDestructive`，完事 `verify`；证书一律 `certbot certonly --webroot`（**别用** `--nginx`）。

---

## 🎯 核心结论卡片

| 项目 | 内容 |
|------|------|
| Go / No-Go | 🟢 Go（可继续上线） |
| 严重度分布 | 🔴 1（fail-open：`plan` 漏判 `unknown`）/ 🟠 1（误导性诊断）/ 🟡 2（OP-110 verify 假绿、OP-111 计数多报 1）/ 🟢 0 |
| 关键行动项 | 4 条（见行动清单） |
| 建议负责人 | 上线执行：项目 owner；`verify` 口径拍板：项目 owner |

---

## 1. 各成员核心结论

### 🔧 排障手（调试与根因）

- **核心判断**：`plan` **成功**。三条独立证据：① 结论行 `PLAN_VERDICT=destructive` 已产出（打印在 `return` 之前）；② 那条 `[ERROR] …:1241 处失败` 的 `1241` 是 dispatch 臂行号而非错误点（用真脚本 source + 桩 `cmd_plan` 复现出行号语义对照：设计性 `return` 经 case → 报 case 臂行；未预期 `false` → 报真实失败命令行；`die` 路径**不打这句**）；③ 本地零 `ERR`。
- **爆炸半径逐项**：`plan` = **唯一误伤**；`rollback`（`return "$rc"`，`:1185`）是**同机制但非误伤**（`rc=1` 只来自真失败），消息形状雷同易混；`init` 不受影响（硬失败走 `die`，不打"脚本在…处失败"）；`verify`（恒 `return 0`）与 `status`（恒 0）不受影响，**但反向构成"假绿"隐患**。
- **关键建议**：区分线索对操作者都不直观 ⇒ 必须改口径，不能只靠"经验判断"。另外点出**`Get-RemotePlan` 的 `Exit` 字段全仓无读取点**，是本次能"静默"的原因。

### ✅ 质量门神（QA 与发布）

- **核心判断**：**是缺陷** —— 操作者体验 / 契约语义超载，**非功能缺陷**。`PLAN_*` 才是正确的机器可读通道，退出码被借去表达结论是错的设计。
- **关键建议**：改远端而非只改本地 —— `cmd_plan` 末 `return $rc` → `return 0`；**单改本地不足以消掉远端那行 ERROR**，所以本地要**再补一句明确成功/结论行**。
- **风险面认定**：`cmd_deploy` 不受影响，**前提是不动 `check_pending_migrations` 的契约**；把那个函数改成恒 0 会静默放行破坏性迁移。
- **指出单元测试不会变红** ⇒ **守卫是必需的**，并给了操作者 5 步 runbook（手工 `mysqldump --single-transaction --routines --triggers … | gzip`、核 V8~V11 的 `INSERT…SELECT`、`-DryRun`、正式上线、`verify`／手工 `gunzip -c | mysql` 兜底，因为 `rollback` **不恢复数据库**）。

### 🔍 审计子作业（附带项）

- **核心判断**：两个附带问题**都成立**。① `verify` 无任何路径能以非零码退出（curl 全在 `|| true` 内、`systemctl` 有兜底、`db_query` 有 `|| true`），本地 `Invoke-Remote` **契约上**会 `Fail` 但**永不触发**，且**无任何文档**声称它会失败；② `PLAN_PENDING` 多报 1 个（`FLYWAY_BASELINE_VERSION=1` 已有库不执行，`:431` 先计数、`:455` 的 `continue` 只跳过破坏性判定、未从 `pending` 剔除）。
- **关键建议**：两者都**不在本批做** —— 前者要先拍板"哪些状态码算通过"（属设计决策），后者是纯显示口径、要动 `check_pending_migrations` 的邻域。

---

## 2. 综合审查发现（去重合并后按严重度排序）

| # | 严重度 | 类别 | 位置 | 问题描述 | 建议 | 来源成员 |
|---|--------|------|------|---------|------|---------|
| 1 | 🔴 | 契约 / 假绿 | `deploy/release.ps1:830-846`（`Invoke-PlanOnly`） | **漏判 `unknown`**：`Invoke-Deploy` 在 `:792` 做了 fail-closed 拒绝，`plan` 没做 ⇒ 远端"判不出来"时本地正常退出 0，**一次 fail-closed 拒绝被吞** | 补 `unknown → Fail`，与 `Invoke-Deploy` 同口径 | 排障手 / 主理人 |
| 2 | 🟠 | 诊断误导 | `deploy/release.sh:1086` + `:166-171` | 退出码被借去表达结论 ⇒ 正常拒绝与"脚本崩了"同形；`1241` 为 case 臂行号，**永远不变** | `cmd_plan` 改 `return 0`；本地补结论性说明 | 质量门神 / 排障手 |
| 3 | 🟡 | 操作者体验 | `docs/handbook/上线脚本使用手顺.md` §3.1 | 原文**一字未提** `plan` 的退出码语义，读者无从判断它算不算失败 | 补退出码语义 + `1241` 为何是误报 + 修订记录 v1.2 | 质量门神 |
| 4 | 🟡 | 假绿 | `deploy/release.sh:760-799`（`cmd_verify`） | HTTP 码只 `printf` 不判定，唯一返回 `return 0` ⇒ 冒烟全 500 也报"通过" | 登记 **OP-110** 待拍板（先定"哪些状态码算通过"） | 审计子作业 |
| 5 | 🟡 | 显示口径 | `deploy/release.sh:431` vs `:455` | baseline 版本 `V1` 被算进"待跑" ⇒ `待跑 11 个` 应为 10（`PLAN_HARD` 未受影响） | 登记 **OP-111**，单独一批修并配守卫 | 审计子作业 |
| 6 | ⚪ | 设计说明 | `deploy/release.sh:1185`（`cmd_rollback`） | `return "$rc"` 消息形状与 `plan` 雷同，易与"预期结论被记成失败"混淆 | **不改**（`rc=1` 只来自真失败），但在报告与注释里点明区别 | 排障手 |

---

## ✅ 行动清单

| # | 行动 | 负责方 | 紧急度 | 状态 |
|---|------|--------|--------|------|
| 1 | 确认已备份后执行 `./deploy/release.ps1 deploy -AllowDestructive` | 项目 owner | P0 | ⏳ 待你执行（`.workbuddy-ai/artifacts/交付报告-上线脚本缺陷修复.md` §十 有完整 runbook） |
| 2 | 上线后跑 `./deploy/release.ps1 verify`；HTTPS 证书一律 `certbot certonly --webroot`（**别用** `--nginx`） | 项目 owner | P0 | ⏳ 待你执行 |
| 3 | 拍板 `verify` 该拦哪些状态码（前端 `$WEB_URL` 很可能 301/308，判 `!= 200` 会误报） | 项目 owner | P1 | ⏳ 待拍板（OP-110） |
| 4 | 修 `PLAN_PENDING` 的 baseline 计数（真值 10 而非 11）并配自己的守卫 | 项目 owner | P2 | ⏳ 待做（OP-111） |

---

## ⚠️ 待完善 / 已知局限

- **真机未复跑**：修复后的 `plan`／`deploy` 尚未在服务器上跑过（本沙箱**无法创建子进程**，`ssh`／`scp` 的真实行为只能真机验证）。**别把"本机跑不了"读成"已验证"**。
- **CI 上的首次真实运行未观察到**：新守卫与新增 10 条断言的 CI 表现要等下一次 push 才看得到（本地全绿）。
- **本机无 shellcheck**：`release.sh` 未过真 shellcheck（CI 的 `deploy` job 会跑 `-S warning`）。
- **本次修复触及的文件靠守卫互锁**：`cmd_plan` 只能由 `check-plan-verdict-contract.mjs` + `release-lib.test.sh` 的行为化断言共同守；单靠其中任一都不够（前者是静态切片，后者依赖桩）。
- **`verify` 与 `PLAN_PENDING` 两个已知缺陷仍在**（有意本批不做，见上表 #4 / #5）。

---

## 📚 成员产出索引

- gstack-investigator（排障手）原始产出：根因三面证据链、行号语义对照实验、爆炸半径逐子命令结论、PS 5.1 退出码实测 —— 已汇编进本报告 §1 / §2，并落盘到 `.workbuddy-ai/artifacts/交付报告-上线脚本缺陷修复.md` §十。
- gstack-qa-lead（质量门神）原始产出：契约语义定性（"操作者体验 / 语义超载"）、改法风险面（`check_pending_migrations` 契约不可动）、5 步上线 runbook、两处事实修正（测试耗时 2m56s；`PLAN_PENDING` 可能多报）—— 已汇编并据此调整了实现规格。
- 实现子作业（`impl` / `impl2`）产出：三处代码改动 + 10 条行为化断言 + 两组变异验红 —— 提交 `b836bb0`。
- 审计子作业产出：`verify` 假绿与 `PLAN_PENDING` 计数的行号级证据 —— 登记为 OP-110 / OP-111。

---

## 附：紧接其后真机跑 `deploy` 被拦停（同日，第 [9] 步）

**现象**：用户执行 `./deploy/release.ps1 deploy -AllowDestructive`。后端全过（`jar 内迁移脚本 11 个`、
产物 67.3 MB），在 **[9] 前端生产构建变量** 被 `Fail` 拦住，报：

> `NEXT_PUBLIC_API_URL` 会被烘进**浏览器**代码，当前生效值是 `'http://localhost:8080'`（来自 `.env.local`）。

**根因不在守卫，配置不生效 —— 而那一行"看着写了"**：
`klearvoy-web/.env.production.local` 把置空**写成了注释**：

```
# NEXT_PUBLIC_API_URL=
```

`Read-EnvMap`（`release.ps1:151`）遇到 `#` 开头即 `continue`，于是该 key 在此文件**"不存在"**，
优先级链（`.env.production.local > .env.local > .env.production > .env`）直接落到 `.env.local`
的 `http://localhost:8080` —— 正落在守卫的拒绝口径内。**守卫判得对，文件才是错的。**

**判据（当场复刻解析语义，别靠读文件猜生效值）**——把 `Read-EnvMap` + `Get-EffectiveFrontendEnv`
的语义复刻跑一遍：

| | 生效值 | 来自 |
|---|---|---|
| 修复前 | `'http://localhost:8080'` | `.env.local`（守卫 Fail） |
| 修复后 | `''` | `.env.production.local`（走同域相对路径 = 生产口径） |

**改动**：解除注释（`NEXT_PUBLIC_API_URL=` 真·空值）。**没有**删 `.env.local` —— 删了本地 dev 就不方便，
且 `.env.production.local` 存在的意义正是压过 `.env.local`。同时把"这一行不能被注释掉 + 为什么"
写进文件内注释，避免下次又被顺手注释掉。

**⚠️ 一条要紧的残留**：`klearvoy-web/.gitignore:36` 是 `.env*`（只放行 `.env.example`）
⇒ **`.env*` 全部未跟踪，这个修复不会进任何提交、只在本机生效**。换机器或换人执行会让同一个坑
原样复现。要根治应改**已入仓**的 `.env.example` 说明，或让脚本给出**判据级**报错
（"该行存在但是注释"）—— 本次未做。

**新缺陷族（值得记）**：**"配置写在注释里"** —— 文件看着有那一行，解析器当注释跳过。
同族风险面：`.env*` / `docker-compose.yml` / `nginx.conf` / `application-*.yml`。
**排查动作**：见到"配置明明写了却不生效"，先确认那行**有没有被注释**。

> 另：`NEXT_PUBLIC_SITE_URL` 未设置时守卫会给 `WARN`，**良性** —— `sitemap.ts` / `robots.ts` /
> 各 `page.tsx` 都写的是 `process.env.NEXT_PUBLIC_SITE_URL || 'https://www.klearvoy.com'`。

**提交**：`5643b6a fix(deploy): .env.production.local 置空行被注释 → 解除注释，防 localhost 烘进产物`

---

> 本报告由软件工坊 AI 协作生成，关键决策请由工程负责人复核。
