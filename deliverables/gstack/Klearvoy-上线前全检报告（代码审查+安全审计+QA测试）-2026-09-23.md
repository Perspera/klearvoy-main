# Klearvoy 上线前全检报告（代码审查 + 安全审计 + QA 测试）

**日期**：2026-09-23
**场景**：上线前检查（pre-launch check）
**参与成员**：产品评审员（代码审查） + 安全卫士（安全审计） + 质量门神（QA 测试与发布就绪）
**主理人**：沽思航（软件工坊 CEO）
**审查对象**：`D:\个人项目\klearvoy-main` @ `main`（后端 Spring Boot 3.5.16 / Java 21；前端 Next.js 16.2.4 / React 19.2.4）

---

## 📌 TL;DR（执行摘要）

- **整体结论：🟡 有条件 Go** —— 代码质量与测试基线**全绿**，无"功能不可用 / 数据损坏"级别的代码阻塞项。
- **阻塞项数量：2 个 🔴（均为运维/凭据面，非代码缺陷）** —— ① 历史泄露的 OSS AccessKey 至今未轮换且仍是当前生效密钥；② 提交版 Nginx 只有 `listen 80`，无 TLS、无任何安全响应头。
- **双方独立命中的重叠发现 2 条**（可信度最高）：文件库端点对普通用户过宽、生产私有桶未接线。
- **下一步**：先做凭据轮换 + 边缘 TLS/响应头（🔴），再按行动清单处理 2 条 🟠；上线前完成一次真实部署演练。

---

## 🎯 核心结论卡片

| 项目 | 内容 |
|------|------|
| **Go / No-Go** | 🟡 **条件 Go**（条件见「阻塞项清单」；两项 🔴 清零后转 🟢 Go） |
| **严重度分布** | 🔴 2 ／ 🟠 4 ／ 🟡 12 ／ 🟢 3（合并去重后） |
| **关键行动项** | 9 条（P0 2 条 / P1 3 条 / P2 4 条） |
| **测试基线** | 后端 426 用例 0 失败 0 错误；前端 47 文件 456 用例全过；tsc 0 error；lint 0 error（32 warnings 为既有基线） |
| **构建基线** | 前端 `next build` 成功（28/28 页，BUILD_ID `9uBrH3Wn5JTZPVlo5ctDY`）；后端 fat jar 70,553,453 B |
| **建议负责人** | 凭据/边缘安全 → 运维（用户本人）；私有桶与越权 → 后端；迁移幂等 → 后端；deploy 测试 → 工程 |

---

## 1. 各成员核心结论

### 🔍 产品评审员（代码审查）
- **核心判断**：代码成熟度很高，近期 12 笔 fix/feat 逐笔复核后基本"都修对了"且多自带回归守卫；**未发现硬阻塞**。风险集中在三处：deploy 脚本（约 1900 行、全仓最关键路径）**零提交测试**；多语言破坏性迁移 V8~V11 **不可重入**（失败即可能永久卡死）；生产"敏感文档"功能按现有模板**实际不可用**。
- **关键建议**：deploy 脚本必须在演练环境完成一次 plan → deploy → verify → rollback 全链路实跑，不能只靠 dry-run；V8~V11 的 `INSERT INTO ... SELECT` 补幂等条件；「剥离未校对译文」逻辑复制 5 份应收敛为唯一实现点。

### 🛡️ 安全卫士（OWASP Top 10 + STRIDE）
- **核心判断**：整体水位 **B-**，工程底子很好（JWT 密钥 fail-fast 无默认值、算法固定 HS256、Cookie 三属性、登录 IP+账号双维限流、文件魔数校验、CSV 公式注入防护、错误响应零堆栈、prod 下 CORS 通配与契约面双 fail-safe），**但有一个硬阻塞**：历史泄露的 OSS AccessKey 未轮换且仍是生效密钥。另有部署面缺 TLS/安全响应头、敏感文件库元数据对普通登录用户可见。
- **关键建议**：轮换 AK + 补齐边缘 TLS/响应头后方可接公网；销毁本地明文残留 `logs/filter-replacements.txt`；`.gitleaks.toml` 把 `docs/`、`README.md`、`CODE_WIKI.md` 整目录加白名单，导致公网 IP 藏身其间躲过扫描，应改为精确豁免。

### ✅ 质量门神（QA 测试与发布就绪）
- **核心判断**：五道静态/单测关卡**全绿**，两端真实构建成功，冒烟三层全过（公开页 8/8、后台页 14/14、API 关键路径逐条 PASS）。发布就绪度良好：回滚预案完整可执行，破坏性迁移判定稳健（本地库 V1~V11 已全部应用 → 本次待跑 0，判定为非破坏性）。唯一实质缺口是私有桶未接线。
- **关键建议**：🟡 条件 Go，放行需满足三条 —— 处理私有桶（接线或明确接受不可用）、在目标开发机实跑 `release.ps1` 门禁段确认 `cmd.exe` 调用链、首次部署前确认目标库状态。

> 主理人补充复核：三位成员的头条结论我均用独立命令复验，**未发现夸大或失实**（详见 §5 复核记录）。

---

## 2. 综合审查发现（去重合并后按严重度排序）

### 🔴 上线阻塞项清单（不改不能接公网）

| # | 严重度 | 类别 | 位置 | 问题描述 | 建议 | 来源成员 |
|---|--------|------|------|---------|------|---------|
| 1 | 🔴 | 凭据/A02 | `klearvoy-backend/config/application-dev.yml:16-17`；`logs/filter-replacements.txt` | **历史入库的 OSS AccessKey(ID+Secret) 未轮换，且仍是当前生效密钥**。该密钥曾在 git 历史明文入库并推送远端，2026-09-09 经 git-filter-repo 清洗（`gl-after-filter.json` 为 `[]`），但密钥本身没换 | 立即在阿里云控制台轮换 AK/Secret，确认旧 AK 停用 | 安全卫士（**主理人独立复核确认**） |
| 2 | 🔴 | 部署/A05 | `deploy/nginx/klearvoy.conf:25` | 提交版仅 `listen 80`，**无 443、无 HSTS/CSP/X-Frame-Options/X-Content-Type-Options/Referrer-Policy、无 HTTP→HTTPS 跳转、未 `server_tokens off`** | 上线前完成 certbot 443 + 补安全响应头 + 强制跳转 | 安全卫士（**主理人独立复核确认**） |

### 🟠 高危（建议上线前修）

| # | 严重度 | 类别 | 位置 | 问题描述 | 建议 | 来源成员 |
|---|--------|------|------|---------|------|---------|
| 3 | 🟠 | 越权/A01 | `FileController.java:62-63`、`:75-76`；`SecurityConfig.java:77` | `GET /api/files?businessType=` 与 `GET /api/files/{id}` 仅 `.authenticated()` → **任一已审核普通账号可传 `businessType=document` 列举全部敏感文档元数据**（含 `sensitive` 标记、`filePath`、上传者、原始文件名）。OP-96 只把 `/admin/list` 收紧为 ADMIN，这两个兄弟端点未收 | businessType 收窄为白名单（products/avatar/videos），或对 `document` 强制 ADMIN | **安全卫士 + 产品评审员双方独立命中**（主理人复核确认） |
| 4 | 🟠 | 功能缺口/部署 | `application-prod.yml:9-14`、`deploy/env.prod.example:21-25`、`AliOssUtil.java:106`、`FileService.java:125` | 生产**没有接线私有桶**：prod 只映射 4 个 `OSS_*` 键，`aliyun.oss.private-bucket-name` 回落 `application.yml:76` 占位符 `your-private-bucket-name` → `hasPrivateBucket()` 判假 → **敏感文档上传一律抛 `IllegalStateException`，功能 100% 不可用**且无文档化开关 | `env.prod.example` 增 `OSS_PRIVATE_BUCKET_NAME=`；`application-prod.yml` 增 `private-bucket-name: ${OSS_PRIVATE_BUCKET_NAME:}`；`release.sh:866` 必填自检一并加键 | **产品评审员 + 质量门神双方独立命中**（主理人复核确认） |
| 5 | 🟠 | 凭据/信息泄露 | `docs/handbook/优化点-已完成归档.md:244` + 6 个历史提交 | 生产服务器公网 IP 仍出现在已入库文档中，且仍在 git 历史（OP-28 记为"单独决策"未做） | 从文档删除；评估历史清洗；生产改密钥登录 + 专用用户 | 安全卫士 |
| 6 | 🟠 | 凭据残留 | `logs/filter-replacements.txt`（未跟踪，`logs/` 已在 .gitignore） | 明文残留历史泄露密钥、DB 口令、6 个 BCrypt 口令哈希、手机号；虽未入库但仍在本地磁盘 | 安全销毁该文件；确认磁盘/备份无副本 | 安全卫士 |

### 🟡 中危

| # | 严重度 | 类别 | 位置 | 问题描述 | 建议 | 来源成员 |
|---|--------|------|------|---------|------|---------|
| 7 | 🟡 | 迁移可重入性 | `V8:19/23`、`V9:36/42`、`V10:36/42`、`V11:33/39` | 四笔破坏性迁移的 `INSERT INTO ... SELECT` **无 `WHERE NOT EXISTS`**，而 V7 建了唯一键 `uk_*_translations_*_lang`。若迁移在 INSERT 之后、`DROP COLUMN` 之前失败（MySQL DDL 隐式提交已把 INSERT 落库），Flyway repair 后重跑会**撞唯一键永久失败，上线卡死** | INSERT 加 `WHERE NOT EXISTS(...)` 或前置 `DELETE`，使其幂等 | 产品评审员（**主理人独立复核确认**） |
| 8 | 🟡 | 测试盲区 | `deploy/release.sh`（1113 行）、`deploy/release.ps1`（774 行）；`.github/workflows/ci.yml` | 全仓**最关键的路径零提交测试**：`git ls-files \| grep -i deploy.*test` 为空，CI 无 deploy job。commit `2a71b32` 描述的"6 用例断言全绿"是 ad-hoc、未入仓，无法回归 | 把 `check_pending_migrations` / 三态判定 / LF 守卫 / localhost 扫描抽成可入仓 bash 用例并纳入 CI | 产品评审员 |
| 9 | 🟡 | 重复实现 | `ProductController.java:333`&`:355`、`SeriesController.java:105`、`NewsController.java:106`、`CaseController.java:101` | 「剥离未校对译文」逻辑**复制 5 份**（各约 12 行同构），注释互相指认。任一处口径漂移即**静默泄漏 draft 内容**——正是 StableSort 当初要消灭的形态 | 抽公共 helper（基于 `Map<String, ? extends Reviewable>`），收敛为唯一实现点 | 产品评审员 |
| 10 | 🟡 | 文档≠代码 | `docs/handbook/图片存储迁移方案.md:206`、`:280` | 文档自称"已核实字段"却写 `file_records.file_url`——**实际表名是 `files`**（`FileRecord.java:14`）。照它写改写脚本会打到不存在的表 | 改为 `files.file_url`；§10「已核实」清单同步 | 产品评审员（**主理人独立复核确认**） |
| 11 | 🟡 | 旧报告失效 | `docs/Klearvoy-项目深度审查报告-2026-09-14.md:58`、`:82` | P1-1（`GET /api/files/presigned-url`、`POST /api/files/confirm` 授权过宽）——该链路已在 `be85edf` **整体删除，端点不存在**；P1-11（Spring Boot 3.2.0 EOL）——`pom.xml:13` 已是 3.5.16。**别把这两条当未决项** | 报告头标注"历史快照，结论以代码为准"或补已关闭说明 | 产品评审员 |
| 12 | 🟡 | 认证/A07 | `AuthController.java:45-49` | 登出仅清 Cookie；无状态 JWT 在 24h 内仍有效（`token_version` 仅在改密时 +1） | 可接受权衡；如需即时失效，登出时递增 `token_version` 或缩短有效期 | 安全卫士 |
| 13 | 🟡 | 认证/A07 | `RegisterRequest.java:21`、`AdminResetPasswordRequest.java:16` | 口令最短仅 6 位、无复杂度要求 | 提到 ≥8 且校验弱口令；注册默认 `enabled=false` 已缓解 | 安全卫士 |
| 14 | 🟡 | 限流/A04 | `IpRateLimiter.java:10-15`、`AuthService.java:135-149` | 限流为进程内存态、单实例；IP 来源信任代理头 | 保持单实例；**必须防火墙封禁 8080 直连**；扩容前搬 Redis | 安全卫士 |
| 15 | 🟡 | 部署加固 | `deploy/systemd/klearvoy-backend.service:13` | 模板用专用用户 `klearvoy`，但注释明示现网仍为 root；缺 `ProtectSystem`/`ProtectHome`/`ReadWritePaths` | 落地专用用户 + 补加固指令 | 安全卫士 |
| 16 | 🟡 | 供应链/A08 | `deploy/release.sh:808` | init 阶段 `curl -fsSL .../setup_24.x \| bash -`（网络管道执行） | 固定版本/校验哈希，或改用官方 apt 源 | 安全卫士 |
| 17 | 🟡 | 死配置 | `SystemSettingService.java:40` vs `FileService.java:38-40` | `upload_allowed_types` 设置项（含 svg）后台可编辑却**完全未被 `FileService` 读取**（硬编码白名单，不含 svg） | 统一来源；确认 svg 应否放行（svg 可携带脚本，建议继续禁） | 安全卫士 |
| 18 | 🟡 | 配置隐性依赖 | `application.yml:6` | 默认 `spring.profiles.active=dev`，线上靠 systemd `Environment=SPRING_PROFILES_ACTIVE=prod` 兜底；**若有人手工 `java -jar` 漏带该变量，会跑 dev profile（CORS 回落 `*`、prod fail-fast 失效）** | 在部署手顺里显式列为红线 | 质量门神（**主理人独立复核确认**） |
| 19 | 🟡 | 发布门禁 | `deploy/release.ps1` | 测试门禁经 `cmd.exe /c mvnw.cmd` 与 `npx.cmd`/`npm.cmd` 调用；本沙箱禁 `cmd.exe`（`.cmd` 静默不执行）。**若目标开发机也禁 cmd.exe，`release.ps1 deploy` 会在门禁阶段失败** | 在目标开发机实跑一次确认调用链 | 质量门神 |
| 20 | 🟡 | 口径风险 | 健康检查路径 | 任务书给的 `/api/health` 实际返回 **401**（该路径需登录）；真正的公开探活是 `/api/public/health`（nginx 用的也是它） | 文档/口头交接时注意别用错 | 质量门神（主理人复核：`SecurityConfig.java:86` 确为 `/api/public/health` permitAll） |

### 🟢 低 / 建议

| # | 严重度 | 类别 | 位置 | 问题描述 | 建议 | 来源成员 |
|---|--------|------|------|---------|------|---------|
| 21 | 🟢 | dead code | `FileService.java:327`；`lib/api.ts:590` | `getContentType(String)` 零调用；前端 `getFilesByBusinessType` 全仓零调用（后端端点仍在） | 删除；后者可顺手为 #3 的收窄提供依据 | 产品评审员 |
| 22 | 🟢 | 代码整洁 | `lib/api.ts:355` | 两条语句挤在一行，疑似坏合并，后续编辑易误读 | 拆行 | 产品评审员 |
| 23 | 🟢 | 运维 | 日志监控 | 安全事件已留痕但无告警接入 | 后续接告警（非上线阻塞） | 安全卫士 |

### 其他已核实但非缺陷的观察

- **新注册用户默认 `enabled=false`（待管理员审核）**：注册后立即登录返回 403 `ACCOUNT_DISABLED`。属既定业务流程，但 UAT/冒烟脚本与运营口径需知悉，否则会被误报为"登录坏了"。（质量门神）
- **案例/新闻详情页冒烟未覆盖**：库中 `case_projects=0`、`news_articles=0`（主理人复核确认），列表为空导致详情回退 id=1 得 404，不计失败。
- **`.next` 体积 1.3G**：本次未按 `release.ps1` 流程先清 `.next`，混入冒烟留下的 `.next/dev` 缓存；真实流程会先 `Remove-Item .next -Recurse -Force`，产物干净（生产产物 `localhost:\d+` 扫描 0 命中）。

---

## 3. 发布就绪专项

### 3.1 回滚预案（完整、可执行）

| 层 | 机制 | 说明 |
|----|------|------|
| 后端 | 自动回滚 jar | `release.sh deploy` 健康门禁失败 → 回滚 `.prev` |
| 前端 | 自动回滚 `.next` | 前端健康检查失败 → 回滚 `.next.bak` |
| 手工 | `release.sh rollback` | 可重复执行 |
| 数据库 | **不自动回滚（有意设计）** | 自动灌 dump 会覆盖线上新数据；脚本打印人工恢复命令 |

⚠️ **关键红线**：若新 jar 跑过新迁移，库结构比旧 jar 新 —— `ddl-auto=update` 下旧 jar 一般仍能起；**但含删列的破坏性迁移必须连库备份一起回滚**。

### 3.2 破坏性迁移风险

- V8/V9/V10/V11 均含 `DROP COLUMN`（MySQL DDL 隐式提交、不可逆）；V1 是 baseline（`baseline-on-migrate=true` / `baseline-version=1`）。
- **本地库 `flyway_schema_history`：V1~V11 全部 success，待跑 0** → 本次上线判定为**非破坏性**（主理人复核确认：11 条已应用、0 条 success=0）。
- `release.sh` 判定逻辑经核实稳健：先**剥掉注释行**再扫（避免 V2/V3/V5/V6 回滚说明里的假 DROP）；区分空库首装 vs 带数据库；无法解析 jar 即 **fail-closed**；破坏性迁移默认拒绝，须 `--allow-destructive` + 强制备份。

### 3.3 环境变量清单比对

- ✅ **8 项必填全部对上且已在 `application-prod.yml` 强读**：`DB_USERNAME` / `DB_PASSWORD` / `OSS_ENDPOINT` / `OSS_BUCKET_NAME` / `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` / `JWT_SECRET` / `CORS_ALLOWED_ORIGINS`。
- ✅ 选填均有默认值且文档已列：`JPA_DDL_AUTO` / `APP_JWT_COOKIE_SECURE`（注意是 `APP_` 前缀，写 `JWT_COOKIE_SECURE` 是空操作，文档已警示）/ `TRANSLATION_*` / `SPRINGDOC_API_DOCS_ENABLED` / `ADMIN_EMAIL` / `ADMIN_PASSWORD`。
- ✅ 前端：`.env.production.local` 已显式置空 `NEXT_PUBLIC_API_URL`；`NEXT_PUBLIC_SITE_URL` 各页有硬编码默认；`INTERNAL_API_BASE` 默认 `http://127.0.0.1:8080`（前后端同机可省）。
- 🔴 **漏配项（唯一实质缺口）**：`aliyun.oss.private-bucket-name` —— 见发现 #4。

### 3.4 冒烟覆盖

| 路径 | 结果 | 证据 |
|------|------|------|
| 首页 / 产品列表 / 案例 / 新闻 | ✅ | smoke `/` `/products` `/cases` `/news` 均 200，title 正确 |
| 产品详情 | ✅ | `/products/19` 200；`GET /api/products/19` 200 |
| 登录 USER | ✅ | register 201 → 未审核登录 **403 ACCOUNT_DISABLED** → `enabled=1` 后 login 200 + HttpOnly cookie → `/me` 200 |
| 登录 ADMIN | ✅ | login 200 → `/api/products/admin/list` 200（totalElements=15） |
| 鉴权边界 | ✅ | 未登录 admin/list **401**；USER→admin **403**；ADMIN→admin **200** |
| 错误口令 | ✅ | 错密码 login **401** |
| 后台产品 CRUD | ✅ | create **201** / update **200** / delete **200**（临时数据已删净） |
| 联系表单 | ✅ | `POST /api/contacts` **201** |
| 后台 14 页渲染 | ✅ | smoke:admin 打桩模式 14/14 |
| 健康检查 | ✅ | `/api/public/health` 200 `status=UP`；`/api/public/health/readiness` 200 `db=UP oss=UP` |
| i18n / RTL | ✅ | `lib/rtl.test.ts`(4) / `i18n/request-i18n.test.ts`(5) / `lib/i18nSsrIsolation.test.ts`(3) 全绿；中/英页面均 200 |
| 构建产物无 localhost 泄漏 | ✅ | 对生产产物跑 `release.ps1` 同款正则 `localhost:\d+` → **0 命中** |

---

## ✅ 行动清单

| # | 行动 | 负责方 | 紧急度 | 期望完成 |
|---|------|--------|--------|---------|
| 1 | 阿里云控制台**轮换 OSS AccessKey/Secret**，确认旧 AK 停用（发现 #1） | 运维 | **P0** | 上线前 |
| 2 | Nginx 补 443 + HSTS/CSP/X-Frame-Options/X-Content-Type-Options/Referrer-Policy + HTTP→HTTPS 跳转 + `server_tokens off`（发现 #2） | 运维 | **P0** | 上线前 |
| 3 | `GET /api/files` 与 `/api/files/{id}` 补 ADMIN 或按 businessType 白名单收窄（发现 #3） | 后端 | **P1** | 上线前 |
| 4 | 接线 `OSS_PRIVATE_BUCKET_NAME`（env + prod yml + release.sh 自检），或明确接受该功能不可用并知会运营（发现 #4） | 后端 | **P1** | 上线前 |
| 5 | 销毁本地 `logs/filter-replacements.txt`，从文档删除公网 IP（发现 #5/#6） | 运维 | **P1** | 上线前 |
| 6 | V8~V11 的 `INSERT INTO ... SELECT` 补 `WHERE NOT EXISTS` 使其幂等（发现 #7） | 后端 | P2 | 上线后首周 |
| 7 | 在目标开发机实跑 `release.ps1 deploy -DryRun`（或至少门禁段），确认 `cmd.exe` 调用链；并完成一次演练环境全链路实跑（发现 #8/#19） | 工程 | P2 | 上线前 |
| 8 | 把 deploy 脚本关键判定抽成入仓用例并纳入 CI（发现 #8） | 工程 | P2 | 上线后 |
| 9 | 修正 `图片存储迁移方案.md` 表名 `file_records` → `files`；给 2026-09-14 旧审查报告加"历史快照"标注（发现 #10/#11） | 文档 | P2 | 上线后 |

---

## ⚠️ 待完善 / 已知局限

- **`GET /api/products/status/{status}`（`ProductController.java:138-148`）** 公开且 `status` 由用户传入、`findByStatus` 无"已发布"约束。若站点无草稿/下架产品概念则风险低；**待确认**（安全卫士标为待确认，未升级为发现）。
- **`config/application-dev.yml` 的 OSS AK 是否与历史泄露值完全相同**：安全卫士称已核对；主理人独立复核时**用 sha256 比对确认当前 AK/Secret 明文确实出现在 `logs/filter-replacements.txt` 中**，即"未轮换"成立。
- **未执行项**：真实公网渗透测试、多实例/负载均衡下的限流行为、OSS 桶策略实际配置（均在本地静态审计范围外）。
- **`deliverables/` 目录未被 `.gitignore` 覆盖**，会出现在 `git status` 未跟踪列表中；是否入库请自行决定。
- 本报告不含任何明文密钥/口令，敏感值一律打码。

---

## 📚 成员产出索引

- **产品评审员（code-reviewer）** 原始产出：对话内已完整回传 —— 9 项分级发现 + 测试盲区 + 亮点（逐笔复核 12 笔 fix/feat、`gen-api-types.mjs --check` 通过、vitest 实测）。
- **安全卫士（security-officer）** 原始产出：对话内已完整回传 —— OWASP Top 10 检查表 + STRIDE 威胁清单 + 7 项中危 + 密钥泄露核查 + 部署面结论。
- **质量门神（qa-lead）** 原始产出：对话内已完整回传 —— 9 行测试执行表 + 12 条冒烟路径 + 发布就绪检查 + 条件 Go 三条件。
- **主理人独立复核记录**（本报告 §5）：对 6 条关键结论用真命令复验。

### §5 主理人独立复核记录

| 复核对象 | 复核方式 | 结果 |
|---------|---------|------|
| 🔴 凭据未轮换 | 计算当前 AK/Secret 的 sha256，在本地残留文件中检索同一明文 | ✅ 命中 `logs/filter-replacements.txt` → 未轮换成立 |
| 🔴 Nginx 无 TLS | `grep listen\|ssl_\|HSTS\|X-Frame...` 扫 `deploy/nginx/klearvoy.conf` | ✅ 全文仅 `listen 80;` → 成立 |
| 🟠 文件库越权 | 读 `FileController.java` 注解 + `SecurityConfig.java` 路径规则 | ✅ 62/75 行无 `@PreAuthorize`；另查 `/admin/list` 被 76 行兜住（非漏洞） |
| 🟠 私有桶未接线 | `grep private-bucket` 扫 application.yml / application-prod.yml / env.prod.example | ✅ 仅占位符 `your-private-bucket-name` → 成立 |
| 🟡 迁移非幂等 | 扫 V8~V11 的 INSERT/DELETE/DROP；核对 V7 唯一键定义 | ✅ 无 `WHERE NOT EXISTS` + 唯一键存在 → 成立 |
| 🟡 文档表名错 | 对比 `FileRecord.java:14 @Table` 与文档 206/280 行 | ✅ 实际为 `files` → 成立 |
| QA 测试数字 | **独立复跑** `npm run test` | ✅ `47 passed / 456 passed`，与报告逐字一致 |
| QA 构建产物 | 核对 jar 体积与 `BUILD_ID` | ✅ 70,553,453 B / `9uBrH3Wn5JTZPVlo5ctDY`，完全一致 |
| QA 数据清理 | 直连 MySQL 查今日新建记录与 `qa%` 痕迹 | ✅ 今日新建 0 条；4 条命中均为 6-20/9-22 历史数据 |
| QA 迁移状态 | 查 `flyway_schema_history` | ✅ 11 条已应用、0 条失败 → 与"待跑 0"一致 |

---

> 本报告由软件工坊 AI 协作生成（产品评审员 + 安全卫士 + 质量门神，主理人汇编并独立复核关键结论），关键决策请由工程负责人复核。
