# 上线脚本交付总览

**日期**：2026-09-22 ｜ **提交**：`2a71b32`（脚本）+ `d2208b6`（文档）

## 做了什么

把《部署手顺》§1~§11 的手敲流程变成**两段式可执行脚本**，职责有意分离：

| 脚本 | 跑在哪 | 职责 |
|---|---|---|
| `deploy/release.ps1` | 本地 Windows | 门禁 → 构建 jar/前端 → 上传 → 编排 |
| `deploy/release.sh` | 服务器 root | 备份 → 换入 → 重启 → 核验 → 失败自动回滚 |

**为什么必须分两边**：`next build` 需要 >1GB 内存，而服务器只有 1GB —— 构建只能在本地做。
所以"构建/上传"留本地，"备份/换入/回滚"留服务器（后者可单独重跑，线上出事时手边有得用）。

新增：`deploy/release.sh`、`deploy/release.ps1`、`deploy/local.env.example`、`deploy/env.prod.example`；
改动：`.gitignore`、`.gitattributes`、`deploy/README.md`、`docs/handbook/部署手顺.md`、`klearvoy-web/.env.example`。

## 关键决定

1. **破坏性迁移的判定只在服务端做一份**。本地不重实现，而是上传后调 `release.sh plan` 取结论。
   两处口径迟早漂移，而漂移的后果是"本地说没事、服务器说有事"这类最难查的不一致。
2. **判定分两种口径**：带数据的库出现真 `DROP`/`TRUNCATE` 即拒绝（须 `--allow-destructive`）；
   **空库首装只提示不拦** —— 否则 `V1__baseline.sql` 的 `DROP TABLE IF EXISTS` 幂等建表会把首装挡死。
   判定前先剥注释行（V2/V3/V5/V6 的 `DROP` 全在回滚说明里）；判不出来一律拒绝（fail-closed）。
3. **数据库不自动回滚**，只打印命令。自动灌 dump 会覆盖线上新数据，比不回滚更危险。
4. **`.env.production.local` 必须显式把 `NEXT_PUBLIC_API_URL` 置空**。Next 的优先级是
   `.env.production.local > .env.local > .env.production > .env` —— `.env.local` 会压过
   `.env.production`，只把后者置空**不够**。这道防线在构建前算生效值、构建后扫 `.next` 里有没有
   `localhost`，有就让构建失败（配错不会报错、只会线上全挂）。

## 过程中抓到的真 bug（都是自测发现的）

| # | 问题 | 后果 | 性质 |
|---|---|---|---|
| 1 | `migration_version` 返回 `V1`，而 Flyway 的 `version` 列存 `1` | 每次上线都误报"11 个待跑"，并把已应用过的破坏性迁移一并拦下 | **假警报**（会让人习惯性加 `--allow-destructive`） |
| 2 | Windows 版 python 文本模式输出带 `\r`，`$(...)` 只剥 `\n` | V8/V9/V10 的破坏性判定返回空 | **假绿**（比报错危险） |
| 3 | `set -o pipefail` + `\| head -N` 触发 SIGPIPE | 整条管道非零，被 ERR trap 打死 | 误报 |
| 4 | `release.ps1` 无 BOM | Windows PowerShell 5.1 按 GBK 读，中文注释吞掉下一行代码，报一堆假语法错 | 启动即崩 |

## 验证

- `bash -n deploy/release.sh` 通过；用真实 V1~V11 合成 fat jar，**6 个用例**全绿：
  空库首装放行（11 待跑）／带数据的库已应用 V1~V7 → 待跑 4 个且 V8~V11 全判破坏性并拒绝／
  加 `--allow-destructive` 放行／已全应用 0 待跑／现网形态（有业务表无 flyway 表）→ V1 被
  baseline 豁免而 V8~V11 仍拦／部分应用 V1~V7+V11 → 只剩 V8~V10。
- PowerShell：解析器 `PARSER_OK`；环境变量优先级 **6 个用例**验红验绿（含最隐蔽的
  "只置空 `.env.production`"陷阱，被正确拦下）；产物 `localhost` 扫描 **4 个用例**
  （cache/sourcemap 不误报）；行尾守卫双向验证（LF 放行 / CRLF 拦截）。
- 门禁命令实跑：`npx.cmd tsc --noEmit` 通过；`npm.cmd run lint` = **0 errors / 32 warnings**
  （warnings 是既有基线，不动）。
- `node scripts/check-doc-tables.mjs docs CODE_WIKI.md` → **134 张表 / 1043 个数据行**，列数一致
  （较上轮 133/1040 恰为新增 1 张表 + 3 行）。

## 待办 / 已知问题

1. **`JWT_COOKIE_SECURE` 是空操作变量**（已修文档与模板，**代码注释未改**）。
   真实属性是 `app.jwt.cookie-secure`，Spring 松散绑定只认 `APP_JWT_COOKIE_SECURE`。
   仍写着旧名的两处是**代码文件**，属另一笔改动：
   - `klearvoy-backend/src/main/resources/application-prod.yml` 第 20 行注释
   - `klearvoy-backend/src/main/java/com/klearvoy/config/JwtAuthenticationFilter.java` 第 133 行 javadoc
2. **脚本未经真实服务器端到端跑过**。本地可测的部分（迁移判定、env 解析、优先级、行尾、
   门禁命令）都已验证；`deploy`/`init`/`rollback` 的远端路径需要一次真机演练才算数。
   建议首次用 `./deploy/release.ps1 plan` 试水（只读，不改动线上）。
3. **`Push-ReleaseScript` 每次都会覆盖服务器上的 `release.sh`** —— 这是有意的（保证跑的是仓库
   这一版），但意味着"在服务器上手改脚本应急"会在下次上线时被冲掉。
