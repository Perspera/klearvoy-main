# Klearvoy 项目优化审核报告

> 生成日期：2026-09-08 · 基线：`main` @ 35e57eb（审核时实际读取的当前 revision）
> 交付形态：本报告即方案正文，不依赖任何外部文件
> **修订记录 v1.1**：依基线 35e57eb 对全部 26 项做代码级复核后修订——更正 B2 反例/修复方向与 B11 行为机制、勘误 4 处行号引用、新增「补充观察」4 条，详见文末「八、v1.1 修订附录」。编号与 P0/P1/P2 裁决框架不变。

---

## 0. 裁决与范围

| 项 | 值 |
|---|---|
| 基线 | `main` @ 35e57eb（本轮实际读取） |
| 范围 | 后端全部源码 + resources + 前端 app/components/lib/i18n + 构建配置；`memory/`、`logs/`、`.env.*` 值未读 |
| 总体裁决 | 架构与文档质量良好，但存在 **2 个权限/数据完整性缺陷（P0）**、**2 个缓存与初始化正确性缺陷（P0）**、**2 个生产安全配置缺口（P0）**；一致性/事务/性能问题 11 项；演进与体验 9 项 |

共识别 **26 个优化点**：P0 × 6 / P1 × 11 / P2 × 9。每个均带证据定位（`path:symbol:line`）、失效机制、最小反例、可证伪验证与回滚方式。

---

## 一、P0 —— 上线前必修（安全/正确性）

### A1. 被禁用用户的旧 JWT 仍有效（权限失效）

- **证据**：`JwtAuthenticationFilter.java:50` 仅 `jwtUtils.validateToken(jwt, userDetails)`（= 用户名匹配 + 未过期，`JwtUtils.java:81-84`）；`User.java:100` 的 `isEnabled()` 在 filter 路径从未被检查。每次请求虽经 `CustomUserDetailsService` 重载用户（`JwtAuthenticationFilter.java:48`），但重载结果未用于启用态校验。
- **失效机制**：filter 构造 `UsernamePasswordAuthenticationToken(userDetails, null, authorities)`（`JwtAuthenticationFilter.java:51-57`），非空 authorities → Spring 直接判定已认证。`DaoAuthenticationProvider` 只在**登录**时检查 isEnabled，不覆盖 filter 路径。
- **最小反例**：管理员禁用用户 U（`AuthService.updateUserStatus` → `User.enabled=false`）。U 的 JWT 尚有 23h 有效期 → U 请求 `GET /api/files/**` → filter 放行 → **被禁用户仍可访问需认证接口，直到 token 过期**。
- **候选取舍**：
  - ① filter 中追加 `userDetails.isEnabled()` 检查（1 行，未知项为零）
  - ② JWT 内嵌版本号/jti + 黑名单（引入状态存储）
  - ③ 每次请求查库验证
  - **推荐 ①**：`loadUserByUsername` 已每请求查库，禁用即时可见，②③ 的状态/DB 成本被 ① 决定性拒绝。
- **验证**：单测——enabled=false 用户持有效 token 请求 `/api/auth/me` 断言 401。
- **回滚**：删除该检查即可，无数据迁移。

### A2. `confirm` 接口可伪造文件记录（数据完整性）

- **证据**：`FileController.java:56-68` `POST /api/files/confirm` 仅需 `authenticated`——confirm 无 `@PreAuthorize`，命中 `SecurityConfig.java:53` 的 `anyRequest().authenticated()`；`FileService.confirmFileUpload:100-119` 对 fileUrl/filePath/fileSize **不做任何校验**——不调用 `validateFile`（`FileService.java:177-222`），不查 `AliOssUtil.exists/getFileSize`（`AliOssUtil.java:183-203` 已有能力但未用），filePath 与预签名会话无绑定。
- **最小反例**：任何 USER 角色登录用户 POST `/api/files/confirm` 提交 `fileUrl=https://evil.example/x`、`filePath=files/document/fake.pdf`、`fileSize=0` → files 表落一条指向任意 URL 的伪造记录，管理端文件库可见、可被前端引用。
- **建议**：confirm 时
  1. 校验 `aliOssUtil.exists(filePath)` 且 `getFileSize` 与传入一致；
  2. 按 businessType 复用类型/大小白名单；
  3. 预签名发放时生成一次性凭证（DB 或签名 token 绑定 filePath），confirm 必须携带。
  ① 是 P0 最低防线，③ 是完整性闭合。
- **验证**：USER 伪造 filePath 的请求断言 400/403。
- **回滚**：仅改后端校验，无迁移。

### A3. 字典缓存写后不失效（正确性，用户可见）

- **证据**：`@EnableCaching` 存在（`KlearvoyBackendApplication.java:8`）；`SeriesController.java:28`、`MaterialController.java:28`、`InstallationMethodController.java:28` 的列表端点带 `@Cacheable`，但全仓 **无任何 `@CacheEvict`**（grep 确认）；pom 无 caffeine → Spring 默认 `ConcurrentMapCacheManager`，**无 TTL**。
- **最小反例**：后台新增材质"GR 石墨"（写接口正常落库）→ `GET /api/materials`（前端产品表单依赖）**永远返回旧列表，直到重启**。前台新建产品引用的材质代码无法在表单下拉中出现。
- **候选取舍**：
  - ① 三个控制器的写方法加 `@CacheEvict(value=..., allEntries=true)`（最小改动）
  - ② 引入 Caffeine 配 `expireAfterWrite`（防御未标注遗漏）
  - **推荐 ① + ②**：① 闭合正确性，② 设兜底 TTL（如 5min）。
- **验证**：改字典 → GET 列表断言新值立即可见。
- **回滚**：移除注解/配置即可，缓存自动重建。

### A4. 默认管理员缺失（全新环境部署阻塞）

- **证据**：`data.sql` 全文仅含系列/材质/安装方式字典与 10 条演示产品；全仓无 `CommandLineRunner`/`DataInitializer`（grep 无命中）；README/CODE_WIKI 声称的 `admin@klearvoy.com` 初始化**与代码不符**。
- **最小反例**：全新 MySQL 库按 README 启动 → 后台无任何账号可登录 → `/admin` 全部功能不可用。
- **候选取舍**：
  - ① `CommandLineRunner` + `@Profile` + 环境变量密码（幂等 `existsByEmail` 判断）
  - ② `data.sql` 写入预哈希 BCrypt 密码（密码固化在脚本，安全性差）
  - ③ 人工 SQL（文档化）
  - **推荐 ①**：密码走环境变量，不落代码；②③ 被"密码不硬编码"约束拒绝。
- **验证**：全新库启动后能用注入账号登录后台。
- **回滚**：删除初始化器；已建账号保留（幂等）。

### A5. JWT Cookie `Secure=false`（生产明文传输风险）

- **证据**：`JwtAuthenticationFilter.java:106-110`（`setSecure(false)` + 注释"Set true in production with HTTPS"）。当前 `setJwtCookie` 由 `AuthController.java:39` 在登录时调用，无 profile 分支。
- **风险**：生产若 8080 被直接访问（绕过 Nginx TLS 终止），HttpOnly Cookie 走明文 HTTP 传输，可被中间人截获。
- **建议**：`cookie.setSecure(env.acceptsProfiles("prod"))` 或配置项 `app.jwt.cookie-secure`。
- **验证**：prod profile 下响应 `Set-Cookie` 含 `Secure` 属性。
- **回滚**：单行回退。

### A6. CORS `*` + `allowCredentials`（生产未收敛）

- **证据**：`WebConfig.java:18-19`（`setAllowCredentials(true)` 在 :18、`setAllowedOriginPatterns("*")` 在 :19）；`application-prod.yml` 无 CORS 覆盖；部署手顺要求收敛 Origin 但代码未实现。
- **风险**：任意站点在用户已登录（cookie 有效）时可跨域调用 `GET /api/files/**` 等需认证接口（凭据模式），扩大 XSS/CSRF 面。
- **建议**：按 profile 注入白名单（prod = 官网域名 + admin 域名），dev 保持 `*`。
- **验证**：prod 下非白名单 Origin 请求被拒。
- **回滚**：配置回退。

---

## 二、P1 —— 一致性 / 事务 / 性能（建议次批修复）

| 编号 | 证据定位 | 问题机制与最小反例 | 建议 |
|---|---|---|---|
| **B1** 文件 OSS↔DB 跨边界不一致 | `FileService.java:46`（先传 OSS 后存 DB）、`140-150`（先删 OSS 后删 DB） | **反例**：`deleteFile` 中 OSS 删除成功 → DB `deleteById` 抛异常 → 事务回滚但 **OSS 对象已删** → files 表留悬空记录。上传方向同理产生孤儿对象。`writer=OSS, reader=DB+前端, commit=DB 事务`，OSS 不在事务内 | 改为 DB 先行（事务提交后）再删 OSS；上传时对象名含 UUID（`AliOssUtil.java:97` 已如此）→ 可写对账脚本按 files 表 filePath 与 OSS list 差异清理孤儿。**恢复动作**：对账脚本，幂等 |
| **B2** 删除产品不清理关联文件 | `ProductService.java:199-206`（只 `deleteById` + 记日志；files 表 `business_id` 无外键、OSS 对象不动） | **反例（v1.1 更正）**：前端产品图经 `ProductForm.tsx:107` 上传，`businessId` 为 `temp_<ts>`、最终引用存于 `Product.image_path/image_paths` JSON——删除产品 P 后其指向的 OSS 对象、以及 files 表中 `businessType=products`（businessId 为 `temp_*`）的残留记录均不被清理，成孤儿 | **修复方向（v1.1 更正）**：删除前从 `product.imagePath/imagePaths` 收集 OSS 路径清理（复用 B1 删除原语）；产品图入 files 表应绑定真实产品 ID 后再级联删除；B1 的对账脚本统一兜底 |
| **B3** 注册主业务与日志分离事务 | `AuthService.java:49-70` 无 `@Transactional`；`save` 与 `logService.log` 各开事务 | **反例**：日志写失败 → 接口报错但用户已入库 → 前端重试 → `EMAIL_ALREADY_EXISTS`（`AuthService.java:51`） | register 加 `@Transactional`（与 `ProductService.java:50` 对齐），或日志 `REQUIRES_NEW`+try-catch 不阻断主流程（见 B4） |
| **B4** 审计日志失败阻断主业务 | `OperationLogService.java:27-58`（`@Transactional` 默认 REQUIRED 加入主事务）；`ProductService.java:80-81,113-115` 同事务调用 | **反例**：创建产品时 DB 写入日志异常 → **整个产品创建回滚**，横切能力反向拖垮主业务 | 日志改 `REQUIRES_NEW` + `try-catch`（尽力而为），或异步队列；对 B3 一并决策 |
| **B5** 文件库内存分页搜索漏数据 | `FileService.java:152-175`：先 DB 分页取当前页 → 内存过滤 → `PageImpl` 返回 | **反例**：100 条文件，命中项在第 20 条；`page=0&size=10&search=x` → 第 0 页无命中 → **返回空**，实际存在结果 | Repository 层加 `@Query LIKE`（`originalName/fileName`），删除内存过滤分支 |
| **B6** 批量上传大事务 + 孤儿对象 | `FileService.java:69-84`：`@Transactional` 包裹整个循环，单文件失败仅 catch | 500MB×N 视频上传期间长期持有 DB 事务/连接；中途失败文件已写 OSS 成孤儿 | 逐文件独立事务（去掉外层事务、`uploadFile` 自带）；失败清单已是现状，补充 OSS 回滚或对账 |
| **B7** 产品接口字典全表查询 | `ProductService.java:40-48`：每个产品列表/详情请求 `findAll()` 两张全表（无缓存，绕过 `@Cacheable` 在 controller 的字典端点） | 公开高频 `GET /api/products`（`SecurityConfig.java:42` permitAll）每次请求打 2 次全表查询 | 复用缓存（把 nameMap 查询下沉为 `@Cacheable` 服务方法）或 `Product` 关联实体 `join fetch` 带名称 |
| **B8** 公开表单无限流 | `SecurityConfig.java:43` `POST /api/contacts` permitAll；`ContactService.java:27-39` 无节流；注册同理（`SecurityConfig.java:41`） | **反例**：脚本每秒 POST 100 条联系表单 → contacts 表灌爆、邮箱被轰炸 | 引入通用请求限流（按 IP，可复用 `LoginRateLimiter` 思路或网关层），注册与表单分别配置阈值 |
| **B9** 图片代理任意域名 | `next.config.ts:15-20` `remotePatterns: https **` | 任意站点图片经 Next.js 代理（SSRF/滥用带宽/隐私面） | 白名单：OSS 域名 + `www.klearvoy.com` 等实际资源域 |
| **B10** 登录限流仅单实例且信任 XFF | `LoginRateLimiter.java:14-20`（内存 Map）；`AuthService.java:108`（直接取 `X-Forwarded-For` 首值） | **反例**：多实例部署时每实例独立计数，攻击者轮换实例/IP 无限尝试；若 8080 被直连，客户端可伪造 XFF 绕过 | 先声明"单实例前提"并在 Nginx 强制覆盖 XFF（`proxy_set_header X-Real-IP`）；多实例时改 Redis 集中计数 |
| **B11** 未认证访问受保护接口的语义错误 | **v1.1 更正**：`/me` 命中 `SecurityConfig.java:53` 的 `anyRequest().authenticated()`，未认证请求在到达控制器前即被容器层拦截；项目无自定义 `AuthenticationEntryPoint` → 实际返回**空 body 403**（非 404）；`AuthService.java:119-122` 抛 `ResourceNotFoundException` → `GlobalExceptionHandler.java:34-39` 映射 404 的路径对 `/me` **不可达**（死代码） | 语义错误：认证缺失应为 401；且当前空 body 403 无结构化错误体，客户端只能靠 catch 兜底 logout（行为碰巧正确） | **v1.1 方向**：新增自定义 `AuthenticationEntryPoint`，未认证统一返回 401 + `ApiResponse` JSON（依 filter 的 `X-Auth-Error` 区分 TOKEN_EXPIRED / INVALID_TOKEN / ACCOUNT_DISABLED），并补 `AccessDeniedHandler` 输出 403 JSON；与 A1 **同批落地**（同一 filter/security 代码），已在实施顺序中前移 |

---

## 三、P2 —— 体验与工程演进

| 编号 | 证据定位 | 问题 | 建议 |
|---|---|---|---|
| **C1** 前台产品 SSR 全量拉取 | `products/page.tsx:8-9`（`size=500` + `cache:'no-store'`） | 每次访问向后端全量拉 500 条，无 ISR/缓存；列表筛选全部在客户端二次处理 | `revalidate` 或按需分页；大数据量时服务端分页下传 |
| **C2** 10 语言仅客户端生效 | `layout.tsx:135-136`（SSR 只认 zh/en）；`i18n/index.ts:31-36`（客户端才读 cookie 全语言） | ru/es/ar 等 8 种语言无 SSR/SEO 支持，首屏语言闪烁 | 服务端按 cookie 全量映射 html lang；或明确接受"SEO 只做 zh/en"并文档化 |
| **C3** localStorage 存 JWT | `auth.tsx:71`、`api.ts:185-187` | XSS 可窃取 Bearer token（HttpOnly cookie 兜底仅同域生效） | 生产同域下以 cookie 为主通道，localStorage 仅保留为跨端口开发回退 |
| **C4** 无密码重置流程 | `AuthController.java`（仅 register/login/logout/me） | 采购商忘密码/账号被锁无自助通道，只能等管理员 | 邮件验证码重置（需引入邮件服务）或最低限度管理员代重置 |
| **C5** schema.sql 与 Hibernate 双轨建表 | `application.yml:9`（`ddl-auto: update`）+ `schema.sql` 全量 DDL | schema.sql 是手工快照，Hibernate update 不会改已存在表 → **两套表结构真相**，字段演进易分叉 | 候选：① 删除 schema.sql、只留 Hibernate（最小）；② 引入 Flyway/Liquibase 迁移（推荐，生产可审计）。**开放决定**见第六节 |
| **C6** 公开产品接口暴露内部字段 | `SecurityConfig.java:42`（GET `/api/products/**` permitAll）+ `ProductResponse.java:32-35`（status/creator/remark） | C 端可见"测试中/停产"状态与内部备注、创建人 | 按业务确认；如需隐藏，公开响应 DTO 与管理端 DTO 分离 |
| **C7** 后台纯 CSR 白屏 | admin 页面全部客户端 fetch（`AdminRoute.tsx` 加载态） | 首屏 loading 时间长，无骨架/SSR | 可接受（后台不要求 SEO），建议加骨架屏与错误重试 |
| **C8** 测试覆盖薄 | `test/java` 仅 5 个类（4 controller + 1 service） | A1/A2/A3/B1/B5 等关键路径零覆盖 | 优先补：JWT 禁用校验、confirm 伪造、缓存失效、分页搜索、OSS 一致性（MockMvc + Mockito 即可） |
| **C9** 无监控与 API 版本 | pom 无 `spring-boot-starter-actuator`；路由无 `/api/v1` 前缀 | 无健康检查/指标面；接口演进无版本契约 | 加 actuator（health/metrics）暴露给 Nginx/监控；后续破坏性变更引入版本 |

---

## 四、跨边界性质的责任闭合（仅强效果项）

| 对象/范围 | writer | reader/observer | commit/ACK | 强性质 | 最小反例 | 恢复动作 |
|---|---|---|---|---|---|---|
| A1 禁用即时生效 | `AuthService.updateUserStatus` | `JwtAuthenticationFilter` 每请求 | filter 认证通过 | "禁用后无法访问" | 旧 JWT 未过期仍放行 | filter 检查 `isEnabled()`；无需恢复（无状态） |
| A3 字典更新可见 | 写接口（series/material/install-method） | `GET /api/{dict}` 列表 | DB 提交 | "更新后列表一致" | 无 `@CacheEvict`+无 TTL → 重启前永旧 | 写后清缓存；TTL 兜底 |
| B1 文件删除原子 | `FileService.deleteFile` | files 表 + OSS 对象 | DB 事务（OSS 不在内） | "删除后两者一致" | OSS 删成、DB 失败 → 悬空记录 | DB 先行 + 对账脚本（UUID 对象名可枚举） |
| A2 文件记录可信 | 登录用户（含 USER） | 管理端文件库/前端引用 | confirm 落库 | "记录对应真实对象" | 伪造 fileUrl/fileSize 落库 | confirm 时 exists+size 校验 + 会话绑定 |

---

## 五、实施顺序与回滚（建议灰度）

1. **阶段 1（P0 安全，独立小步，可单点回滚）**：A1 → A5 → A6 → A2。每项一次提交、一次发布；回退即 revert 提交，无数据迁移。
2. **阶段 2（P0 正确性/部署）**：A3（缓存注解 + TTL）→ A4（管理员初始化器，幂等，已建库不受影响）。
3. **阶段 3（P1）**：~~B11~~（v1.1：并入阶段 1 随 A1 落地）→ B5（分页搜索，DB 查询）→ B8（限流）→ B7（缓存复用）→ B1/B2（文件一致性，先加对账脚本观察一轮再改顺序）→ B3/B4（事务决策）→ B6 → B9 → B10。
4. **阶段 4（P2）**：C1/C2/C3/C5/C6 按业务优先级；C8 测试随各阶段补齐回归。
- **回滚通则**：除 B1/B2（涉及对象清理顺序，需先跑对账脚本验证）与 A4（幂等初始化器）外，其余均为纯代码/配置变更，revert 即回滚；所有数据性变更先在小库演练。

---

## 六、开放决定（unknown → PARTIAL）

以下事项当前证据不足，会改变部分修复的具体形态，需人工确认后才能将对应项从"方案"升级为"可执行合同"：

1. **生产部署拓扑**（单实例/多实例）→ 决定 B10 是否必须 Redis；`unknown`
2. **生产 CORS 白名单域名** → 决定 A6 的配置值；`unknown`
3. **管理员账号初始化方式与密码策略** → 决定 A4 的候选；`unknown`
4. **产品 status/remark 是否对 C 端隐藏**（业务决策）→ 决定 C6；`unknown`
5. **是否已有外部监控/日志平台** → 决定 C9 优先级；`unknown`
6. **生产 OSS/DB 配置就绪度**（`application-prod.yml` 未读）→ 影响 A2/B1 真实影响面；`unknown`

**最小判别动作**：向项目方索取 ① 生产部署拓扑与域名清单；② 管理员账号现状（是否已有存量库，还是全新部署）；③ 对产品公开字段的合规口径。三者确认前，P0 的 A1/A2/A3 与 P1 的 B5/B7/B11 已可直接实施，不受影响。

---

## 七、优化点全景（编号速查）

| 类别 | P0（红） | P1（黄） | P2（蓝） |
|---|---|---|---|
| 安全（6） | A1 禁用JWT仍有效 · A2 confirm可伪造 · A5 Cookie非Secure · A6 CORS未收敛 | B8 公开端无限流 · B9 图片代理\*\* | — |
| 数据正确性（4） | A3 缓存写后不失效 · A4 无默认管理员 | B5 分页搜索漏数据 · B11 /me返回404 | — |
| 事务一致性（5） | — | B1 OSS↔DB不一致 · B2 删产品留孤儿 · B3 注册双事务 · B4 日志阻断主业务 · B6 批量上传大事务 | — |
| 性能（3） | — | B7 字典全表查询 · B10 限流单实例 | C1 SSR拉500条 |
| 运维部署（2） | — | — | C5 DDL双轨 · C9 无监控/API版本 |
| 前端体验（3） | — | — | C2 10语仅客户端 · C3 localStorage存JWT · C7 admin白屏 |
| 产品/工程（3） | — | — | C4 无密码重置 · C6 公开字段泄露 · C8 测试覆盖薄 |

**合计：P0 × 6 · P1 × 11 · P2 × 9 = 26 项**

---

## 八、v1.1 修订附录（代码复核）

> 复核方式：对照基线 35e57eb 逐一读取后端源码、resources 与前端源码；本附录记录相对 v1.0 的全部修订。编号与计数不变。

### 8.1 勘误（行号引用）

| 位置 | 原引用 | 修正为 | 说明 |
|---|---|---|---|
| A2 证据段 | `SecurityConfig.java:44` | `SecurityConfig.java:53`（`anyRequest().authenticated()`） | confirm 无 `@PreAuthorize`，实际由兜底规则放行；:44 是 `GET /api/files/**` 的 matcher |
| A5 证据段 | `JwtAuthenticationFilter.java:106-110` | `:106`（`setSecure(false)`）+ `:107`（注释） | 方法体在 :103-111 |
| A6 证据段 | `WebConfig.java:19-20` | `:18`（`setAllowCredentials(true)`）+ `:19`（`setAllowedOriginPatterns("*")`） | — |
| B8 证据定位 | `SecurityConfig.java:44` | `:43`（`POST /api/contacts` permitAll） | 注册 permitAll 在 :41，原引用正确 |

### 8.2 更正摘要（正文表格已同步改写）

- **B2**：产品图上传经 `ProductForm.tsx:107`，`businessId` 实为 `temp_<ts>` 且最终引用存 `Product.image_path/image_paths` JSON——不存在 `businessId=产品ID` 的 files 记录；反例与修复方向已按真实数据流改写（清理 OSS 路径 + files 表按真实产品 ID 关联后再级联 + 对账兜底）。主结论（删除产品不清理文件/OSS → 孤儿）不变。
- **B11**：未认证 `/me` 实际被容器层以空 body 403 拦截（无自定义 `AuthenticationEntryPoint`），非 404；`AuthService` 的 `ResourceNotFoundException`→404 分支对 `/me` 不可达。修复方向改为新增 401 JSON entry point + 403 JSON access-denied handler，并与 A1 同批落地。

### 8.3 补充观察（v1.1 复核新增，供实施参考）

1. **空 body 403 的系统性问题**：`SecurityConfig` 无 `exceptionHandling(...)` 配置，未认证与越权请求由容器默认处理——响应为裸 403、无 `ApiResponse` JSON，前端只能靠 catch 兜底。随 A1/B11 一并修复。
2. **XFF 信任不止登录**：`OperationLogService.java:50-52` 与 `AuthService.java:108` 同样直接取 `X-Forwarded-For` 首值写审计日志 IP——审计记录可被伪造。随 B10 一并收紧（改 `X-Real-IP`，Nginx 强制覆盖）。
3. **MySQL 下 `schema.sql`/`data.sql` 默认不自动执行**：三个 application yml 均未设 `spring.sql.init.mode`（Boot 默认仅对 embedded 库执行脚本）——README「启动即自动初始化管理员/字典/演示数据」不成立，进一步**强化 A4 与 C5**：A4 需真正的初始化器，C5 需决策 Flyway 或删 schema.sql。
4. **注册闭环缺失的连带效应**：`AuthService.java:64` 注册强制 `enabled=false` 且无自助启用/密码重置通道——新注册用户永远无法自助登录（关联 C4 与 A4）。

### 8.4 实施顺序调整说明

- **B11 前移至阶段 1**：其修复（401 JSON entry point / 403 JSON handler）与 A1（filter 校验 `isEnabled`）作用于同一 filter/security 代码，合并为一次提交、一次发布。
- A2 建议 ③（预签名一次性凭证）标注为后续完整性闭合项，不在阶段 1 范围（需引入凭证存储）。
- 其余顺序与第五、六、七节保持一致。
