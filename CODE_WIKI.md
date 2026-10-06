# Klearvoy — Code Wiki

> 本文档为 Klearvoy 官网项目的结构化 Code Wiki，基于对实际代码仓库的全量扫描生成，并合并旧版 CODE_WIKI.md 中仍真实有效的内容；涵盖项目整体架构、主要模块职责、关键类与函数说明、依赖关系、数据库设计、API 概览、认证流程以及项目运行方式。
>
> **维护说明**：本文件为唯一权威版本。2026-09 已把 CODE_WIKI.local.md 合并入本文件并删除该文件；旧版 CODE_WIKI.md 与本文说法冲突且无法裁定处，均保留两说并标注「注：两版说法不一致，需人工复核」。此后只维护本文件。

---

## 目录

- [1. 项目概述](#1-项目概述)
- [2. 整体架构](#2-整体架构)
- [3. 技术栈与依赖](#3-技术栈与依赖)
- [4. 目录结构总览](#4-目录结构总览)
- [5. 后端模块详解 (klearvoy-backend)](#5-后端模块详解-klearvoy-backend)
  - [5.1 启动入口](#51-启动入口)
  - [5.2 配置层 (config / security / resources)](#52-配置层-config--security--resources)
  - [5.3 Controller 控制器层](#53-controller-控制器层)
  - [5.4 Service 业务逻辑层](#54-service-业务逻辑层)
  - [5.5 Entity 实体层与数据库设计](#55-entity-实体层与数据库设计)
  - [5.6 Repository 数据访问层](#56-repository-数据访问层)
  - [5.7 DTO 数据传输对象](#57-dto-数据传输对象)
  - [5.8 异常处理与错误码](#58-异常处理与错误码)
  - [5.9 工具类](#59-工具类)
  - [5.10 认证与安全协作流程](#510-认证与安全协作流程)
  - [5.11 测试结构](#511-测试结构)
  - [5.12 依赖关系总览](#512-依赖关系总览)
- [6. 前端模块详解 (klearvoy-web)](#6-前端模块详解-klearvoy-web)
  - [6.1 框架与配置](#61-框架与配置)
  - [6.2 路由结构](#62-路由结构)
  - [6.3 公共组件](#63-公共组件)
  - [6.4 库层 (lib)](#64-库层-lib)
  - [6.5 国际化 (i18n)](#65-国际化-i18n)
  - [6.6 管理后台](#66-管理后台)
  - [6.7 前端认证机制](#67-前端认证机制)
  - [6.8 SEO 与结构化数据](#68-seo-与结构化数据)
  - [6.9 设计系统](#69-设计系统)
  - [6.10 组件依赖关系](#610-组件依赖关系)
- [7. 前后端协作与数据契约](#7-前后端协作与数据契约)
- [8. 项目运行方式](#8-项目运行方式)
- [9. 部署与生产](#9-部署与生产)
- [10. 已知问题与注意事项](#10-已知问题与注意事项)

---

## 1. 项目概述

**Klearvoy** 是一个面向高端五金家具制造商的官方网站系统，采用前后端分离架构，集产品展示、采购商注册、联系表单、案例/新闻 CMS、后台管理于一体。

- **业务定位**：B2B 制造商门户，支持多语言国际营销、产品目录展示、买家注册审核、联系线索管理。
- **业务领域与目标用户**：高端五金家具（衣柜五金、拉手、铰链、滑轨等）制造与销售；目标用户为全球采购商（前台 10 语言浏览、注册后需审核）与企业管理员（后台 CMS）。**核心定位**：企业品牌官网 + 采购商门户 + 内容管理后台。（合并自旧版维基 §1）
- **架构形态**：Next.js 16（SSR/SSG）+ Spring Boot 3（REST API）+ MySQL 8 + 阿里云 OSS。
- **部署环境**：Vultr 法兰克福单实例 VPS，Ubuntu 26.04 LTS，Nginx 反向代理 + HTTPS（以 docs/handbook/部署手顺.md 为唯一事实来源；OP-58 修正，旧稿"阿里云 ECS"过时）。
- **代码规模**：后端 **27** 个实体 / **27** 张业务表 / **17** 个 Controller / **17** 个 Service / **27** 个 Repository / **26 请求 + 30 响应** DTO；前端 **27** 个页面（**14 前台 + 13 后台**）/ **24** 个公共组件 / 10 种语言。（注：旧版维基记「13 Controller / 12 实体表 / 13 Repository」，与其自身列出的实体/控制器清单相矛盾；本稿按实际清单计数为准。⚠️ 2026-09-18 全量复核时把计数**按目录实际文件重新数过**：旧稿的 12/12/22/13 都落后了——Controller 多出 `PublicHealthController`，Service 多出 `DictLookupService`/`OssCleanupService`，页面多出 `/privacy`、`/series/[slug]`、`/admin/logs`，组件多出 7 个（见 §6.3）。⚠️ **2026-09-21（B11 / OP-69 多语言改造）**：产品/系列/新闻/案例的名称·描述·正文从「固定双语列」迁到 4 张 `*_translations` 表（Flyway V7~V11），故实体 11→**15**、Repository 11→**15**、DTO 增 4 对 `*Translation` 与 `SeriesResponse`/`TranslationGenerationResponse`；前端多出 `/admin/translations` 独立页与 `TranslationsPanel` 组件，页面 26→**27**、组件 22→**23**。⚠️ **2026-10-04（2026 产品数据落库）**：实体 15→**27**、业务表 16→**27**（`V13` 加 8 张类目/风格系列/表面处理字典及其译文表、`V14` 加 `product_materials`/`product_finishes`/`product_variants` 并复活 `product_images`）、Repository 15→**27**、Controller 14→**17**（新增 ProductCategory/ProductStyle/SurfaceFinish 三个控制器）、Service 14→**17**、DTO 21+19→**26+30**；前端组件维持 **24**（实测无新增）。）

---

## 2. 整体架构

```
┌─────────────────────────────────────────────────────────────┐
│                       用户浏览器                              │
├───────────────────────┬─────────────────────────────────────┤
│   前台展示 (SSR/SSG)   │      后台管理 (CSR)                  │
│   / /products /cases  │      /admin/*                        │
│   /news /about /...   │      仪表盘 / 产品 / 字典 / 用户       │
└───────────┬───────────┴──────────────┬──────────────────────┘
            │                           │
      ┌─────▼───────────────────────────▼──────┐
      │          Nginx (反向代理 + HTTPS)        │
      │    静态资源 .next/static  +  API 转发    │
      └──────────────┬──────────────────────────┘
                     │
          ┌──────────▼──────────┐
          │  Next.js 16 前端     │  端口 3000
          └──────────┬──────────┘
                     │  /api/*
          ┌──────────▼──────────┐
          │  Spring Boot 3 后端  │  端口 8080
          └──────────┬──────────┘
                     │
        ┌────────────▼────────────┐
        │   MySQL 8.x    │  阿里云 OSS  │
        │   业务数据     │  图片/文件    │
        └───────────────────────────┘
```

**分层模式（后端）**：`Controller → Service → Repository(JPA) → MySQL`，横向贯穿 `DTO`、`Entity`、`Exception`、`Security`、`Util`。

**API 双轨设计**：通过 URL 前缀 `/api/public/**`（访客）与 `/api/admin/**`（管理员）显式区分能力边界，结合 `@PreAuthorize` 做 RBAC。`/api/products`、`/api/series`、`/api/materials` 等业务实体的 GET 公开、写操作 ADMIN，亦属双轨设计。

### 架构特点

（合并自旧版维基 §2 的速览表，与上文细节互补）

| 维度 | 说明 |
|------|------|
| **分层** | 标准三层架构 Controller → Service → Repository → Entity |
| **前端渲染** | Next.js App Router，前台 SSR/SSG，后台 CSR |
| **认证** | JWT 无状态 + HttpOnly Cookie 双载体，滑动过期（`X-New-Token`） |
| **权限** | Spring Security RBAC（USER / ADMIN），`@PreAuthorize` 方法级 |
| **存储** | MySQL 存业务数据，阿里云 OSS 存媒体文件 |
| **国际化** | i18next 10 语言，Cookie + localStorage 持久化 |
| **SEO** | 动态 Metadata、JSON-LD、sitemap.xml、robots.txt |

---

## 3. 技术栈与依赖

### 3.1 后端依赖（pom.xml）

| 技术 | 版本 | 用途 |
|------|------|------|
| Spring Boot | 3.5.16 (Parent POM) | 后端 REST 框架；构建统一走 `./mvnw`（Boot 3.3+ 要求 Maven ≥3.6.3） |
| Java | 21 (LTS) | 运行环境 |
| spring-boot-starter-web | — | REST 控制器 |
| spring-boot-starter-data-jpa | — | ORM 持久层 + Hibernate 6 |
| spring-boot-starter-security | 6.x | RBAC 认证授权 + Method Security |
| JJWT (api/impl/jackson) | 0.12.6 | JWT HMAC-SHA256 签发/验证 |
| spring-boot-starter-validation | — | `@Valid` 参数校验 |
| mysql-connector-j | 8.x | JDBC 驱动 (runtime) |
| flyway-core / flyway-mysql | — | 数据库结构迁移（`db/migration`，当前 **V1~V21**，见 §8.2） |
| springdoc-openapi-starter-webmvc-ui | 2.8.17 | OpenAPI 契约（`/v3/api-docs`；ADMIN 可见，prod 关闭） |
| Lombok | Boot BOM 管理 | 减少样板代码 (provided) |
| aliyun-sdk-oss | 3.17.4 | 对象存储 / 预签名 URL |
| spring-boot-devtools | — | 开发热重载 (runtime) |
| spring-boot-starter-test / spring-security-test | — | JUnit 5 + MockMvc (test) |
| h2 | — | 上下文级测试的内存库 (test) |

构建插件：`maven-compiler-plugin`（source/target=21，注册 Lombok 注解处理器）、`spring-boot-maven-plugin`。

### 3.2 前端依赖（package.json）

| 技术 | 版本 | 用途 |
|------|------|------|
| Next.js | 16.2.4 (Turbopack) | 前端框架，App Router + SSR/SSG |
| React / react-dom | 19.2.4 | UI 组件库 |
| TypeScript | 5.x | 类型安全 |
| Tailwind CSS | 4.x | CSS 框架（`@tailwindcss/postcss`，零配置 `@theme`） |
| framer-motion | ^12.38.0 | 页面动效与过渡动画 |
| i18next / react-i18next | ^26.0.7 / ^17.0.4 | 10 语言国际化 |
| @phosphor-icons/react | ^2.1.10 | 矢量图标库 |

devDependencies：`@types/node ^20`、`@types/react ^19`、`@types/react-dom ^19`、`eslint ^9`、`eslint-config-next 16.2.4`、`typescript ^5`、`@tailwindcss/postcss ^4`、`tailwindcss ^4`、`vitest ^3.2.7`、`jsdom ^30`、`@testing-library/react ^16`（+ `dom` / `user-event`）、`puppeteer-core ^25`（无头冒烟，**零浏览器下载**）、`openapi-typescript ^7`（后端契约 → 前端类型，见 §7「API 契约类型」）。

> **已移除，别照旧文档写**：`react-hook-form`（OP-53：全站零 `import`，已删依赖）、`critters`（OP-42：已停止维护，`experimental.optimizeCss` 一并移除）。

> 注：`AGENTS.md` 显式警告 Next.js 16 存在破坏性变更，编码前需参考 `node_modules/next/dist/docs/`。

### 3.3 选型理由（原《技术选型方案》并入，2026-10-06）

> 本节原为独立文档 `docs/handbook/技术选型方案.md`；2026-10-06 文档精简时**并入本节，该独立文档已删除**。它的技术栈清单、目录结构、数据库设计、核心功能各节与本文 §3.1/§3.2/§4/§5/§7 重复，且版本号已过期（曾记 jjwt `0.12.3`、React Hook Form、Critters、客户端直传 OSS 等已删项），故**只保留独有内容——选型理由**。原 §10「技术债务与未来规划」的待办已由 [`优化点.md`](./docs/handbook/优化点.md) 承接（其中"登录限流""单元测试覆盖"均已落地），不随本节保留。

- **Next.js 16**：Turbopack 开发热更新快；App Router 支持布局嵌套与 loading/error 边界；关键页 SSR/SSG；内置 `next/image`（AVIF/WebP 转换、远程图优化）。⚠️ Next 16 有破坏性变更，编码前参考 `node_modules/next/dist/docs/`。
- **Tailwind CSS 4**：CSS-first 零配置（`@theme` 指令统一设计 Token，无 `tailwind.config.js`）；实用优先，减少自定义 CSS；原生 dark mode 适配后台暗色主题。
- **Spring Boot 3.5**：企业级生态成熟；表结构交 **Flyway** 迁移管理（`db/migration/` 是建表唯一真相）；Spring Security 无状态 JWT + RBAC；全局异常拦截统一响应格式。
- **MySQL 8 + JPA**：结构化业务数据；**字典表设计**（材质/安装方式等枚举走字典表，避免大文本重复存储）；Entity 与库结构一致性由 `ddl-auto=validate` 在启动时兜底（见 §8.2）。
- **JWT（jjwt 0.12）**：无状态、服务端不维护 Session；HMAC-SHA256 签名、Claims 携带角色；Token 24h 过期（`jwt.expiration=86400000`），平衡安全与体验。
- **阿里云 OSS**：图片/文件托管；上传走**服务端中转**（客户端直传预签名链路已于 2026-09-20 整体删除，见 §7）；私有桶承载敏感文档（未配则 fail-closed 拒传）。

---

## 4. 目录结构总览

```
klearvoy-main/
├── klearvoy-backend/                # Spring Boot 后端服务
│   ├── src/main/java/com/klearvoy/
│   │   ├── KlearvoyBackendApplication.java   # 启动入口 (@EnableCaching)
│   │   ├── common/                          # ErrorCode（23 项）/ LikePattern / ProductSearchScope / ReviewStatus / SupportedLangs / QueryGuard / VersionGuard
│   │   ├── config/                          # SecurityConfig / JwtAuthenticationFilter / OpenApiConfig / WebConfig
│   │   │                                    #   + AdminBootstrapInitializer / DdlAutoProductionCheck / OssCredentialProductionCheck / PublicRateLimitFilter
│   │   │                                    #   + RequestIdFilter / RestAuthErrorHandler / OssReconciliationRunner / DictCacheTtlScheduler / CacheNames
│   │   ├── controller/                      # 17 个 REST 控制器（+ TranslationAdminController）
│   │   ├── dto/{request,response}/          # 26 请求 DTO / 30 响应 DTO（含 *Translation 请求 7 个 / 响应 9 个、SeriesResponse）
│   │   ├── entity/                          # 27 个 JPA 实体（18 主表 + 9 个 *Translation）
│   │   ├── exception/                       # 7 个异常类（含 GlobalExceptionHandler + 2 个机翻异常）
│   │   ├── repository/                      # 27 个 JPA Repository（+ 9 个 *TranslationRepository）
│   │   ├── security/                        # LoginRateLimiter（登录限流）/ IpRateLimiter（公开接口限流）
│   │   ├── service/                         # 17 个业务服务
│   │   ├── translation/                     # 机翻子包（12 类：Provider 接口/实现 + 编排 + 校验 + 配置 + 枚举）
│   │   └── util/                            # JwtUtils / AliOssUtil / Csv / FileMagicValidator
│   ├── config/application-dev.yml           # 本地凭据（gitignore；由 application.yml 的 `optional:file:` 导入，**不是** resources/ 下）
│   ├── src/main/resources/                  # application*.yml / db/migration(Flyway V1~V21) / logback-spring.xml
│   ├── src/test/java/com/klearvoy/          # JUnit 5 测试（67 个测试类 / 526 用例）
│   ├── pom.xml
│   └── README.md
│
├── klearvoy-web/                    # Next.js 前端应用
│   ├── app/                          # App Router 页面与布局
│   │   ├── (前台路由 14 个: / about series/[slug] products products/[id] cases cases/[id] news news/[id] contact download privacy login register)
│   │   ├── admin/                    # 后台管理 13 页 (Bento 浅色主题，+ translations)
│   │   ├── layout.tsx / template.tsx / globals.css / error.tsx / not-found.tsx
│   │   └── sitemap.ts / robots.ts / manifest.ts
│   ├── components/                   # 24 个组件：layout/{Navbar,Footer} admin/{Sidebar,ProductForm,AdminDialog,ListState,TranslationsPanel}
│   │                                 #   auth/{AuthField,AuthErrorBanner,AuthBrandPanel}（login/register/contact 三张表单共用，2026-09-20）
│   │                                 #   home/{LatestNews,ProductShowcase} products/ProductCard icons/ + 顶层 9 个
│   ├── contract/openapi.json         # 后端契约快照（**入仓**，见 §7「API 契约类型」）
│   ├── i18n/{index.ts,loadLocale.ts,locales/,request-i18n.test.ts}  # 10 种语言翻译（loadLocale 按需动态 import；index 含请求级工厂 createRequestI18n）
│   ├── lib/                          # api.ts / api-types.ts / contract.ts / useAdminFetch.ts / useFormState.ts / auth.tsx / authMode.ts
│   │                                 #   server-api.ts / lang.ts / locale-dict.ts / navTheme.ts / design.ts / format.ts
│   │                                 #   translations.ts / translation-form.ts / {product,series,news,case}-form-mapping.ts
│   │                                 #   news.ts / cases.ts / catalog.ts / contact-form.ts / contact-prefill.ts / analytics.ts / admin-theme.ts / sourceScan.ts
│   ├── public/assets/{images,videos,catalogs}/
│   ├── scripts/                      # smoke.mjs / admin-smoke.mjs / hydration.mjs / lcp-probe.mjs / pull-contract.mjs / gen-api-types.mjs / i18n-ssr-concurrency.mjs
│   ├── next.config.ts / package.json / tsconfig.json / eslint.config.mjs / postcss.config.mjs
│   └── README.md / DESIGN_SYSTEM.md / AGENTS.md / CLAUDE.md
│
├── docs/                            # 评审报告 + design/（设计稿）+ handbook/（中文手顺，含唯一跟踪表 优化点.md；已完成面归档在同目录 优化点-已完成归档.md）
├── deploy/                          # systemd/klearvoy-backend.service + nginx/klearvoy.conf + README.md
├── scripts/check-doc-tables.mjs     # 文档表格一致性守卫（CI 的 docs job）
├── memory/                          # 项目记忆 (server-environment.md)
├── logs/                            # 本地排查产物（**不该进仓库**，见 §10）
├── .gitignore
└── README.md                        # 项目总览
```

---

## 5. 后端模块详解 (klearvoy-backend)

### 5.1 启动入口

**`KlearvoyBackendApplication.java`**
- 标注 `@SpringBootApplication`（自动配置 + 组件扫描 + 配置类），附加 `@EnableCaching` 以启用 Spring 缓存（供 Series/Material/InstallationMethod 的 `@Cacheable` 使用）。
- 通过 `SpringApplication.run(...)` 启动；活跃 profile 由 `application.yml` 中 `spring.profiles.active: dev` 决定，生产可覆盖为 `prod`。

### 5.2 配置层 (config / security / resources)

#### SecurityConfig (`config/SecurityConfig.java`)
- `@EnableWebSecurity` + `@EnableMethodSecurity`（启用 `@PreAuthorize`）。
- 关闭 CSRF（无状态 API）；Session 策略 `STATELESS`。
- URL 鉴权规则（来自 `securityFilterChain`）：
  - 公开：`/api/auth/{register,login,logout}`、`GET /api/products/**`、`POST /api/contacts`、`GET /api/public/settings`、`GET /api/public/cases` 与 `/api/public/cases/*`、`GET /api/public/news` 与 `/api/public/news/*`、`GET /api/public/health` 与 `/api/public/health/readiness`、`GET /api/{series,materials,installation-methods}`、所有 `OPTIONS`。
    ⚠️ 这些规则是**精确路径**，不覆盖子路径：加子路径端点必须同批登记，否则匿名访客 401（而带 token 自测正常）。
  - `GET /api/products/admin/**` 需 `ROLE_ADMIN`（管理端读取，含内部字段）——**它必须排在 `GET /api/products/**` 之前**，否则先赢的是公开规则。
  - `GET /api/series/admin/**` 需 `ROLE_ADMIN`（G1，管理端读系列，**含 draft 译文**）——同样必须排在 `GET /api/series` 之前。⚠️ **漏登记是本次最隐蔽的泄漏口**：`GET /api/series` 是**精确路径**、不覆盖子路径，漏登记会让 `/api/series/admin/list` 落到末尾的 `anyRequest().authenticated()` → **任何"已登录但非 ADMIN"的用户都能读到含草稿的机翻译文**。
  - `/api/admin/translations/**` 需 `ROLE_ADMIN`（T05，机翻生成 + 校对）——**必须显式登记**（放在 `anyRequest()` 之前）。⚠️ **漏登记是本批最大的安全陷阱**：落到 `anyRequest().authenticated()` 后，任何已登录用户都能触发机翻（**烧上游模型的 token 钱**），并能把机翻草稿标成 `reviewed`（**静默伪造已校对内容、绕过人工校对**）。控制器另叠一层 `@PreAuthorize("hasRole('ADMIN')")` 作纵深防御。
  - `/api/files/**` GET 需 `authenticated()`；`/api/files/admin/**` 需 `ROLE_ADMIN`；其余 `anyRequest().authenticated()`。
    ⚠️ **这两行必须让 `/api/files/admin/**` 排在前面**（OP-96 已修，2026-09-22）。此前的顺序是**写反的**：`GET /api/files/**` **排在** `/api/files/admin/**` **之前**，而 `authorizeHttpRequests` 先匹配先赢 → `GET /api/files/admin/list` 命中的是前者，只要求**已登录**；后者对 GET 因此是**死规则**（`/api/files/admin/**` 下也不存在任何非 GET 端点，故它整体失效）。`FileController#listAllFiles` 又是该控制器里**唯一**没写 `@PreAuthorize` 的端点（upload / batch-upload / download-url / delete 四个都有）→ **两道防线同时落空**，任何**已审核通过**的普通账号都能读到整个文件库（`FileResponse.filePath` **无条件回传**，含 `sensitive` 标记与上传者）。实测：**同一 USER 身份、同一时刻**，`GET /api/files/admin/list` 回 **200**（`totalElements=14`）、`GET /api/products/admin/list` 回 **403**；匿名则 401。⚠️ 利用门槛比"注册即得"高一档：新注册账号默认 `enabled=false`、登录直接 403 `ACCOUNT_DISABLED`，需**已审核通过**的账号。**修法**：把 `/api/files/admin/**` 提到 `GET /api/files/**` 之前——与本文件 61/62 行 `/api/products/admin/**` → `/api/products/**` 的既有写法一致（是顺序写错，不是设计取舍）；该行**仍在** `OPTIONS /**` 之后，故不会重新触发 OP-83。回归测试 `FileAdminListAuthorizationIntegrationTest`（真实容器：匿名 401 / USER 403 / ADMIN 200 / 普通用户按 businessType 查文件仍 200）。
    ⚠️ **另记（不报为漏洞）**：`GET /api/files` 与 `GET /api/files/{id}` 只需登录——与上一行的注释声明一致，判为**有意设计**；但 `/{id}` 让任何登录用户按 id 遍历并看到 `filePath`，有 least-privilege 味道，可另行立项。
  - **契约面需 `ROLE_ADMIN`**（OP-59）：`/v3/api-docs/**`、`/swagger-ui/**`、`/swagger-ui.html`。契约会完整列出端点与管理端字段结构，故不给 `permitAll`；prod 另在 `application-prod.yml` 整体关闭，两层独立。
- 注册 `JwtAuthenticationFilter` 于 `UsernamePasswordAuthenticationFilter` 之前。
- 提供 Bean：`BCryptPasswordEncoder`、`DaoAuthenticationProvider`（关联 `CustomUserDetailsService`）、`AuthenticationManager`。
- **CORS 在安全链里处理**（OP-84）：`.cors(Customizer.withDefaults())` + `WebConfig` 的 `CorsConfigurationSource` bean
  → CorsFilter 被插到**授权之前**：预检在授权前短路放行，且**被拒响应（401/403）也带 CORS 头**
  （否则浏览器只报 `blocked by CORS policy`，把真正的 401 盖住）。
  ⚠️ **CORS 只能有一处**：不要再注册独立的 `CorsFilter` bean，两处叠加会让响应带两个
  `Access-Control-Allow-Origin`，浏览器直接拒绝（测试断言该头**恰好出现一次**）。
- `OPTIONS /**` 的 `permitAll` **保持排在所有具体规则之前**（现在是兜底而非唯一防线）：
  `authorizeHttpRequests` 先匹配先赢，预检按规范**不带** `Authorization`，一旦有"要求认证/角色"的规则先命中它
  就会被判 401。实测过这个组合：`/api/files/admin/**`（不限方法）曾排在它之前 → 本地跨端口开发时后台"文件库"
  整页取不到数据（OP-83）。回归测试 `CorsPreflightIntegrationTest`（真实容器 `RANDOM_PORT`，10 条路径预检 +
  "被拒响应带 CORS 头" + "ACAO 恰好 1 个" + "不带凭证仍 401"）。

#### OpenApiConfig (`config/OpenApiConfig.java`)
- OP-59：springdoc 生成的机器可读契约，落在 `/v3/api-docs`（UI 在 `/swagger-ui/index.html`）。
- 仅声明 `Info`（标题/版本/说明）与 `bearerAuth` 安全方案，**不设全局 security 要求**——公开端点本就无需认证，全局要求会让契约描述出错误行为。
- 有意不写 `@Operation` 注解：springdoc 能从 `@RestController` 映射、`@RequestParam`、`@Valid` 与 DTO 字段推断，手工描述等于把契约再抄一遍（抄一遍就会漂移，正是本条要消灭的）。
- 暴露面见上方 `SecurityConfig`；prod 关闭见 `application-prod.yml`。回归由 `OpenApiContractTest` 锁定（401 / 403 / ADMIN 可取 / `ProductUpdateRequest.version` 出现在 schema / swagger-ui 已启用）。

#### JwtAuthenticationFilter (`config/JwtAuthenticationFilter.java`)
- 继承 `OncePerRequestFilter`。
- **Token 来源**：优先 `Authorization: Bearer`，其次 httpOnly Cookie `klearvoy_token`。
- **滑动续期**：剩余有效期 < 半个生命周期时，通过响应头 `X-New-Token` 与 Cookie 下发新 Token。
- 异常：`ExpiredJwtException` → 清 Cookie + `X-Auth-Error: TOKEN_EXPIRED`；其他 → `X-Auth-Error: INVALID_TOKEN`。
- Cookie 配置：httpOnly、Path=/、MaxAge=86400、SameSite=Lax（`setSecure(false)` 注释提示生产 HTTPS 应改 true）。

#### WebConfig (`config/WebConfig.java`)
- Web MVC 配置：CORS 跨域、静态资源映射。
- CORS 细节（合并自旧版维基 §4.3）：`allowCredentials=true`，允许所有 Origin/Header/Method，并暴露 `X-New-Token` 响应头；生产环境应限制允许的 Origin（见 §9.2 第 3 条）。
- **提供的是 `CorsConfigurationSource` bean，不是 `CorsFilter`**（OP-84）：CORS 交给 Spring Security
  在**授权之前**处理（见上方 `SecurityConfig`），这样被拒的响应也带 CORS 头。
  **别改回独立的 `CorsFilter` bean**——它排在安全链之后，401/403 走不到它，
  浏览器会把"被鉴权拒绝"显示成"CORS 错误"；而且与安全链的 CORS 叠加会输出重复的
  `Access-Control-Allow-Origin`（浏览器直接拒绝）。`WebConfigCorsTest`（6 用例）现在手工把 source
  包成 `CorsFilter` 执行，语义与 `.cors()` 内部一致。

#### LoginRateLimiter (`security/LoginRateLimiter.java`)
- 基于 `ConcurrentHashMap` 的内存级 IP 限流。
- 规则：5 分钟窗口内 5 次失败 → 锁定 15 分钟。
- API：`checkAllowed(ip)` 返回剩余锁定秒数；`recordFailure(ip)` 返回是否触发锁定；`clear(ip)` 登录成功时清空。

#### resources 配置文件

| 文件 | 作用 |
|------|------|
| `application.yml` | 公共配置：`server.port=8080`、`open-in-view=false`、`ddl-auto=${JPA_DDL_AUTO:update}`、`MySQLDialect`、multipart 500MB、Flyway `baseline-on-migrate`、`logging.file.path=logs`、默认 profile=dev。凭据一律 `${DB_*}`/`${JWT_SECRET}` 环境变量占位（真实值放 gitignore 的 `config/application-dev.yml`，见 OP-27） |
| `application-dev.example.yml` | 开发模板：数据库用户 `root` + 占位密码、OSS `oss-cn-guangzhou`、JWT secret/expiration；复制为 `application-dev.yml`（被 .gitignore 排除） |
| `application-prod.yml` | 生产：数据源 URL + `${DB_USERNAME/DB_PASSWORD}`；OSS `${OSS_*}`；JWT `${JWT_SECRET}` + 24h 过期 |
| `schema.sql` | 建表快照（**已删除**，决策：只保留 Hibernate `ddl-auto=update` 作为表结构唯一真相，避免双轨分叉；原文件内容仍在 git 历史中，手工索引/外键如需可迁移为 JPA 注解或迁移工具） |
| `data.sql` | **已删除（OP-58）**：字典/演示数据并入 `db/migration/V4__seed_dict_data.sql`（INSERT IGNORE 幂等），全新库由 Flyway 自动种子化，不再需要手动导入 |
| `logback-spring.xml` | 三 appender：CONSOLE / FILE（按天+50MB 滚动，保留 30 天，上限 1GB）/ ERROR_FILE（上限 500MB）；dev 下 `org.hibernate.SQL=DEBUG`、`com.klearvoy=DEBUG`；prod 下 `org.springframework.web=WARN` |

### 5.3 Controller 控制器层

> 统一返回 `ApiResponse<T>`（含 `success/message/description/data/timestamp/path`）。写操作普遍 `@PreAuthorize("hasRole('ADMIN')")`。

| Controller | 路由前缀 | 职责与关键端点 |
|---|---|---|
| **AuthController** | `/api/auth` | `POST /register`(公开,`@Valid`)、`POST /login`(公开,写 httpOnly Cookie)、`POST /logout`(公开,清 Cookie)、`GET /me`(已认证) |
| **ProductController** | `/api/products` | 产品主数据 CRUD + 复制 + 批量删 + CSV 导出。`GET /`(分页+sortBy/sortDir+search+category/seriesId；排序一律走 `stableSort`——白名单 + **唯一兜底键 `id`**，见 §5.6.4；OP-71 起 `seriesId` 可选参数走分页查询，详情页相关产品不再拉全量；**B10 / OP-68 起三维度可叠加**——`search` + `category` + `seriesId` 同时给时按**维度计数**走组合查询，见 §5.6.1)、`GET /{id}`、`GET /code/{companyCode}`、`GET /search`、`GET /material/{material}`、`GET /status/{status}`、`GET /check-code/{companyCode}`、`GET /export`(CSV+UTF-8 BOM)；写操作 ADMIN |
| **SeriesController** | `/api/series` | 系列字典 CRUD；`GET` 加 `@Cacheable(value="series",key="'all'")` |
| **MaterialController** | `/api/materials` | 材质字典 CRUD；`GET` 加 `@Cacheable(value="materials",...)` |
| **InstallationMethodController** | `/api/installation-methods` | 安装方式字典 CRUD；`GET` 加 `@Cacheable(value="installationMethods",...)` |
| **CaseController** | `/api/public/cases`、`/api/public/cases/{id}`、`/api/admin/cases` | 案例 CMS。公开仅返回 PUBLISHED（单条走 `findByIdAndStatus`，草稿/不存在一律 404）；管理端分页/CRUD |
| **NewsController** | `/api/public/news`、`/api/public/news/{id}`、`/api/admin/news` | 新闻 CMS，中英双语字段；管理端分页/CRUD。单条公开接口同案例，是 `/news/<id>` 详情页与 `Article` JSON-LD 的前置 |
| **ContactController** | `/api/contacts` | 联系表单：`POST /`(访客提交)、`GET /`、`GET /{id}`、`PUT /{id}`(回复)、`DELETE /{id}`、`GET /status/{status}`、`GET /export`(CSV+UTF-8 BOM) |
| **FileController** | `/api/files` | 文件上传/落库。`POST /upload`、`POST /batch-upload`(ADMIN)、`GET /{id}/download-url`（预签名 GET，供前端下载）、`GET /`、`GET /{id}`、`DELETE /{id}`(ADMIN)、`GET /admin/list`(分页+search+type)。⚠️ 2026-09-20 起**不再有** `GET /presigned-url` 与 `POST /confirm`——客户端直传 OSS 那条链路已整体删除（前端零调用方；且服务端拿不到字节就没法做真实文件头校验） |
| **UserAdminController** | `/api/admin/users` | 用户管理（类级 `@PreAuthorize("hasRole('ADMIN')")`）：**列表分页**（`?page=&size=&search=`，search 在 DB 层按姓名/邮箱/公司过滤）、`GET /{id}`、`PUT /{id}/status`、`PUT /{id}/role` |
| **OperationLogController** | `/api/admin/logs` | 审计日志分页查询，支持 `action`+`targetType` 过滤，按 `createdAt` 倒序 |
| **SystemSettingController** | `/api/public/settings`、`/api/admin/settings` | 系统设置 KV。公开仅 SITE 分组；管理端按 group 查询/批量更新 |
| **PublicHealthController** | `/api/public/health`、`/api/public/health/readiness` | 探活端点（liveness / readiness），供 Nginx 与发布流程使用；两者都在 `SecurityConfig` 里 `permitAll`。⚠️ 旧稿的控制器清单漏了它（所以总数是 **13** 不是 12） |
| **TranslationAdminController** | `/api/admin/translations` | 机翻 / 校对**统一**管理端点（四实体通用，`{entityType}` 路径参数区分，T05）。`POST /{entityType}/{id}/generate?force=`（生成 draft）、`POST /{entityType}/{id}/{lang}/review`（body `{approved:true\|false}` 校对/撤销）、`GET /providers`（provider 状态，**不返回 api-key**）。**为什么是一个控制器而不是四个**：设计决策 #22 是"四实体通用"，四个控制器会带来 8 个重复 handler 并把安全登记点从一处变四处。类上无 `@PreAuthorize`，但每个 handler 都叠 `@PreAuthorize("hasRole('ADMIN')")`（纵深防御）；generate/review 都带 `@CacheEvict(CacheNames.SERIES, allEntries=true)` |

> **公开读的 `reviewed` 过滤（四实体一致）**：`ProductController` / `SeriesController` / `NewsController` / `CaseController` 的**公开读**端点统一调一个私有的 `stripUnreviewedTranslations`，把响应里的译文映射**只留 `reviewStatus='reviewed'` 的行**（`draft` 对前台视同不存在 → 前端走回退链）。**管理端端点一律不调它**——草稿要能被看到、编辑、校对。⚠️ 产品的公开读还有一处**侧路**：`ProductResponse.seriesTranslations`（反规范化的系列译文）也必须过同样的过滤（`stripUnreviewedSeriesTranslations`），否则"未校对内容不上前台"这条不变量会从系列译文这条侧路被绕过。⚠️ 过滤发生在**控制器**（service 不脱敏），所以 service 单测覆盖不到它——接线由真实容器测试 `PublicContentIntegrationTest` 锁。

> **⚠️ `review_status` 管的是"译文"，不是"产品记录"（B11 口径确认，2026-09-21）**：产品实体本身是否公开，与它有没有已校对译文**无关**。所以一个"译文全是 `draft`"的产品**仍然会出现在公开列表里**，只是响应体里的 `translations` 被剥成 `{}`，前端名称走"产品名 → `companyCode`"兜底。**这与"draft 不得成为存在性探针"不矛盾，两者是不同的事**：
> - ✅ **已守住**：用只存在于 `draft` 译文里的关键词搜，**搜不到**该产品（公开搜索只命中 `reviewed`，见 §5.6.1）——访客无法据此推断"某条草稿存在"。
> - ✅ **既有行为**：产品本身可枚举（公开列表本就不按 `status` 过滤），与 B11 无关。
>
> **为什么要写下来**：这两件事很容易被混为一谈，混了就会有人"顺手"给公开列表加上 `EXISTS(reviewed 译文)` 过滤——那会让"刚录入、还没翻译的产品"从站上消失，是个**静默的内容下架**。

### 5.4 Service 业务逻辑层

| Service | 核心职责与关键方法 |
|---|---|
| **AuthService** | `register`(邮箱查重→BCrypt→默认 USER/enabled=false→写 OperationLog)；`login`(先 `LoginRateLimiter.checkAllowed`→`AuthenticationManager.authenticate`→签发带 role JWT→写 LOGIN 日志)；`getCurrentUser/getUserById/getAllUsers/updateUserStatus/updateUserRole`(均写 OperationLog)；`getClientIp`(X-Forwarded-For→X-Real-IP→getRemoteAddr) |
| **ProductService** | 最复杂。`createProduct`(companyCode 唯一性+Series 关联+imagePaths JSON)、`copyProduct`(自动生成 `-副本`/`-副本2` 唯一编码)、`updateProduct`(partial 仅非 null 更新)、`getAllProducts/getProductById/getProductByCompanyCode/searchProducts/getProductsByMaterial/getProductsByStatus/checkCompanyCodeExists/batchDeleteProducts`、`exportProductsCsv`(流式+`csvEscape`)；辅助 `getMaterialNameMap/getInstallationMethodNameMap` 供 `ProductResponse.fromEntity` 装配。⚠️ `searchProducts` 有**两个重载**：单维度 `(keyword, pageable, scope)` 与 **B10 / OP-68 新增的组合重载 `(keyword, material, seriesId, pageable, scope)`**（`material` / `seriesId` 为 null 即不筛该维度）；两条口径差异与仓储对应见 §5.6.1，共用的响应装配抽成私有 `toResponsePage(Page<Product>)` |
| **FileService** | 文件类型白名单：图片(jpg/png/gif/webp,10MB)、视频(mp4/avi/mov/wmv/flv,500MB)、文档(pdf/doc/xls/ppt/txt,50MB)；`uploadFile/batchUpload`(校验→AliOssUtil→落 FileRecord)、`validateFile`(按 businessType 选扩展名与最大尺寸)、`getDownloadUrl`(敏感文档签 10 分钟预签名 GET)、`listAllFiles`。⚠️ 直传那条链路（原 `getPresignedUrl` / `confirmFileUpload`）已于 2026-09-20 整体删除，**上传只剩 multipart 一条路**，于是 `FileMagicValidator` 的真实文件头校验覆盖 **100%** 的上传（此前它只在服务端能拿到字节的路径上有效） |
| **ContactService** | `createContact`(公开)、`getAllContacts/getContactById/updateContactStatus(含 adminReply)/deleteContact/getContactsByStatus/getAllContactsForExport` |
| **CaseService / NewsService** | 模式相似：`getPublished`(公开)、`getAll(page,size)`、`getById`、`create`、`update`(partial)、`delete`。**多语言**：标题/摘要/正文/描述已迁到 `*_translations`，upsert 语义与产品**完全一致**（未出现=不动 / 非空名=upsert / 空名=删行 / zh·en 不可删），公开读的 `reviewed` 过滤在控制器。NewsService 在 PUBLISHED 且 publishedAt 为空时填充 `LocalDateTime.now()`。<br>⚠️ **公开排序两者不同，别写成一样**：案例是 `sortOrder asc → createdAt desc`（表里没有 `publishedAt` 列）；**新闻是 `sortOrder asc → publishedAt desc → createdAt desc`**——多出来的 `publishedAt` 是 OP-14 加的对齐项，因为前台显示的就是 `publishedAt`，只按 `createdAt` 排会出现「显示的日期不是排序依据」。派生查询名因此长得不一样（见 §5.6） |
| **SystemSettingService** | `@PostConstruct initDefaultSettings()` 首次启动注入默认配置(site_name/contact_email/upload_max_size_mb/registration_approval/jwt_expiration_hours 等，分 SITE/UPLOAD/SECURITY)；`getAll(group)`、`getByKey/getValue(key,defaultValue)`、`batchUpdate(Map)` |
| **SeriesService / MaterialService / InstallationMethodService** | 字典类，结构一致：`getAll/getById/create/update/delete`，写校验名称/编码非空与唯一，写 OperationLog。⚠️ **V9 起 series 与另两者已不同构**：唯一键从 `name` 迁到 **`slug`**（必填，`normalizeSlug` 只允许 `[a-z0-9-]`，纯中文名生成不出 slug → 400 要求运营手填英文 slug），名称/描述走 `series_translations`（批量装载），响应体为 `SeriesResponse`；材质/安装方式仍用瘦身后的 `DictResponse` |
| **OperationLogService** | `log(action,targetType,targetId,targetName,detail)`：从 SecurityContext 取操作人、从请求头取 IP，落 OperationLog；`getLogs(action,targetType,page,size)` 通过 `findByFilters` 动态查询 |
| **CustomUserDetailsService** | 实现 `UserDetailsService.loadUserByUsername(email)`，委托 `UserRepository.findByEmail`，未找到抛 `UsernameNotFoundException` |
| **DictLookupService** | 字典查名：把 `seriesId` / 材质码 / 安装方式码翻成**显示名**，供 `ProductResponse.fromEntity` 装配 `seriesName` / `materialName` / `installationMethodName`。查不到时**回退成代码本身**（所以这几个字段在契约里是 NOT NULL，见 §7） |
| **OssCleanupService** | OSS 侧清理：删除文件记录时回收对象、按 `OssReconciliationRunner` 的结果清理孤儿对象（DB 与 OSS 对账） |

#### 机翻子系统配置与启动校验（`translation.*`，B11 / T05）

`TranslationProperties`（`translation/TranslationProperties.java`，`@ConfigurationProperties(prefix="translation")`）的全部字段与默认值（对应 `application.yml`）：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `enabled` | `false` | 未配置的环境上，生成端点返回 **503**（`TRANSLATION_NOT_CONFIGURED`），而不是假装成功 |
| `provider` | `openai-compatible` | 另一档是 `mock`（假数据，**只能显式选择，绝不作为默认**） |
| `baseUrl` | `https://api.deepseek.com/v1` | OpenAI 兼容接口 |
| `apiKey` | `""`（空） | **绝不写进代码/迁移**，只从环境变量 `TRANSLATION_API_KEY` 注入 |
| `model` | `deepseek-chat` | 模型名（也写进用量记录的 `usage.model`） |
| `timeoutMs` | `60000` | 单次 HTTP 调用的**连接/读取**超时（毫秒） |
| `maxRetries` | `2` | 超时/5xx 的**最大重试次数**；**4xx 不重试** |

**⚠️ 启动期校验（本子系统"loud 优于 silent"的关键设计点，只列字段表会丢掉它）**：`@PostConstruct validateOnStartup()`——`enabled=true` 且**非 mock** 时 `apiKey` 为空 → 抛 `IllegalStateException`，**应用启动失败**。理由：不给"上线后按钮静默 500"的机会，让部署方在**发布阶段**就发现漏配。两条例外：`enabled=false` 时**不校验**（此时生成端点已返回 503，本身就是明确的 loud 失败）；`provider=mock` 也**不要求 key**（mock 的意义正是"没 key 也能把接口与校对流程跑通"，但它只用于联调、不能上线，故默认**绝不**是 mock）。

**⚠️ `OpenAiCompatibleTranslationProvider` 并非完全由 properties 驱动——它另有硬编码常量**（读码结论，非猜测）：
- `DEFAULT_INITIAL_BACKOFF_MS = 500`：指数退避的首次等待（退避序列 500 / 1000 / 2000 …ms，`initialBackoffMs * 2^(attempt-1)`）。**包级构造器**允许测试把退避基数调到 ~0ms（避免"验证重试"的测试真的睡 500ms×n），生产路径固定走 500。
- `temperature = 0.2`、`response_format = {"type":"json_object"}`：**硬编码在请求体里，无对应配置项**。
- `SYSTEM_PROMPT`：硬编码系统提示词（"工业家具五金翻译、保留数字/型号/单位/品牌名、只返回 JSON"）。
- 上游错误体截断阈值 `500` 字符（`extractUpstreamMessage`，取不到 `error.message` 时退回响应体原文并截断）。
- `NAME = "openai-compatible"`（provider 标识，写入用量与 `operation_logs`）。
- HTTP 客户端用 **JDK 11+ `java.net.http.HttpClient`**（`JdkClientHttpRequestFactory`）而非老的 `SimpleClientHttpRequestFactory`——后者对 **401 响应体会丢**（实测同一桩服务：429 的 `error.message` 能读到、401 却读成空串），而需求要求"401/429 的 message 原样透出"。**连接超时与读取超时都取自 `properties.timeoutMs`**（`Math.max(1L, timeoutMs)`）——这一项**是** properties 驱动的。
- 重试判据（读码）：`ResourceAccessException`（连接失败/读超时）与 **5xx** → 可重试（退避后重试至多 `maxRetries` 次）；**4xx（401/429/参数错误）立即抛出不重试**（重试无意义、还会加重限流），并把上游 `error.message` 原样透出。

### 5.5 Entity 实体层与数据库设计

所有实体使用 Lombok `@Data + @NoArgsConstructor + @AllArgsConstructor`，标注 `@Entity @Table`，多数在 `@PrePersist/@PreUpdate` 维护时间戳。共 **27 个实体**对应 **27 张业务表，一一对应**。增长账：`V1` 基线 **12 张** → `V7` 加 **4 张** `*_translations` = **16** → `V13` 加 **8 张**类目/风格系列/表面处理字典及其译文表 = **24** → `V14` 加 **3 张**关系表（`product_materials` / `product_finishes` / `product_variants`，并复活 `product_images`）= **27**。（旧稿"实体 15 / 表 16、差的 `product_images` 是无实体死表、全仓 0 处引用"已**完全不成立**——`product_images` 已在 `V14` 复活并补上 `ProductImage` 实体。）⚠️ **九张 `*_translations` 翻译实体（`V7` 四张 + `V13` 五张）都只持 `@ManyToOne` 父实体、父级不加 `@OneToMany` 集合**——本仓库列表/详情查询都挂 `@EntityGraph` + 分页，把翻译做成父级集合并在分页查询里 fetch，Hibernate 会打印 `firstResult/maxResults specified with collection fetch; applying in memory` 并**退化成内存分页**（产品量一大就静默出错）；故译文由服务层按 `findBy*IdIn(本页 ids)` 批量装载后传入 DTO 的 `fromEntity`。

| 实体 | 表名 | 业务领域 | 关键字段 |
|---|---|---|---|
| **User** | users | 用户/认证 | id, email(unique), password, name, phone, company, country, position, sourceChannel, role(USER/ADMIN), enabled, createdAt/updatedAt。**实现 UserDetails**，`getAuthorities()` 返回 `ROLE_<role>` |
| **Product** | products | 产品主数据 | companyCode(unique), installationMethod, material, seriesId(ManyToOne→Series, LAZY), **shtModel(50, 尚宏堂双型号)**, **category(ManyToOne→ProductCategory, LAZY)**, **style(ManyToOne→ProductStyle, LAZY)**, subtype, status, creator, remark, **needsReview(NOT NULL, 默认 false)**, imagePath, **imagePaths(JSON 列存多图)**、version(乐观锁)。⚠️ **V8 起 `name_cn`/`name_en` 两列已删除**——名称在 `product_translations`。⚠️ **`V14` 有意保留旧列 `material`(String) / `imagePath` / `imagePaths`(JSON) 尚未删除**（回滚窗口），勿写成"已取代/已删除" |
| **ProductCategory** | product_categories | 产品类目字典 | code(unique, 50), sortOrder, version |
| **ProductCategoryTranslation** | product_category_translations | 类目多语言 | category(ManyToOne→ProductCategory), lang, name, reviewStatus, createdAt/updatedAt；UK `(category_id, lang)` |
| **ProductStyle** | product_styles | 风格系列字典 | code(unique, 50), sortOrder, version |
| **ProductStyleTranslation** | product_styles_translations | 风格系列多语言 | style(ManyToOne→ProductStyle), lang, name, description(500), styleKeywords(255), targetCustomers(255), pricePositioning(100), designFeatures(500), reviewStatus；UK `(style_id, lang)` |
| **SurfaceFinish** | surface_finishes | 表面处理/颜色字典 | code(unique, 50), sortOrder, version |
| **SurfaceFinishTranslation** | surface_finish_translations | 表面处理多语言 | finish(ManyToOne→SurfaceFinish), lang, name, reviewStatus；UK `(finish_id, lang)` |
| **MaterialTranslation** | material_translations | 材质多语言 | material(ManyToOne→Material), lang, name, reviewStatus；UK `(material_id, lang)` |
| **InstallationMethodTranslation** | installation_method_translations | 安装方式多语言 | method(ManyToOne→InstallationMethod), lang, name, reviewStatus；UK `(installation_method_id, lang)` |
| **ProductVariant** | product_variants | 产品规格变体 | product(ManyToOne), variantCode(80), sizeText(200), lengthMm/widthMm/heightMm/thicknessMm(10,2), installMethodCode(50), isDefault, needsReview, sortOrder, version, createdAt/updatedAt；UK `(product_id, size_text)` |
| **ProductImage** | product_images | 产品图片 | product(ManyToOne, NOT NULL), variant(ManyToOne, 可空), imagePath(NOT NULL, 500), altText(200), sortOrder, isCover(NOT NULL, 默认 false), sourceRow, createdAt |
| **ProductMaterial** | product_materials | 产品↔材质 M2M | product(ManyToOne), material(ManyToOne), sortOrder, sourceToken(100)；UK `(product_id, material_id)` |
| **ProductFinish** | product_finishes | 产品↔表面处理 M2M | product(ManyToOne), finish(ManyToOne→SurfaceFinish), sortOrder, sourceToken(100)；UK `(product_id, finish_id)` |
| **Series** | series | 产品系列字典 | **slug(unique, NOT NULL)**、version。⚠️ **V9 起 `name`/`name_en`/`description` 三列已删除**、唯一键由 `name` 迁到 `slug`——名称/描述在 `series_translations` |
| **Material** | materials | 材质字典 | code(unique, ZA/SS/AL/BR/PL/WO), name |
| **InstallationMethod** | installation_methods | 安装方式字典 | code(unique, LM/LQ/ZA/LJ/LT/WL), name |
| **CaseEntity** | case_projects | 案例展示 | sector, image, status(PUBLISHED/DRAFT), sortOrder、version。⚠️ **V11 起 `title`/`title_en`/`description`/`description_en` 四列已删除**——标题/描述在 `case_translations` |
| **NewsEntity** | news_articles | 新闻动态 | category, image, status, featured, sortOrder, publishedAt、version。⚠️ **V10 起 `title`/`title_en`/`summary`/`summary_en`/`content`/`content_en` 六列已删除**——标题/摘要/正文在 `news_translations` |
| **ProductTranslation** | product_translations | 产品多语言内容 | id, product(ManyToOne→Product, LAZY)、lang、name(NOT NULL, 200)、description(TEXT 可空)、reviewStatus、createdAt/updatedAt |
| **SeriesTranslation** | series_translations | 系列多语言内容 | series(ManyToOne→Series, LAZY)、lang、name(NOT NULL, 100)、description(varchar(500) 可空)、reviewStatus、createdAt/updatedAt |
| **NewsTranslation** | news_translations | 新闻多语言内容 | news(ManyToOne→NewsEntity, LAZY)、lang、title(NOT NULL, 200)、summary(TEXT)、content(TEXT)、reviewStatus、createdAt/updatedAt |
| **CaseTranslation** | case_translations | 案例多语言内容 | caseEntity(ManyToOne→CaseEntity, LAZY)、lang、title(NOT NULL, 200)、description(TEXT)、reviewStatus、createdAt/updatedAt |
| **Contact** | contacts | 联系表单 | name, email, phone, company, subject, message, status(PENDING/REPLIED/CLOSED), adminReply。`@CreationTimestamp/@UpdateTimestamp` |
| **FileRecord** | files | 文件元数据 | originalName, fileName, fileUrl, filePath, fileType, businessType, businessId, fileSize, suffix, uploaderId/uploaderName |
| **OperationLog** | operation_logs | 审计日志 | operatorId, operatorName, action(CREATE/UPDATE/DELETE/LOGIN/...), targetType, targetId, targetName, detail, ip |
| **SystemSetting** | system_settings | 系统配置 (KV) | settingKey(unique), settingValue, settingType(STRING/NUMBER/BOOLEAN), settingGroup(SITE/UPLOAD/SECURITY), label, description |

**表级索引**（Flyway 迁移显式声明；旧稿写的 `schema.sql` 已删除）：
- `users`：email UNIQUE 自带索引
- `products`：company_code UNIQUE、material 索引、status 索引、series_id 外键索引
- `files`：business_type / business_id / uploader_id 索引
- `operation_logs`：operator_id / action / target_type / created_at 索引
- `system_settings`：setting_key UNIQUE
- `materials / installation_methods`：code UNIQUE 自带索引
- `series`：`slug` UNIQUE（V9 起；旧 `name` 唯一索引已删）
- `product_categories` / `product_styles` / `surface_finishes`：`code` UNIQUE 自带索引
- `product_variants`：UK `(product_id, size_text)`
- `product_materials`：UK `(product_id, material_id)`
- `product_finishes`：UK `(product_id, finish_id)`
- 九张 `*_translations`：`(父实体_id, lang)` UNIQUE + `review_status` 索引（`idx_*_review`，支撑"待校对清单"）

#### 5.5.1 多语言翻译表（B11 / OP-69）

四张 `*_translations` 表在 **V7** 一次建好（`V7__create_translation_tables.sql`），由 **V8~V11** 分别把 products / series / news_articles / case_projects 的存量中英内容搬进去、标 `reviewed`、再删各自的旧双语列。**为什么拆成 V7（建表）+ V8~V11（四实体各自搬迁）而不是一条大迁移**：搬迁是**破坏性**的（`DROP COLUMN`，MySQL DDL 隐式提交、无法整体回滚），拆开便于逐个验证、逐个回滚、降低线上风险。⚠️ **2026-10-04 补**：`V13` 按同一范式又加了 **5 张**（`product_category_translations` / `product_styles_translations` / `surface_finish_translations` / `material_translations` / `installation_method_translations`），故全仓现为 **9 张**。

**公共列**（各翻译表一致）：

| 列 | 定义 | 口径 |
|---|---|---|
| `id` | bigint AUTO_INCREMENT 主键 | — |
| `<实体>_id` | bigint NOT NULL，外键 → 父表 id | `ON DELETE CASCADE`（**DDL**）；但服务层仍**显式删除**翻译行——测试用 `ddl-auto=create-drop` 不生成 CASCADE，显式删除才能保证 prod/test 行为一致 |
| `lang` | varchar(10) NOT NULL | 只认 `SupportedLangs` 的 10 个 2 字母码；非白名单写入 → 400（否则落成"永远读不到"的静默死数据） |
| `review_status` | varchar(20) NOT NULL DEFAULT `'draft'` | 取值**只有小写** `draft` / `reviewed`（见 §5.5.2） |
| `created_at` / `updated_at` | datetime | `@PrePersist` / `@PreUpdate` 维护 |

**字段集与宽度**（各实体不同，宽度对齐被删的旧列）：product=`name`(200)+`description`(text)；series=`name`(100)+`description`(varchar 500)；news=`title`(200)+`summary`(text)+`content`(text)；case=`title`(200)+`description`(text)。**名称/标题 NOT NULL、描述/摘要/正文可空**——"存在一行 = 该语言有标题"保证 `<h1>` 不为空；空描述是合法状态。

**唯一键**：`(父实体_id, lang)` UNIQUE（一实体一语言一行；最左列即充当外键索引）。

**迁移里两个易踩的坑**（V8~V11 各自在文件头注明）：
- **en 行"有值才插"**：旧 `*_en` 列可空，而 `*_translations.title/name` 是 NOT NULL——某条英文为空还硬插 `title=NULL` 会被列约束直接拒绝、**整个迁移失败**。故用 `WHERE title_en <> ''` 跳过；英文缺失时前台走回退链（`en→zh`），与迁移前 `en || zh` 的行为一致。
- **`news`/`case` 的"英文有正文但无标题"会静默丢内容**：V10/V11 文件头各有一段**数据丢失风险预检 SQL**（`title_en` 为空、但 `summary_en`/`content_en`/`description_en` 有值 → 停下人工处理）。products 的 `name_cn`/`name_en` 都是 NOT NULL，无需 WHERE。

**series 迁移最险**（V9）：`series.name` 不只是显示名——它同时是①唯一键、②`DictResponse.name` 必需字段、③`ProductResponse.seriesName` 的反规范化来源、④旧链接回退键、⑤`?series=` 筛选键。删它必须一次把五个角色都迁走：① 回填 `slug`（`CONCAT('series-', id)` 兜底）→ ② `slug` 升为 `NOT NULL` → ③ 搬迁 zh（必建）+ en（有值才建）→ ④ `DROP INDEX \`name\``（V1 里这个索引名就叫 `name`，**不是** `uk_series_name`）+ 删三列。

#### 5.5.2 校对状态 `review_status`（取值 / 默认 / 流转）

- **取值只有小写 `draft` / `reviewed`**（枚举 `ReviewStatus`，用 `JpaConverter` 在枚举与小写字符串间转换——**不能**用 `@Enumerated(STRING)`，那会把枚举名 `DRAFT`/`REVIEWED` 大写写库，与 DDL 默认值 / 迁移数据不符）。
- **字段名必须叫 `review_status`，不能叫 `status`**：`news_articles.status` / `case_projects.status` 已是"发布状态"，两者语义不同（发布 vs 校对），命名不区分会让同一实体出现两个含义不同的 status，且没有编译期保护。
- **默认 `draft`**（DDL `DEFAULT 'draft'` + 实体 Java 初值）："未显式声明"即不可见，是最安全的默认。
- **核心不变量：公开读只返回 `reviewed`，`draft`（机翻待校对）对前台视同不存在**（前端走回退链）。
- **流转**：迁移搬入的 zh/en → `reviewed`；后台**创建**/手写新增的语言 → `reviewed`（人工内容）；后台**更新已存在**的语言 → **保持原状态**（编辑内容**不**改校对状态——避免"改个错别字就把已校对打成待校对、前台语言瞬间消失"）；**机翻生成** → `draft`，且**只碰"缺失或 draft"的语言、绝不覆盖 `reviewed`**；显式**校对/撤销**动作 → `reviewed`/`draft`（可撤销、可审计）。

### 5.6 Repository 数据访问层

共 **27 个 Repository**（18 主表 + 9 个 `*TranslationRepository`）。

- **实现方式**：Spring Data JPA，全部为接口，继承 `JpaRepository<T, Long>`，标注 `@Repository`，无任何实现类，依赖运行时代理。
- **方法命名约定查询**：`findByEmail`、`existsByCompanyCode`、`findByStatusOrderBySortOrderAscCreatedAtDesc`。
- **自定义 JPQL**：
  - `ProductRepository.searchByKeyword` / `searchByKeywordIncludingDrafts`：关键字搜索的**两条口径**（见 §5.6.1）。
  - `ProductRepository.searchByFilters` / `searchByFiltersIncludingDrafts`：**B10 / OP-68 新增**，组合查询（关键字 + 材质 + 系列）的**两条口径**；与上面两条**同构**——两条 JPQL **逐字相同、只差 EXISTS 里 `reviewStatus = REVIEWED` 一行**（见 §5.6.1）。
  - `SeriesRepository.findBySlugOrTranslationName`：旧链接兼容（`slug` **或**任一语言的**已校对**译文名精确匹配，见 §5.6.3）。
  - `OperationLogRepository.findByFilters`：`:action IS NULL OR o.action = :action` 可选过滤。
  - `FileRepository.findByUploaderId`：自定义排序查询。
- **翻译仓储**：九个 `*TranslationRepository` 提供 `findBy*Id(单个)` / `findBy*IdIn(批量，避免 N+1)` / `deleteBy*Id`。**批量装载**是本仓库消除列表页 N+1 的关键（服务层按本页 ids 一次查回、按父 id 分组）。

#### 5.6.1 产品搜索的两条口径（公开 reviewed-only / 管理端含 draft）

**同一套关键字搜索被三种消费方共用，而公开与管理端的口径恰好相反，故必须拆成两条**：

| 口径 | Repository 方法 | 调用点 | 命中 `draft` 译文？ |
|---|---|---|---|
| **公开** | `ProductRepository.searchByKeyword` | `GET /api/products?search=`、`GET /api/products/search` | **否**（EXISTS 子查询里带 `reviewStatus = REVIEWED`） |
| **管理/运营** | `ProductRepository.searchByKeywordIncludingDrafts` | `GET /api/products/admin/list?search=`、`GET /api/products/export`（CSV，ADMIN） | **是**（同一条查询**只删掉那一行** reviewStatus 条件） |
| **公开（组合）** | `ProductRepository.searchByFilters` | `GET /api/products`（`search` + `category` + `seriesId` 里 **≥2 个**同时给时，B10 / OP-68） | **否**（同款 EXISTS 条件） |
| **管理/运营（组合）** | `ProductRepository.searchByFiltersIncludingDrafts` | `GET /api/products/admin/list`（同上组合） | **是**（同款，只删那一行） |

- **由 `common/ProductSearchScope` 枚举（`PUBLIC`/`ADMIN`）在 `ProductService.searchProducts(keyword, pageable, scope)` 上表态**，调用点**显式传** scope。**为什么用枚举而不是裸 boolean**：`searchProducts(kw, pageable, true)` 从签名看不出 `true` 是"含草稿"还是别的含义；枚举强制调用点显式表态，且日后新增范围时编译期就能找出所有调用点。
- **单维度 vs 组合：由控制器按"给了几个维度"分流（B10 / OP-68）**：`ProductController.queryProducts` 数 `hasSearch` / `hasCategory`（`category` 非空且非 `all`）/ `hasSeries`，**≥2 走组合重载** `searchProducts(keyword, material, seriesId, pageable, scope)`、**恰好 1 个走原有专用查询**（`searchProducts` / `getProductsByMaterial` / `getProductsBySeriesId`）、0 个走 `getAllProducts`。**为什么单维度不统一走组合重载**：单维度路径已被既有测试与 OP-71 的验证覆盖，改走组合会把"零行为变化"变成一次无谓的回归面。
- **为什么必须拆（管理端要含 draft）**：运营的复核流程是"机翻生成 draft → **在后台按译名搜到它** → 校对"。若管理端也只命中 reviewed，运营用 draft 译名**搜不到刚生成的产品**，这个功能就把自己的复核流程堵死；CSV 导出的"导出 → 线下校对"同理。
- **为什么公开端绝不能含 draft**：否则访客能用**只存在于草稿里**的词搜出产品，`draft` 变成公开结果集的**"存在性探针"**（这是本批修过的一个回归：EXISTS 子查询曾漏了 reviewStatus 条件）。
- ⚠️ **两条查询的差异必须仅此一行**（两条 javadoc 互相指认）——否则"拆分"会悄悄引入第二个变量，日后改一条忘另一条，正是要避免的漂移。
- ⚠️ **`ProductSearchScope` 不承担鉴权**：谁能调管理端端点由 `SecurityConfig` 决定（`/api/products/admin/**` 需 ADMIN）。把"查到什么"与"谁可以查"混为一谈，会让"公开端点误传 `ADMIN`"退化成一个**静默的越权泄漏**——故每个调用点都必须按端点公开性显式写出 scope。

#### 5.6.2 LIKE 转义符是 `!`（不是反斜杠）

- `common/LikePattern.escape()` 把用户输入里的 `%` / `_` / 转义符本身转义成字面量（防 `%%%` 全表扫描放大）；各仓储 JPQL 写 `... LIKE CONCAT('%', :keyword, '%') ESCAPE '!'`。
- **为什么不能用反斜杠**：Hibernate 6 把 JPQL 字符串字面量 `'\'` 渲染成 SQL 的 `'\\'`（**两个字符**）。MySQL 恰好把它读作一个反斜杠，看起来"对"；但 **H2 不处理字符串字面量里的反斜杠**，读到的是两个字符，直接报 `Error in LIKE ESCAPE: "\\"`（SQLState 22025）——于是整个搜索查询在 H2 上**根本跑不起来**，任何"真库搜索"测试（含本项目全部测试套件）都无法编写。换成在两个方言里都没有特殊含义的 `'!'`：语义完全不变，MySQL 与 H2 都能跑。
- `LikePattern` 此前在 `FileService` / `ProductService` 各有一份私有副本；用户列表搜索引入第三处时收敛到 `common/`——三份副本各自演化的话，某一处漏掉转义符就会静默产生错误匹配。

#### 5.6.3 系列旧链接兼容（V9 起）

`SeriesRepository.findBySlugOrTranslationName` 按 `slug` 精确匹配，**或**按任一语言的**已校对**译文名精确匹配。**为什么**：V2 之前的历史外链 / 收藏用中文名当键（`/series/1条形`、`/products?series=1条形`）；`name` 列删除后中文名还在 `series_translations.zh.name`，故把"任一语言译文名"也纳入匹配（顺带让 `/series/One-Bar` 这类英文名键可用）。**只匹配 `reviewed`**：与公开读面（`/api/series` 只回 reviewed）同口径——draft 对前台视同不存在，不应成为可解析的键。不做大小写归一 / 模糊匹配（错链接靠 404 暴露）。

- **常用派生查询方法速览**（合并自旧版维基 §4.6，与上文互补）：
  - `ProductRepository`：`findByCompanyCode` / `existsByCompanyCode` / `findByStatus` / `findByMaterial` / `findBySeriesId`（`findBySeriesId` 有单参与分页两个重载）
  - `SeriesRepository`：`findBySlug` / `existsBySlug` / `existsBySlugAndIdNot` / `findBySlugOrTranslationName`。⚠️ **V9 起 `findByName`/`existsByName` 已删除**——`series.name` 列不存在了，唯一性是 `slug` 的职责
  - `FileRepository`：`findByBusinessType` / `findByBusinessTypeAndBusinessId`（支持分页）
  - `SystemSettingRepository`：`findBySettingGroup`
  - `CaseRepository`：`findByStatusOrderBySortOrderAscCreatedAtDesc`（前台公开列表）、`findByIdAndStatus`（公开单条，草稿/不存在一律 404）
  - `NewsRepository`：`findByStatusOrderBySortOrderAscPublishedAtDescCreatedAtDesc`（前台公开列表，比案例多一个 `publishedAt`）、`findByIdAndStatus`（同案例）、`findAllByOrderBySortOrderAscCreatedAtDesc`（后台列表）
  - ⚠️ **可见性过滤写进派生查询名**（`findByIdAndStatus`）而不是 `findById` 取回来再判：后者会多出一条「忘了判」的路径，详情接口漏判就等于把草稿正文公开出去

#### 5.6.4 排序必须带唯一兜底键 `id`（分页稳定性的前提）

`common/StableSort` 是**全仓排序构造的唯一实现点**：`StableSort.by(field, direction)` = 业务键在前 + **追加唯一兜底键 `id`**（方向随主键，`asc`→`id asc`、`desc`→`id desc`）；`StableSort.descending(field)` 是最常用形态。`ProductController#stableSort(sortBy, sortDir)` 是产品侧的一层**白名单包装**（非法 `sortBy` 回退 `createdAt`），内部委派给 `StableSort`。

- **为什么非加不可**：只按业务键排序时，**并列记录的相对顺序由数据库执行计划决定**。真实库中 `createdAt` 大量并列（实测 15 条公开产品里 **10 条 `createdAt` 完全相同**），同一份数据 `size=500` 与 `size=12` 的并列顺序**不一致** → **页边界漂移** → 同一条被两页都返回（重复）、另一条一页都不返回（漏行）。实测（修复前）：`page=0` 返 `[19,18,17,7,8,9,10,11,12,13,14,15]`、`page=1` 返 `[14,6,5]` → 并集 **14/15**、id 14 重复、**id 16 一页都没有**（它是正常公开产品）。加 `id` 后并列部分有确定全序 → 任意页大小下"第 k 条"唯一确定。修复后同库实测：并集 **15/15**、重复 `[]`、漏行 `[]`。
- **为什么是 `id`**：主键，**唯一且单调**。`companyCode` 有唯一约束（本就不会并列），`createdAt` / `updatedAt` 都没有。
- ⚠️ **别用"并列概率低"当理由**（一条被本批纠正的错误知识）：`AuthService#getAllUsers` 的 javadoc 原写"`createdAt` 由 `@PrePersist` 写入，同一微秒内创建的并列概率可忽略"。判据是 **DDL**——`users.created_at` 与 `files.created_at` 都是**秒级** `datetime`（不是 `datetime(6)`），同秒批量写入即并列；而且顺序是否确定只取决于**有没有唯一兜底键**，与并列概率无关。该注释已改写。
- **覆盖面（全仓 11 处 `PageRequest.of`）**：公开产品列表（`GET /api/products`）、管理端产品列表（`GET /api/products/admin/list`）、三个遗留公开产品端点（`GET /api/products/search`、`/material/{material}`、`/status/{status}`）、管理端用户列表（`AuthService#getAllUsers`）、案例列表（`CaseService#getAll`）、联系表单列表（`ContactService#getAllContacts` 与 `#getContactsByStatus`）、文件库（`FileService#listAllFiles`）、新闻列表（`NewsService#getAll`）、操作日志（`OperationLogService#getLogs`）——**全部**经 `StableSort`，"排序永远带兜底键"只有一处实现。
- ⚠️ **产品侧的排序必须内联在 `PageRequest.of` 里**（`ProductController#queryProducts`）：口径守卫按**字面**扫描第三个实参，先赋给局部变量（`Sort sort = stableSort(...)`）就扫不出来、守卫会静默失效。
- ⚠️ **缺陷溯源**：这是 `/products` 从"客户端拉 `size=500` 全量再筛选"改成服务端分页时**引入**的回归——全量拉取没有页边界，所以此前**不可观测**。反过来说，"把客户端分页搬进服务端"这件事本身就会把一个潜伏的排序缺陷变成用户可见症状。管理端 6 处**本批之前就一直是分页的**（非本批引入），页边界同样会漂，本批一并收口。
- ⚠️ **扫到但不改**：`ContactService#getAllContactsForExport` 也按 `createdAt` 倒序，但**不分页**（整表导出）→ 无页边界，不构成此缺陷。若日后给它加分页，须同批改走 `StableSort`。
- **守卫四条（各管一层，缺一不可）**：
  - `common/StableSortTest`（4 例）——**确定性**断言 `Sort` 形状：恰 2 个 order、兜底键 `id` 在**最后**、方向随主键、按 `id` 排序时不重复追加；另有一条单独钉住 `TIE_BREAKER == "id"` 字面值（改成非唯一列时其余断言仍会过，只有这条会红）。
  - `common/PaginationSortConventionTest`（1 例）——**源码口径守卫**：扫 `src/main/java` 全部 `PageRequest.of(...)`，要求恰 3 个实参、且第三个实参字面来自 `StableSort.` / `stableSort(`。含**注释剥离**（否则 `QueryGuard` javadoc 里的示例会被误报成违规）、括号配对，以及"扫到的调用点少于 **11** 处即判失败"的**防空转**断言。
  - `controller/ProductControllerSortTest`（4 例）——**反射**断言私有 `stableSort` 的白名单行为：非法字段回退 `createdAt` 后**仍带** `id`。
  - `config/ProductPaginationStabilityIntegrationTest`（1 例）——真实容器（`RANDOM_PORT` + `TestRestTemplate`），种 7 条 `createdAt` **全并列**的产品、`size=3` 翻 3 页，断言并集恰 7 条且无重复、顺序 == id 降序。
  - **为什么必须有不碰数据库的那几条**：缺陷依赖执行计划，单靠端到端断言存在"恰好稳定"的假绿风险。
- **变异验红（四处，均实测）**：① 删掉 `StableSort` 的兜底键 → `StableSortTest` 2 例红；② 把 `ProductController#queryProducts` 改回"先赋局部变量" → `PaginationSortConventionTest` 精确红并报出 `ProductController.java:NNN → sort`；③ 删掉 `ProductController#stableSort` 的兜底键 → `ProductControllerSortTest` 4/4 红、`ProductPaginationStabilityIntegrationTest` 也稳定红（复跑 3 次 3/3）；④ 把 `SecurityConfig` 的 `/api/files/**` 两行顺序改回去 → `FileAdminListAuthorizationIntegrationTest#nonAdminIsForbidden` 精确红（另 3 条仍绿）。**后两次都验证了"只红在目标用例上"**，说明守卫有判别力，不是"一改就全红"。
- ⚠️ **一条既有测试被本批改红（正常，是它的断言过时了）**：`AuthServiceTest#getAllUsers_returnsPage` 原本断言 `Sort.by("createdAt").descending()`——那正是本条要消灭的缺陷口径，已改为断言 `Sort.by(DESC, "createdAt", "id")`。`CaseServiceTest` / `NewsServiceTest` 用的是"含 `createdAt` DESC"的宽松断言，天然不受影响。
- ⚠️ **端到端守卫的断言口径**：H2 对**全并列**行的顺序**本身不稳定**（变异复跑时每次重复的 id 都不同），所以断言必须落在"并集大小 + 去重 + 顺序 == id 降序"上——**不要**把断言写成"复现某个特定的重复/漏行图案"，那会把一个不稳定的中间态固化成期望值。

### 5.7 DTO 数据传输对象

- **request/**（共 **21** 个，带 `@Valid` 校验）：`LoginRequest`、`RegisterRequest`、`ProductCreateRequest`、`ProductUpdateRequest`、`NewsRequest`、`CaseRequest`、`ContactCreateRequest`、`ContactReplyRequest`、`UserRoleRequest`、`UserStatusRequest`、`SettingsUpdateRequest`、`AdminResetPasswordRequest`、`DictCreateRequest`/`DictUpdateRequest`（材质/安装方式通用）、`SeriesCreateRequest`/`SeriesUpdateRequest`（V9 起 series 拆出，含**必填 `slug`** + `translations`）、四个 `*TranslationRequest`（`Product`/`Series`/`News`/`Case`，各实体的单语言请求条目）、`TranslationReviewRequest`（`{approved}`）。
- **response/**（共 **19** 个）：`ApiResponse<T>`(统一包装 success/message/description/data/timestamp/path)、`UserResponse`、`LoginResponse`(accessToken+user)、`ProductResponse`、`SeriesResponse`（series 从 `DictResponse` 拆出）、`DictResponse`（瘦身为材质/安装方式）、`NewsResponse`、`CaseResponse`、`ContactResponse`、`FileResponse`、`DownloadUrlResponse`(预签名 GET URL，供下载)、`BatchUploadResponse`、`OperationLogResponse`、`SettingsResponse`、四个 `*TranslationResponse`（各实体的单语言条目）、`TranslationGenerationResponse`（机翻生成结果：`generated`/`skippedReviewed`/`failed`/`usage`）。（原第 14 个 `PresignedUrlResponse` 随直传链路于 2026-09-20 删除）

> **四实体响应的 `translations` 形状**：`ProductResponse.translations`（值 `ProductTranslationResponse{name, description?, reviewStatus}`）、`SeriesResponse.translations`（`SeriesTranslationResponse{name, description?, reviewStatus}`）、`NewsResponse.translations`（`NewsTranslationResponse{title, summary?, content?, reviewStatus}`）、`CaseResponse.translations`（`CaseTranslationResponse{title, description?, reviewStatus}`）。**恒为对象**（无译文时 `{}`，不是 null）；**只含真实存在**的语言行（未翻译的语言不出现键 → 前端走回退链）。`ProductResponse` 另有 `seriesTranslations`（反规范化的系列译文，值同 `SeriesTranslationResponse`）。**`name`/`title` NOT NULL、描述类可空**——可空性口径见 §7。
>
> **`DictResponse` 已瘦身**（V9）：`{id, code, name, version}`，`code` 由可空改**必需**，删掉恒为 null 的 `nameEn/slug/description`——series 拆到 `SeriesResponse` 后它只服务材质/安装方式。**为什么要拆**：series 的字段集（slug + 多语言译文）与材质/安装方式（code + 单值名）已不同，硬塞进同一个响应会让每个字段都变成"这个字典有、那个字典没有"的可空字段，正是要消灭的双源/空壳形态。

> ⚠️ **更新类请求必须带 `version`**（V6 起的乐观锁）：缺失或与库中不一致一律 409。契约里它被标成**可选**（springdoc 的 `required` 只来自 Jakarta 校验注解），所以前端用 `Contract<…>` 把它显式加回必填——见 §7。

> 前端 `lib/api.ts` 中的 `ApiResponse<T>` 是简化版，仅 `success/message/data?` 三字段（见 §6.4）。

### 5.8 异常处理与错误码

#### GlobalExceptionHandler (`@RestControllerAdvice`)
统一异常 → `ApiResponse` 转换：

| 异常 | HTTP | ErrorCode |
|---|---|---|
| `ResourceNotFoundException` | 404 | NOT_FOUND |
| `NoResourceFoundException` / `NoHandlerFoundException` | 404 | NOT_FOUND（**未映射路径 / 找不到的静态资源**，OP-91。后者只是**兼容位**——本仓未开 `spring.mvc.throw-exception-if-no-handler-found`，当前不会被触发，一并登记只为将来开开关时不退化成 500） |
| `BusinessException` | 400 | BAD_REQUEST |
| `BadCredentialsException` | 401 | INVALID_CREDENTIALS |
| `DisabledException` | 403 | ACCOUNT_DISABLED |
| `AccessDeniedException` | 403 | ACCESS_DENIED |
| `MethodArgumentNotValidException` | 400 | VALIDATION_ERROR（字段级 errors map） |
| `ExpiredJwtException` | 401 | TOKEN_EXPIRED |
| `JwtException` | 401 | INVALID_TOKEN |
| `RateLimitException` | 429 | 含 `Retry-After` 响应头 |
| `OptimisticLockConflictException` | 409 | CONFLICT（乐观锁版本落后） |
| `ObjectOptimisticLockingFailureException` | 409 | CONFLICT（JPA 层并发冲突） |
| `HttpRequestMethodNotSupportedException` | 405 | METHOD_NOT_ALLOWED |
| `HttpMediaTypeNotSupportedException` | 415 | BAD_REQUEST（`UNSUPPORTED_MEDIA_TYPE`） |
| `HttpMediaTypeNotAcceptableException` | 406 | BAD_REQUEST（**内容协商失败**：客户端 `Accept` 与响应体类型不匹配，OP-92。本后端只提供 `application/json` 转换器——pom 里**没有** `jackson-dataformat-xml`。⚠️ **handler 里必须显式 `response.setContentType(MediaType.APPLICATION_JSON_VALUE)`**，这是本次修复的承重行：不设它，写这条 406 响应体时会**二次协商失败**（客户端只要 `application/xml`，我们只能写 JSON），异常逃出 DispatcherServlet 被容器转发到 `/error`，而 `/error` 落到 `anyRequest().authenticated()` → 客户端最终看到的是 **401 而不是 406**。设了它，`writeWithMessageConverters` 判 `isContentTypePreset=true`、**跳过协商**。`description` 自己写（「本接口只返回 application/json，请将请求头 Accept 改为 application/json 后重试」），理由与上面 413 同。回归测试 `MediaTypeNotAcceptableIntegrationTest`——**删掉那一行即红成 401**（变异已验） |
| `MaxUploadSizeExceededException` | 413 | BAD_REQUEST（**上传 / 请求体超限**。单文件超 `spring.servlet.multipart.max-file-size` 与总请求体超 `max-request-size` 走**同一个异常**，故一条 handler 覆盖两种触发面。复用 `BAD_REQUEST` 的 code 是**有意**的，与上面 415 同口径——HTTP 语义由状态码表达，新增枚举项会牵动契约快照与前端 10 个语言包）。**`description` 由 handler 自己写**（「文件过大，请压缩后重试」），**不能**沿用 `BAD_REQUEST.getZh()` 的"请求格式错误"——那会把用户引向"改格式"而不是"压文件"；理由见下面 ⚠️ 前端文案回退链） |
| `HttpMessageNotReadableException` | 400 | BAD_REQUEST（请求体读不出来 / JSON 坏了） |
| `MissingServletRequestParameterException` | 400 | BAD_REQUEST |
| `AuthenticationException`（兜底认证异常） | 401 | INVALID_CREDENTIALS |
| `DataIntegrityViolationException` | 400 | 「数据冲突，可能存在关联数据无法删除」 |
| `ConstraintViolationException` | 400 | VALIDATION_ERROR |
| `MethodArgumentTypeMismatchException` | 400 | BAD_REQUEST（路径/查询参数**类型**不对，OP-85） |
| `TranslationNotConfiguredException` | 503 | TRANSLATION_NOT_CONFIGURED（`translation.enabled=false`/未配 → 明确告知"没配"，**不是** 500、也**不是**假装成功的 200） |
| `TranslationProviderException` | 502 | TRANSLATION_UNAVAILABLE（上游 LLM 超时/5xx 重试后仍失败、或返回不可用输出；`description` **原样透出上游文案**，401/429 一眼可辨） |
| `TranslationInProgressException` | 409 | TRANSLATION_IN_PROGRESS（同一实体的 per-entity 在途生成锁，防并发重复调用烧 token） |
| `Exception`（兜底） | 500 | INTERNAL_ERROR |

> ⚠️ **凡是"请求形状不对"都必须 4xx，不能落 500**（OP-85）。实测过一整类漏网：路径变量 / 查询参数
> 类型转换失败（`/api/products/abc`、`?page=abc`）抛的 `MethodArgumentTypeMismatchException`
> 一度没有 handler → 落兜底分支变 500 + `log.error`，13 处参数都能被一串非数字打成 500。
> 代价是双重的：调用方被"服务器内部错误"误导；而 5xx 是错误率与告警的输入，任何人都能凭构造 URL
> 灌噪声、淹掉真实的 500。**新增 handler 后请顺手确认它没有被兜底分支抢走**——
> 回归测试 `RequestShapeIntegrationTest`（真实容器）就是为此，只测 handler 本身的话少写一条
> `@ExceptionHandler` 也照样绿。
>
> ⚠️ **同一模式的后续收口（2026-09-21，OP-91）**：又补了 `NoResourceFoundException` → **404** 与
> `MaxUploadSizeExceededException` → **413**。前者最隐蔽之处在于**只有已登录用户看得见**——不带 token 时
> `anyRequest().authenticated()` 在映射解析**之前**就拦成 401，带 token 才走到映射解析、才暴露 500，
> 于是"地址打错了"被当成"服务器故障"。两条都配了**反向断言**防止修过头：
> `NoResourceFoundIntegrationTest` 锁"**匿名仍 401**"（放行未映射路径 ≠ 放宽鉴权）+
> "已映射端点仍 200"（新 handler 没把正常路由吃掉）；`MaxUploadSizeIntegrationTest` 锁两种触发面。
> **两条都必须是真实容器**（`RANDOM_PORT`）——这是过滤器与异常解析器的装配顺序问题，MockMvc 会测出**假的绿**。
> **已实测确认的边界**：后端 `src/main/resources` 下**没有 `static/` 也没有 `templates/`**，即后端不服务任何
> 静态资源（连 `GET /` 都是 404），所以 `NoResourceFoundException` 接管"找不到的静态资源"**不存在**"本该 200 变 404"的
> 回归面；`GET /api/products/99999` 这类**已映射**路径的业务 404 仍走 `handleResourceNotFound`，
> `message` 是业务文案（`产品 not found with id: …`）而**不是** `NOT_FOUND`，两者刻意不同。
> ⚠️ **同一模式的第三次收口（2026-09-22，OP-92）**：补了 `HttpMediaTypeNotAcceptableException` → **406**。
> 它比前两条更绕——**异常会在"写错误响应体"时二次抛出**：协商失败抛异常 → 落兜底分支返回 500 响应体 →
> 写这个 500 时**又**协商失败 → 异常逃出 DispatcherServlet → 容器转发 `/error` → `/error` 无安全规则、
> 落到 `anyRequest().authenticated()` → 匿名请求被拦成 **401**。所以修法不是"加个 handler"，而是**绕开协商**
> （见上表 406 行的 `setContentType` 说明）。
> ⚠️ **`/error` 的匿名可达性刻意未改**（两个被否的方向）：① 自定义 `ErrorController`、② 让 `/error` 匿名可达——
> 二者都要动 `/error` 的鉴权链路，且都保证不了协商成功（`BasicErrorController` 自己也要协商）。
> 而且经排查**触发面已被封死**：控制器异常全部被本类接管（含兜底 `Exception`），过滤器层
> （`RequestIdFilter` / `PublicRateLimitFilter` / `JwtAuthenticationFilter`）**一个 `throw new` 都没有**、
> `JwtAuthenticationFilter` 连 `Exception` 都吞掉——`/error` 已基本无路可达。
> 兜底分支剩余可兜的"前提不存在"异常见 **OP-93**。
> 413 的用户可见文案见下一条。
>
> ⚠️ **前端文案回退链（决定 4xx 到底显示什么字，OP-94）**：`lib/api.ts#handleResponse`（约 352-366 行）
> 拿到非 2xx 响应后，先拿 `body.message`（即 ErrorCode 的**机器码**）去查 `auth.errors.*` 语言包；
> **查不到**就判定"未翻译"，**回退用 `body.description`**。而后端的 `description` 恒为 `ErrorCode.getZh()`
> ——**硬编码中文**。所以：**语言包里有没有那个键，直接决定非中文访客看到中文还是母语**。
> 实测口径：`i18n/locales/*.ts` 的 `auth.errors` 共 **15 个键**（13 个后端码 + `INVALID_RESPONSE` / 
> `REQUEST_FAILED` 两个前端自造码），而 `ErrorCode` 有 **23 项** → **10 项没有键**：
> `UNAUTHORIZED` / `ACCESS_DENIED` / `CONFLICT` / `VERSION_REQUIRED` / `TRANSLATION_*`×3 /
> `BAD_REQUEST` / `NOT_FOUND` / `METHOD_NOT_ALLOWED`。**这 10 项都会回退成后端中文。**
> **为什么现在不用管**：① 公开页对后端错误一律走 `notFound()`（Next 自己的本地化 404 页），
> 不把后端文案透给访客；② 登录 / 注册 / 联系表单用的都是有键的码；③ 后台 `app/admin/**`
> **完全不使用 i18n**（实测零 `useTranslation` 引用，纯中文硬编码）——所以缺口实际只落在中文后台内。
> ⚠️ **但 500 → 413 这类"语义修正"要留意副作用**：`INTERNAL_ERROR` **是有键的**（10 个语言包均在第 101 行），
> 所以修复前的 500 回的是**按访客语言本地化**过的「服务器内部错误」——**语义错、语言对**；
> 改成 413 后落到没键的 `BAD_REQUEST`，反而变硬编码中文。后台纯中文故无实际影响，
> 但**别把"500 改 4xx"当成纯收益**。
>
> **413 的处理方式（OP-94，2026-09-22）**：**没有**给 10 个语言包加键（后台不走 i18n，加了没有读者），
> 而是让 `handleMaxUploadSize` 直接写 `description`（`build(code, status, customMessage, customDescription, request)` 重载），
> `message` 保持 `BAD_REQUEST` 不变——**机器码不变，契约快照不受影响**。

#### 异常类（`exception/` 下 7 个文件）
- `BusinessException`：通用业务异常（仅 message）。
- `ResourceNotFoundException`：多种构造器，自动拼装 "xxx not found with ..."。
- `RateLimitException`：携带 `retryAfterSeconds`，转 429。
- `OptimisticLockConflictException`：乐观锁冲突（V6 起），转 409。
- `TranslationNotConfiguredException` / `TranslationProviderException` / `TranslationInProgressException`（B11 / T05 机翻子系统）：分别转 **503 / 502 / 409**，映射见上表。
- `GlobalExceptionHandler`：`@RestControllerAdvice` 总入口（严格说不是异常类，只是同目录）。
- ⚠️ 上表**顺序即匹配优先级**：`TranslationNotConfiguredException` 与 `TranslationProviderException` 都定义在 `translation/` 子包（不在 `exception/`），但 handler 都在本类里；`TranslationProviderException` 必须**排在兜底 `Exception` 之前**，否则上游失败会落成 500（回归测试 `TranslationGenerationIntegrationTest` 锁 503/502/409 三态）。

#### ErrorCode 枚举 (`common/ErrorCode.java`)
共 **23 项**错误码，集中维护中英文描述（`getZh()/getEn()`）+ 机器码（`getCode()` 返回 `name()`），覆盖五大类：
- **Authentication**：`INVALID_CREDENTIALS`、`ACCOUNT_DISABLED`、`UNAUTHORIZED`、`TOKEN_EXPIRED`、`INVALID_TOKEN`、`ACCESS_DENIED`
- **Business**：`EMAIL_ALREADY_EXISTS`、`CONFLICT`（乐观锁冲突）
- **Validation**：`VALIDATION_ERROR`、`VERSION_REQUIRED`、`EMAIL_REQUIRED`、`EMAIL_INVALID`、`PASSWORD_REQUIRED`、`PASSWORD_TOO_SHORT`、`NAME_REQUIRED`、`NAME_TOO_LONG`
- **Translation（机翻子系统，2026-09-21）**：`TRANSLATION_NOT_CONFIGURED`（503）、`TRANSLATION_UNAVAILABLE`（502）、`TRANSLATION_IN_PROGRESS`（409）
- **Generic**：`BAD_REQUEST`、`NOT_FOUND`、`METHOD_NOT_ALLOWED`、`INTERNAL_ERROR`

⚠️ 旧稿记 18 项，漏了 `UNAUTHORIZED` / `CONFLICT` / `VERSION_REQUIRED`（后两项是乐观锁那批加的）；机翻子系统再加 3 项 `TRANSLATION_*`，故现为 **23 项**。

### 5.9 工具类

#### JwtUtils (`util/JwtUtils.java`)
- jjwt 0.12.x API，HS256 签名。
- `generateTokenWithRole`：claims 中放 `role`。
- `extractUsername` / `extractExpiration` / `validateToken` / `getJwtExpiration`。

#### Csv (`util/Csv.java`)
- CSV 导出/转义的单一来源：`csvEscape` 处理逗号/引号/换行，并加 UTF-8 BOM（否则 Excel 打开中文乱码）。产品与联系表单的导出共用它。

#### FileMagicValidator (`util/FileMagicValidator.java`)
- 按**文件头魔数**校验真实类型，不只信扩展名（改后缀绕过白名单是最常见的上传绕过手法）。

#### AliOssUtil (`util/AliOssUtil.java`)
- 阿里云 OSS 客户端封装。
- **生命周期**：`@PostConstruct init()` 根据 `isConfigured()` 判断是否真建 OSSClient，未配置时进入 mock 模式（返回 `https://mock-oss.example.com/...`），开发零配置可跑；`@PreDestroy destroy()` 关闭客户端。
- **业务类型 → 存储路径映射**（静态 Map）：avatar→`images/avatar/`、products→`images/products/`、videos→`videos/products/`、document→`files/document/`、其他→`files/other/`。
- **核心方法**：`generateFileName`(UUID 去横线+原后缀)、`upload(MultipartFile,businessType)`/`upload(InputStream,businessType,fileName)`、`generatePresignedDownloadUrl(filePath,sensitive,expirationSeconds)`（**读**方向：敏感文档的限时下载链接，`FileService.getDownloadUrl` 唯一调用方）、`delete(filePath)`、`exists(filePath)`、`getFileSize(filePath)`（后两个还被 `OssReconciliationRunner` 的正向对账用）。⚠️ 原 `generatePresignedUrl`（**写**方向的直传 URL）已随直传链路于 2026-09-20 删除——**读**方向的预签名必须保留，它是私有桶文件的唯一入口。

### 5.10 认证与安全协作流程

```
1. POST /api/auth/login → AuthService.login
   ├─ LoginRateLimiter.checkAllowed(ip) 失败则抛 RateLimitException (429)
   ├─ AuthenticationManager.authenticate → DaoAuthenticationProvider
   │   └─ CustomUserDetailsService.loadUserByUsername(email) → UserRepository.findByEmail
   │       └─ BCrypt 密码校验
   ├─ 成功: JwtUtils.generateTokenWithRole → 清限流 → 写 OperationLog(LOGIN)
   │        → JwtAuthenticationFilter.setJwtCookie 写 httpOnly Cookie
   └─ 失败: LoginRateLimiter.recordFailure(ip) → 触发阈值锁定 15 分钟

2. 后续请求 (Authorization: Bearer <token> 或 Cookie: klearvoy_token=<token>)
   └─ JwtAuthenticationFilter
       ├─ 提取并校验 JWT → 设置 SecurityContextHolder
       ├─ 剩余有效期 < 半个生命周期 → 下发 X-New-Token (滑动续期)
       └─ SecurityFilterChain 按 URL 规则 + @PreAuthorize 决定放行

3. POST /api/auth/logout → 清 Cookie
```

### 5.11 测试结构

- **位置**：`src/test/java/com/klearvoy/` 下按层分目录：`config/`(23) / `service/`(12) / `controller/`(6) / `util/`(2) / `common/`(1) / `dto/request/`(1) / `exception/`(1) / `security/`(1) / `translation/`(4)。⚠️ 另有 1 个**共用支撑类** `config/AuthTestSupport.java`（造 token / 用户的工具，**不是测试类**，不计入上面这个数）。
- **规模**：**67 个测试类 / 526 用例**（2026-10-04 实测，`mvn -B test` 全绿 / 0 failures / 0 errors）。⚠️ `find src/test/java -name "*.java"` 会数出 **69** 个文件，多出来的是 **2** 个支撑类（`config/AuthTestSupport.java`、`config/CapturingStatementInspector.java`），**不是测试类**——两个数别混着报。⚠️ 旧稿记「5 个测试类」是文档生成时（2026-09-07）的状态，此后 OP-09 / OP-12 / OP-49 / OP-59 / OP-75 / OP-80 / OP-83 / OP-85 / OP-86 / OP-91 等项陆续补上，**不要照旧稿估工作量**。（2026-09-20 删掉直传链路时净减 19 个用例；**2026-09-21 B11 又加回一批**——4 个 `translation/` 单测 + `TranslationEndpointIntegrationTest`/`TranslationGenerationIntegrationTest` 两个真实容器类 + 公开/管理端搜索口径拆分；**2026-09-22 产品中心服务端化 +17**——`ProductQueryCombinationIntegrationTest`（真实容器 9 例）+ `ProductServiceTest` +5 + `DraftOnlyTranslationPublicListIntegrationTest`（真实容器 3 例）；**同日分页稳定性 +5**——`ProductControllerSortTest`（4 例，反射断言 `Sort` 形状）+ `ProductPaginationStabilityIntegrationTest`（1 例，真实容器）；**同日续批 +9**——`StableSortTest`（4 例，确定性断言 `Sort` 形状）+ `PaginationSortConventionTest`（1 例，**源码口径守卫**）+ `FileAdminListAuthorizationIntegrationTest`（4 例，真实容器授权接线，见 §5.6.4 与 §3 的 `SecurityConfig` 小节）。**测试数变化只反映"测了什么"，不等于覆盖变好或变差**。）
- **框架**：JUnit 5 (Jupiter) + Mockito (`@ExtendWith(MockitoExtension.class)`) + spring-boot-starter-test + spring-security-test。
- **两类测试，别混为一谈**：
  - **单元隔离**（`service/` `controller/` `util/` `security/` `common/` 的多数）：`@Mock + @InjectMocks`，不起 Spring 上下文；`@DisplayName` 中文用例描述；`MockMultipartFile` 模拟上传。
  - **真实容器**（**10 个类**标了 `@SpringBootTest(webEnvironment = RANDOM_PORT)` + `TestRestTemplate`）：`AuthErrorChainIntegrationTest`、`CorsPreflightIntegrationTest`、`PublicContentIntegrationTest`、`RequestShapeIntegrationTest`，以及 B11 新增的 `TranslationEndpointIntegrationTest`、`TranslationGenerationIntegrationTest`，OP-91 新增的 `NoResourceFoundIntegrationTest`、`MaxUploadSizeIntegrationTest`，和 **2026-09-22 产品中心服务端化新增的 `ProductQueryCombinationIntegrationTest`、`DraftOnlyTranslationPublicListIntegrationTest`**。（原第 5 个 `FileConfirmIntegrationTest` 随直传链路于 2026-09-20 删除）
- ⚠️ **过滤器顺序 / 安全链 / 异常处理器这几种缺陷，MockMvc 会测出"假的绿"**（它不装 Servlet 过滤器链）。所以上面那 8 个类刻意用真实容器——它们分别锁住了 OP-83（预检被鉴权规则抢先）、OP-85（请求形状不对落 500）、OP-09（公开单条只返 PUBLISHED）、B11（`reviewed` 过滤不泄漏 draft / 机翻 503·502·409 三态 / `/api/admin/translations/**` 未登录被拒）这几类只在真实链路上才暴露的问题。
- ⚠️ **测试用 H2，`flyway.enabled=false` + `ddl-auto=create-drop`**（**12 个类**通过 `@TestPropertySource` 声明）。**推论：Flyway 迁移脚本不在测试覆盖内**——改 `db/migration/*.sql` 必须人工复核，跑绿了也不代表迁移可用。
- **覆盖情况**：旧稿列的"覆盖盲区"（ProductService / CaseService / NewsService / ContactService / SystemSettingService 无测试）**已不成立**，现在这些服务都有对应 `*ServiceTest`。真正的盲区只剩：Flyway 迁移本身（V7~V11 的搬迁/删列 SQL 无自动测试）、`OssCleanupService` 的真实 OSS 交互（测的是打桩路径）、**机翻上游的真实 LLM 调用**（测试走 `MockTranslationProvider`，真实 `OpenAiCompatibleTranslationProvider` 的 HTTP 交互不被覆盖）、以及运维侧（systemd / Nginx / 证书）。

### 5.12 依赖关系总览

（本节合并自旧版维基 §6「依赖关系」，计数按 §1/§5.5/§5.6 修正为 **17 控制器 / 17 服务 / 27 仓库 / 27 实体**）

**后端分层依赖**：

```
Controller (17)
    │  依赖
    ▼
Service (17) ──── 依赖 ────► OperationLogService (日志横切)
    │                            ▲
    ▼                            │
Repository (27) ── JPA ──► Entity (27)
    │
    ▼
MySQL 8.x
```

> ⚠️ **B11 起 Controller 不直接碰 `*TranslationRepository`**：译文由 Service 按"本页 ids 批量装载"后注入 DTO（`findBy*IdIn`），故 27 个 Repository 里 9 个 `*TranslationRepository` 只被对应 Service 使用（见 §5.6）。`TranslationAdminController` 也不直接落库——它调 `TranslationGenerationService` 编排机翻与校对。

**服务间依赖**：
- `AuthService` → `UserRepository`、`JwtUtils`、`AuthenticationManager`、`OperationLogService`、`LoginRateLimiter`
- `ProductService` → `ProductRepository`、**`ProductTranslationRepository`**、`SeriesRepository`、`MaterialRepository`、`InstallationMethodRepository`、`OperationLogService`
- `SeriesService` → `SeriesRepository`、**`SeriesTranslationRepository`**、`OperationLogService`
- `CaseService` / `NewsService` → 各自的 `*Repository` + **`*TranslationRepository`**、`OperationLogService`
- `FileService` → `FileRepository`、`AliOssUtil`
- `OperationLogService` → `OperationLogRepository`
- `TranslationGenerationService`（B11/T05）→ 四实体的**父仓储 + 四个 `*TranslationRepository`**（如 `ProductRepository`+`ProductTranslationRepository`…）、`TranslationProvider`（`Mock` / `OpenAiCompatible` 二选一，由 `TranslationProviderConfig` 装配）、`TranslationProperties`、`TranslationResponseValidator`、`OperationLogService`；被 `TranslationAdminController` 调用，**不反向依赖任何 Controller**。**per-entity 在途锁**是实例内的 `ConcurrentHashMap<String,Boolean>`（内存实现，多实例部署需换集中式，同 `LoginRateLimiter` 的取舍）

**配置层依赖**：
- `SecurityConfig` → `CustomUserDetailsService`、`JwtAuthenticationFilter`
- `JwtAuthenticationFilter` → `JwtUtils`、`CustomUserDetailsService`
- `OpenApiConfig` → 无（仅产出 `OpenAPI` Bean，供 springdoc 消费）
- `WebConfig` → `Environment`（prod 下校验 CORS 白名单，缺失即拒绝启动）

---

## 6. 前端模块详解 (klearvoy-web)

### 6.1 框架与配置

| 文件 | 关键配置 |
|---|---|
| `next.config.ts` | `compress: true`、`poweredByHeader: false`；`images.formats: ['image/avif','image/webp']`，自定义 `deviceSizes/imageSizes`，`remotePatterns` 允许任意 https；`compiler.removeConsole` 仅生产（**保留 `error`**）。⚠️ **`experimental.optimizeCss` 已在 OP-42 移除**——它依赖的 `critters` 上游 2024-10 起停止维护；旧稿写它仍是 `true` 是错的（`next.config.ts` 里留了注释说明为什么删） |
| `tsconfig.json` | `target: ES2017`、`strict: true`、`noEmit`、`moduleResolution: bundler`、`jsx: react-jsx`、`isolatedModules`、`incremental`；路径别名 `@/*` → `./*` |
| `eslint.config.mjs` | flat config，继承 `eslint-config-next/core-web-vitals` 与 `/typescript`，globalIgnores `.next/out/build`、`next-env.d.ts` |
| `postcss.config.mjs` | 仅启用 `@tailwindcss/postcss`（Tailwind v4 集成方式） |

**环境变量**（代码引用）：
- `NEXT_PUBLIC_API_URL`（默认 `http://localhost:8080`）
- `NEXT_PUBLIC_SITE_URL`（默认 `https://www.klearvoy.com`）
- `NEXT_PUBLIC_GA_ID`（Google Analytics，可空）

> 注：历史上有过一个**无扩展名**的 `klearvoy-web/env`（含 OSS AK/SK、DB 凭据、JWT_SECRET）。**该文件已不存在**：现在统一为 `.env.example`（占位符模板，入仓）+ `.env.local` / `.env.production*`（真实值，被 `.gitignore` 的 `.env*` 规则排除；`.gitignore` 里还留着 `/env` 这条历史规则）。

### 6.2 路由结构

采用 App Router。`app/layout.tsx` 为根布局（async 函数，服务端 `cookies()` 读 `language` cookie 决定 `<html lang>`，并按该语言加载 `resources` 交给 `Providers` 完成首屏语言注入——**不再有任何内联 `<script>` 写全局**；`window.__NEXT_LANGUAGE__` 全仓只写不读，OP-87 已删），`app/template.tsx` 为路由切换模板（包裹 `animate-pageEnter` + 调用 `trackPageView`）。共 **27 个页面**（**14 前台 + 13 后台**，按 `find app -name page.tsx` 数出）。⚠️ 旧稿两处自相矛盾（§1 写 22 = 11+11，本节写 24 = 13+11），后修正为 26——漏了 `/privacy`、`/series/[slug]`、`/admin/logs`；**B11（2026-09-21）又新增 `/admin/translations`，故现为 27（14 前台 + 13 后台）**。

| 路由 | 类型 | 职责 |
|---|---|---|
| `/` | Client | 首页：Hero、关于简介、6 产品分类卡片、3 段工厂视频播放器(自定义进度条+播放列表)、CTA |
| `/about` | Client | 公司介绍：Hero + 故事 + 4 项优势 |
| `/products` | Server+Client | 服务端取数，**搜索 / 系列 / 材质 / 排序 / 分页全部 URL 驱动**（B10 / OP-68）：URL 参数 → `lib/products-query.ts#parseProductQuery` → `buildProductsApiPath` 拼 `/api/products`（`cache:'no-store'`）。**页码 1 起**（`?page=2` = 第 2 页，第 1 页省略；发后端时在 `buildProductsApiPath` 减 1，**全链路唯一 0/1 转换点**）；每页 `PRODUCTS_PAGE_SIZE = 12`（**不再 `size=500`**，静默截断消失）。系列 URL 用 slug（兼容旧中文名，后端只认 `seriesId` → `resolveSeriesId` 解析）、材质用**后端材质码**（`?category=`）。交互走 `router.push` **真实导航**（非 `pushState`），URL 是唯一事实来源。骨架由**页面内** `<Suspense>` 提供（`ProductsSkeleton.tsx`，OP-86 起不再用段级 `loading.tsx`） |
| `/products/[id]` | Server+Client | 服务端取产品 + 同系列相关产品(`GET /api/products?seriesId={id}&size=8`，排除当前产品后取最多 4 条，OP-71 起不再拉全量 500)，`notFound()` 兜底给 404；**上方不能有段级 `loading.tsx`**（否则软 404，见下方 ⚠️） |
| `/cases` | Server+Client | 服务端取案例（`/api/public/cases`），按行业 sector 过滤；输出 `CollectionPage` + `ItemList`（每条带 `url`）。卡片是**覆盖式链接**指向 `/cases/<id>`，弹窗已删（OP-09） |
| `/cases/[id]` | Server | 案例详情页（OP-09）：服务端取单条（`/api/public/cases/{id}`，只返 PUBLISHED），草稿/不存在/非数字 id 一律 `notFound()`；输出 `BreadcrumbList` + `Article`（行业放 `about`）。**纯服务端组件**（正文零客户端 JS），**上方不能有段级 `loading.tsx`**（否则软 404） |
| `/news` | Server+Client | 服务端取已发布新闻（`/api/public/news`），按分类过滤；输出 `CollectionPage` + `ItemList`（每条带 `url`）。卡片是**覆盖式链接**指向 `/news/<id>`，弹窗已删（OP-09） |
| `/news/[id]` | Server | 新闻详情页（OP-09）：服务端取单条（`/api/public/news/{id}`，只返 PUBLISHED），草稿/不存在/非数字 id 一律 `notFound()`；输出 `BreadcrumbList` + `Article`（分类放 `articleSection`）。**纯服务端组件**，**上方不能有段级 `loading.tsx`** |
| `/contact` | Client | 联系表单；支持 URL 参数预填(`?subject=&message=`)用于"定制"跳转 |
| `/download` | Client | 资源下载 + 视频预览 + EmailCaptureModal 邮箱采集；系列区块**每系列一张卡片**链到该系列筛选后的列表（`/products?series=<slug>`，OP-17；显示名与链接键复用 `lib/catalog.ts` 的 `seriesDisplayName` / `seriesKeyFromGroup`） |
| `/login` | Client | 贸易买家登录，成功后按角色跳转(ADMIN→`/admin`，否则 `/`) |
| `/register` | Client | 注册申请(含 country/position/source 选项) |
| `/privacy` | Client | 隐私政策（正文为草稿，上线前建议法务复核） |
| `/series/[slug]` | Server+Client | 系列落地页（OP-24）：`/products?series=` 之外的**独立可收录路径**，首页系列磁贴与 `ProductShowcase` 都链到这里。slug 由 `lib/catalog.ts` 的 `seriesKeyFromGroup` 产出，反查用 `findSeriesByKey`（互为逆运算，有守卫） |
| `/admin/*` | Client | 后台管理(独立布局，无 Navbar/Footer)，**13 个页面**（见 §6.6，B11 起含 `/admin/translations`） |

**布局行为**：`ClientLayout` 中 `standalonePaths = ['/admin','/login','/register']`，三类路径不渲染公共 Navbar/Footer。

> ⚠️ **段级 `loading.tsx` 会让 `notFound()` 变成 200（软 404）**——写新路由时的口径（OP-86 实测，已修）。
> **任何祖先段**的 `loading.tsx` 都会形成 Suspense 边界并罩住所有子路由：边界让 shell 先以 **200**
> flush 出去，之后页面里再调 `notFound()` 就改不动状态码（内容是对的 not-found UI，状态码是 200）。
> 实测：`/products/[id]` 上方有两道边界（`app/products/[id]/loading.tsx` 与 `app/products/loading.tsx`），
> **两道都去掉**后才恢复 404——只删叶子那道没用。
> **所以**：要 `notFound()` 生效，页面上方不能有任何段级 `loading.tsx`。需要骨架时把它放进**页面内部**
> 的 `<Suspense>`（`/products` 就是这么做的：`ProductsSkeleton.tsx` + `page.tsx` 里的 `<Suspense>`，
> 列表照样有骨架、详情页恢复 404）。
> `generateMetadata` 不是解：Next 16 元数据是流式化的，在那里 `notFound()` 同样是 200。
> 另：`_` 前缀的目录在 App Router 里是**私有文件夹、不参与路由**——写探针路由别用下划线开头。

> **注（2026-09 两次更正，别只读一次）**：
> ① **第一次更正（旧稿 → 客户端筛选现状）**：旧版维基记 `/products` 有「搜索 + 材质/系列/安装方式筛选 + 排序」，当时**与实现不符**——那阵子该页只有**系列**与**材质**两组筛选、全部在客户端完成（筛选状态同步到 `?series=`（系列名）/ `?category=`（材质代码），可分享、可后退），没有搜索框、没有排序控件、也没有安装方式筛选。
> ② **第二次更正（客户端筛选现状 → 服务端 URL 驱动，B10 / OP-68，2026-09-22）**：上面那句"没有搜索框、没有排序控件"**现已不成立**——该页已改为**服务端取数 + URL 驱动**：搜索框、排序控件、分页控件都已具备，`?search=` / `?sort=` / `?page=` 全部进 URL，筛选与排序都**下沉到后端**（不再客户端二次处理），且不再固定 `size=500`。系列 URL 仍是 slug、材质仍是后端材质码。
> 相关遗留项（产品页**缓存口径**）见《[优化点跟踪表](./docs/handbook/优化点.md)》§1 的 **OP-72**（**部分落地**：`size=500` 已消失、缓存仍未拍板）。详情页"相关产品"已按 `seriesId` 精确取数（OP-71 落地，见 v2.14）。
>
> **注（已核实，2026-09）**：`/cases` 与 `/news` 原为纯客户端取数页（首屏 HTML 里没有任何正文），已改为
> 服务端取数 + 客户端交互层：列表随首屏下发并输出 `CollectionPage`（两页都带 `ItemList`），
> 筛选与"按语言本地化日期"留在客户端。两页的排序都**尊重后端的 `sortOrder`**，前台不再二次排序。
> 相关遗留项：**OP-14 / OP-73 均已完成**，逐条证据见《[优化点跟踪表（已完成归档）](./docs/handbook/优化点-已完成归档.md)》§4 与 §11。
>
> **OP-09 起（2026-09-18）文章与案例各自有独立 URL 与详情页**：列表卡片整体链到
> `/news/<id>` / `/cases/<id>`，原来的弹窗（连同 Escape / 滚动锁 / 焦点陷阱）整套删除——
> 弹窗是它们"没有独立 URL、不能被单独收录"的唯一原因。`Article` 结构化数据由**详情页**输出
> （列表页仍是 `CollectionPage`，不该输出 `Article`）；`app/sitemap.ts` 补两类动态条目，
> 各自独立降级、并过滤 `id <= 0` 的脏数据。路径口径只有一处：`lib/news.ts` 的 `newsDetailPath`
> 与 `lib/cases.ts` 的 `caseDetailPath`（列表卡片与 sitemap 共用）。接线守卫在
> `lib/detail-pages.test.ts`。

**无头冒烟验证（smoke runner）**：`klearvoy-web/scripts/smoke.mjs`（D4 / OP-13，v2.16 落地）是独立于 vitest 的前端"渲染不崩"验证，与后端 **420** 用例（数据层正确性）互补。
- 命令：`npm run smoke` 连本机已有 dev server（默认 `http://localhost:3000`）；`SMOKE_BASE_URL=… npm run smoke` 连指定地址；`SMOKE_START_DEV=1 npm run smoke` 自动起 `next dev -p 3210` 闭环（跑完 kill，避免占用 3000）；`SMOKE_CHROME=/path/chrome npm run smoke` 覆盖浏览器（默认按平台探测系统 Chrome / Chromium）。
- 覆盖页：首页 `/`、产品列表 `/products`、产品详情、案例 `/cases`、案例详情、新闻 `/news`、新闻详情、后台 `/admin`（共 8 页）。三个详情页的 id **不写死**：跑页面之前先从后端解析库里真实存在的记录（`SMOKE_API_BASE`，缺省 `http://127.0.0.1:8080`，超时 2 秒）；`SMOKE_PRODUCT_ID` / `SMOKE_CASE_ID` / `SMOKE_NEWS_ID` 显式给出时优先、跳过解析。
  - **端点与响应形状必须按实际接口来**（2026-09-20 前这段整段写错、且靠静默降级掩盖了）：`products` → `GET /api/products?size=1`，id 在 `data.content[0].id`（分页 `ApiResponse<Page<T>>`）；`cases` / `news` → `GET /api/public/cases` / `/api/public/news`，id 在 `data[0].id`（`ApiResponse<List<T>>`，**不是**分页）。两种形状都认。
- 断言：`status < 500` + `title` 非空 + `main/h1` 存在 + 真实运行时错误为 0。
- **错误分级**（关键）：后端未起造成的 `fetch failed` / `ERR_CONNECTION_REFUSED` 等是"网络噪声"，标 ⚠ 警告、不判失败；`pageerror`（未捕获异常）与真实 `console.error` 才标 ! 判失败。这样后端缺席时仍能验证"页面没崩"，后端就绪时又能暴露真实问题。
- **详情页覆盖三态**（比"渲染不崩"更严，专治"只验了 not-found 页却报通过"）：① 后端未起（`fetch` 抛异常）→ ⚠ 未覆盖、不计失败；② 该资源暂无数据（200 且列表为空）→ ⚠ 未覆盖、不计失败；③ **runner 自己的假设失效**（非 2xx，或 200 但形状变了拿不到 id）→ ✗ **计失败**。另有两种真 bug 同样判 ✗：「解析到 id 却返回 404」与「导航失败（`page.goto` 抛异常，`status='ERR'`）」。收尾固定打印一行 `详情页覆盖：产品 ✓(id=19) / 案例 ⚠(该资源暂无数据) / …`。
  - ⚠️ 判据只能落在**响应码与数据形状**上，**不许**用"能不能解析出 id"把 ③ 兜底成 ⚠ —— 那正是 2026-09-20 之前把"三个详情页从未真正被覆盖"盖成 `8/8 通过` 的写法。同理，`status='ERR'` 必须在 `detailStatus()` 的**最前**判定（早于 `resolved` 分支），否则页面已 FAIL、覆盖率行却打出 `✓`。
- 依赖 `puppeteer-core`（devDependency，**不打包浏览器、零下载**，只连本机已装 Chrome），不污染生产 bundle。

**后台页面回归冒烟（admin smoke runner）**：`klearvoy-web/scripts/admin-smoke.mjs`（OP-12，v2.27 落地），命令 `npm run smoke:admin`（`SMOKE_START_DEV=1` 时自动起 `next dev -p 3211`）。
- 用途：后台 13 个页面的取数统一走 `lib/useAdminFetch.ts` 之后，坏法都在"页面接线"上（取数没有终态、改了筛选不再重新取数、分页点了没反应），`tsc` 与单测都抓不到。
- 做法：`page.evaluateOnNewDocument` 注入 localStorage 假 ADMIN 凭证（`NEXT_PUBLIC_API_URL` 是绝对地址 → 前端走 localStorage Bearer 模式，不需要后端），再在**网络层**拦截 `/api/**` 返回固定 fixture（含 CORS 预检响应）——于是不需要后端、也不需要管理员密码，渲染的仍是**真实**页面代码。
- 覆盖页：`/admin`（仪表盘）、`/admin/products`（含 `?created=1` 的一次性提示）、`/admin/products/new`（产品新增）、`/admin/products/<id>/edit`、`/admin/cases`、`/admin/news`、`/admin/translations`（翻译管理，B11）、`/admin/contacts`、`/admin/dict`、`/admin/files`、`/admin/logs`、`/admin/users`、`/admin/settings`（共 **13 个页面**；`/admin/products` 额外跑一条 `?created=1` 变体，合计 **14 条检查**）。
- 断言：渲染不崩（无 `pageerror` / 无真实 `console.error`）+ **取数有终态**（骨架 `.animate-pulse` 与"加载中"最终消失）+ 数据真渲染出来 + 分页页点「下一页」能取到第 2 页。
- 错误分级口径与 `smoke.mjs` 一致；两者端口错开（3210 / 3211），可同时跑。
- **⚠️ 必须用与 dev origin 一致的 host（OP-89，v2.54）**：Next 16 默认只放行 dev server 自己的 origin，对其它来源的
  `/_next/**` dev 资源（含 HMR 的 WebSocket）一律拦截并在 dev 日志里打印
  `Blocked cross-origin request to Next.js dev resource`。dev server 打印的 origin 是 `localhost:PORT`，**用 `127.0.0.1:PORT`
  访问时客户端 bootstrap 直接中止 —— 页面停在 SSR 静态 HTML 上、永不水合**，于是两个 runner 一起整片假红
  （`admin-smoke` 13 页全报"页面上找不到期望文本「概览」"，看起来像页面文案被改坏，真因与文案无关）。
  `next.config.ts` 已登记 `allowedDevOrigins: ['127.0.0.1']`，两种写法都对。
- **水合判据（OP-89）**：`scripts/hydration.mjs` 的 `waitForHydration` 数 React 挂在宿主节点上的 `__reactFiber$`，
  **必须排除 `nextjs-portal`** —— 那是 dev overlay 自己的 React root，不排除的话页面完全没水合也会数出 1、探针恒绿。
  两个 runner 在 `goto` 之后各接一次，不水合就报"页面未完成客户端水合（…为什么…怎么办）"，
  不再把真因伪装成"找不到期望文本"。⚠️ **已知判据的洞**：`admin-smoke` 的 `waitSettled` 等的是 `.animate-pulse`
  与"加载中"，而 `AdminRoute` 的权限骨架是 `.animate-spin` + "正在验证权限"，**两个都不命中** ——
  所以"取数已终态"在页面完全没水合时也会照样打勾，这就是 OP-89 一开始被误判成"页面坏了"的原因。
- **两种模式**（缺一不可）：
  - **打桩模式（默认）**：拦 `/api/**` 返回手写 fixture → 不需要后端、不需要管理员密码，验的是**页面接线**。
  - **联调模式**（`SMOKE_ADMIN_LIVE=1 SMOKE_ADMIN_TOKEN=<管理员 JWT>`）：不拦请求、直接打真实后端 → 验的是
    **真实响应形状**（fixture 是手写的，字段写错了打桩模式照样绿）。断言切换为"无失败文案 + 列表有数据行或明确空态"。
  - **联调模式的 token 怎么来**（本地 dev，不写库、不建账号）：用 `klearvoy-backend/config/application-dev.yml`
    里的 `jwt.secret` 自签一个 HS256 token（`sub` = 库里某个 `enabled=1` 的 ADMIN 邮箱、`ver` = 该行
    `token_version`），前端走 localStorage Bearer 模式直接可用。**联调模式已抓到过打桩模式看不见的真缺陷（OP-83）。**

**API 契约类型（OP-77，2026-09-18）**：前端**不再手写**响应/请求类型，改由后端 OpenAPI 契约生成。

- 两个产物**都入仓**：`klearvoy-web/contract/openapi.json`（契约快照）+ `klearvoy-web/lib/api-types.ts`（生成类型）。
- 命令：`npm run contract:pull`（连**运行中的**后端拉快照，需 ADMIN——`/v3/api-docs` 在 `SecurityConfig` 里要求 ADMIN、prod 还整体关闭）→ `npm run contract:gen`（**纯离线**，从快照生成类型，不需要后端与口令）。
- **为什么快照要入仓**：新 clone / CI 都没有后端。若"生成"依赖连后端，就等于把"能不能通过 `tsc`"绑死在"本机有没有起后端 + 有没有管理员口令"上。
- **契约表达不了的两件事**（用 `Contract<…>` 显式声明一次，理由就地注释）：① `required` 只来自 Jakarta 校验注解——`ProductUpdateRequest.version` 在契约里是**可选**的，但后端缺它一律 409；② **可空**——这条在 **2026-09-20 已完全消失**：**七张**响应 DTO（`News`/`Case`/`Dict`/`Product`/`User`/`Contact`/`File`）都按列约束标了 `@Schema(nullable = true)`，前端零本地可空重包。⚠️ 判据**只有 DDL 一条**，且"键在不在"与"值是不是 null"是两件事：`ProductResponse` 用**逐字段** `@JsonInclude(NON_NULL)` 让键消失，`FileResponse` 没有（全局也没开）→ 后者的可空字段照样进**必填**名单。
- **契约原语在 `lib/contract.ts`**（`Schemas` / `Contract` / `AssertTrue` / `IsAssignable`）：那个模块**只有类型、零运行时副作用**。三份 DTO 镜像（`lib/news.ts` / `lib/cases.ts` / `lib/catalog.ts`）也要用它们，而那三个模块被**服务端组件** import（新闻/案例详情页、`sitemap.ts`、首页 `LatestNews`），不能反过来依赖 `lib/api.ts`（它顶层 `import i18n` 并 `new ApiClient()`）。
- ⚠️ **嵌套引用必须显式换成本地严格版**：生成产物里嵌套位置写的是 `components["schemas"]["XxxResponse"]`（**全可选**），直接沿用会让"必填"只在外层生效、嵌套一层静默退化。
- **可空性由后端 `@Schema(nullable = true)` 表达**（OP-77 遗留，2026-09-18 起；**2026-09-19 补全**）：判据是**唯一的**——只看 Flyway 建表语句的列约束，列允许 NULL 才标、NOT NULL 就不标（不写防御性注解）。已标的六张：`NewsResponse` / `CaseResponse` / `DictResponse` / `ProductResponse` / **`UserResponse` / `ContactResponse`**。⚠️ 本契约是 **OpenAPI 3.1.0**，而 3.1 **删掉了 `nullable` 关键字**，可空表现为 `"type": ["string","null"]`——断言 `.nullable` 会永远报 PathNotFound，看起来像"注解没生效"（后端侧那条断言当初就这么走偏过）。
- ⚠️ **"DDL 允许 NULL、但应用层看起来总会填"的字段照样标**（`users.role` 的 `DEFAULT 'USER'`、`contacts.status` 的实体 Java 初值、`contacts.created_at`/`updated_at` 的 `@CreationTimestamp`）：判据只有 DDL 一条，"应用层总会填"是**没有任何测试保证的运行时不变量**（一次原生 SQL 导入就能造出 NULL 行）。代价是调用方多一次判空——而那次判空往往**正是缺陷**：`app/admin/contacts` 的 `new Date(c.createdAt)` 在 null 时会渲染成 1970 年，详情下拉会变成"没有选中项"的空白、保存送 `null` 被后端 `@Pattern` 判 400。
- **已无未标项**（2026-09-20 收口）：`FileResponse` 的 6 个可空列（`fileUrl` / `businessId` / `suffix` / `uploaderId` / `uploaderName` / `updatedAt`）已按 `V1` 建表 + `V5` 的 `MODIFY COLUMN file_url ... NULL` 补齐，`lib/api.ts` 里那处本地可空重包已删。**只补 `fileUrl` 是错的**——同一张表的 6 个可空列要一次补齐，否则口径一半真一半假。实测反证：`GET /api/files/admin/list` 的存量行里 `uploaderId` / `uploaderName` / `updatedAt` 本来就是 null，"应用层总会填"的假设不成立。
- ⚠️ **快照必须可复现**（OP-88，2026-09-19）：`application.yml` 里开了 `springdoc.writer-with-order-by-keys: true`。springdoc 默认按 **Java 反射顺序**输出 schema 属性，**跨 JVM 不稳定**——同一个进程连拉两次一致，换一次启动就会让 `Page*Response` 的 `totalElements`/`totalPages` 换位，于是"重拉快照"凭空多出十几处与本次改动无关的 diff，把真变更淹掉（与"写时间戳"是同一类问题，只是来源在服务端）。按 key 排序是确定性全序，**别把它关掉**；验证要两步——属性确实按 key 排列 **＋** 再重启一次再拉仍逐字节一致。
- 守卫：`lib/api-contract.test.ts`（产物↔快照同步 + 前端依赖的字段必须在场 + **快照必须表达可空** + 防空转反证）；分页形状由 `lib/api.ts` 的 `PaginationContractAnchor` 在**编译期**锚定——⚠️ `vitest run` **不做**类型检查，所以这类断言不能只写在测试文件里。

**文档表格守卫**：`scripts/check-doc-tables.mjs`（仓库根，零依赖），CI 里是独立的 `docs` job。

- **为什么要有**：`docs/handbook/优化点.md` 是**唯一事实源**，但它的表格一直靠手工核对，已经**连续漏过 3 次**（v2.48 结尾声称"改完用脚本复核全表 0 处未转义"，随后又查出 3 处裸竖线 + 12 处缺格）。手工核对的失效方式很隐蔽：**内容落到错的表头下面，而眼睛会读成正常**。
- 查两类缺陷：① 单元格里的**裸竖线**（GFM 里 `\|` 才转义，**反引号内的 `|` 也一样会截行**）；② 行的格数与表头不符。
- 判据是"按**未转义**竖线切格、再比对格数"，不是数竖线个数；带**防空转断言**（扫不到 10 张表即失败，否则路径写错也会静默通过）。
- 跑法：`node scripts/check-doc-tables.mjs [目录或 .md 文件…]`（默认 `docs/`），退出码非 0 即失败。CI 里跑的是 `docs CODE_WIKI.md`——**本文件也在门禁内**（它同样是手维护的大文档，21 张表，以前不在任何检查里）。
- **改表格后不用记着跑**：本地手动跑一次即可，CI 会兜。但**别用 `grep` 数格**——判据是"按未转义竖线切"，不是数竖线个数。
- ⚠️ **行尾必须钉死 LF**：根 `.gitattributes` 给两个产物写了 `text eol=lf`。同步守卫是**逐字节**比对"现场生成结果 vs 入仓文件"，而 Windows 默认 `core.autocrlf=true` 会在 checkout 时把它们转成 CRLF → 守卫在**新 clone 上直接变红**（只有写下它们的机器是绿的，实测新检出是 4580/3207 行 CRLF）。
- **三份 DTO 镜像已迁移**（2026-09-18，OP-77 遗留收口）：`NewsArticle` / `CaseProject` / `SeriesItem` / `CatalogProduct` 与 `lib/catalog.ts` 的本地 `ApiEnvelope` 全部改为从契约派生，**"哪些字段一定在"来自数据库约束**（`Contract<…>` 第二个参数，与 `lib/api.ts` 同一套口径）。镜像**只声明前台消费的字段**——`status` / `creator` / `remark` / `version` 这类内部字段不声明，等于声明"前台只消费这些"，后端改它们的名字不会误伤。⚠️ `CatalogProduct` 的必填清单必须与 `lib/api.ts` 的 `ProductResponse` 保持一致：不一致的症状是"同一字段在管理端必填、在前台可空"，而它只在把一份对象传给另一边的函数时才报错，很难一眼看出根因。

### 6.3 公共组件

共 **24 个组件**（按 `find components -name '*.tsx' -not -name '*.test.tsx'` 数出）。⚠️ B11（2026-09-21）新增 `admin/TranslationsPanel`（22→23）；**2026-09-22 B5 新增 `home/StatisticsBand`（23→24）**。

| 组件 | 职责 |
|---|---|
| **Providers** | 顶层 Provider 组合：`AuthProvider > I18nextProvider`；接收 `initialLang` + `resources`（服务端按 cookie 加载的「当前语言 + en 回退」），**按运行环境分流**初始化 i18n——SSR 走 `createRequestI18n`（每请求独立实例，消除并发串语言）、浏览器走 `ensureClientI18n`（模块单例），首屏即正确语言、避免 SSR/CSR hydration mismatch。另包 `MotionConfig reducedMotion="user"`（让 framer-motion 遵守系统"减少动效"设置）。见 §6.5.2 |
| **ClientLayout** | 根布局主体：按 `pathname` 决定是否渲染 Navbar/Footer，始终渲染 BackToTop，包 `<main id="main-content">` |
| **AdminRoute** | 后台路由守卫：未认证→`/login`；非 ADMIN→`/`；过渡态 spinner / "权限不足"卡片。⚠️ **必须等 `isLoading` 落地再判定**（见 §6.9 的"后台 auth 水合"） |
| **BackToTop** | 滚动 > 400px 显示的返回顶部按钮，`scrollTo({behavior:'smooth'})` |
| **CookieConsent** | Cookie 同意条（`CONSENT_KEY = 'cookie-consent'`），用户选择落 localStorage |
| **EmailCaptureModal** | 下载前邮箱采集模态：验证邮箱、调 `submitContact` 上报线索、`trackEvent('email_capture')`、ESC 关闭、失败不阻塞下载 |
| **FileUpload** | `forwardRef` 拖拽上传：drag&drop+点击、进度条(XHR `upload.onprogress`)、预览(Blob URL)、删除、卸载清理、`useImperativeHandle` 暴露 `uploadFiles()` |
| **GoogleAnalytics** | GA 脚本加载（仅在配了 `NEXT_PUBLIC_GA_ID` 时注入），`lib/analytics.ts` 的 `window.gtag` 调用依赖它 |
| **LanguageSwitcher** | 10 语言下拉，每语言自绘 SVG 国旗；切换写 localStorage + `language` cookie(max-age 1 年,SameSite=Lax) 同步 SSR |
| **auth/AuthField** | 「标签 + 子控件 + 错误行」三件套（2026-09-20 从 `register` 的局部 `Field` 提升）。**错误行自带 `role="alert"` 与稳定 id `${id}-error`**，控件的 `aria-describedby` 指向它。⚠️ 三张表单（login / register / contact）**一律走它**——此前 contact 是唯一"提交失败读屏静默"的表单（只有 label 关联、没有 aria 三件套），把结构收敛到一处就不会再出现某个表单漏挂 |
| **auth/AuthErrorBanner** | 表单级错误条（`role="alert"`），空值时整条不渲染。⚠️ **只给 login / register 用**：contact 走的是自己的 `submitStatus` 面板，语义不同，不要套 |
| **auth/AuthBrandPanel** | 登录/注册页右侧深色品牌栏（`#18181b` + `opacity-30` 径向渐变 + `h2` KLEARVOY），只把 eyebrow / 副标题参数化。背景用内联 `style` 是因为多重 `radial-gradient` 无法用类名表达 |
| **admin/AdminDialog** | 后台弹窗原语（OP-18 抽出）：`role="dialog"` + `aria-modal`、Escape 关闭、**焦点管理**（打开后 Tab 不会跑到背景、关闭后焦点归位）。抽出来之前后台有 3 个手写弹窗，都只有"点遮罩关闭 + 停止冒泡" |
| **admin/ListState** | 后台列表共用的加载/错误状态：`ListLoading`（骨架条，替代"加载中…"文字）+ `InlineError`（错误条 + 重试/关闭）。**后台列表页一律用它**，别各写一份 |
| **admin/TranslationsPanel** | 后台「10 语言编辑面板」通用组件（B11 第 6 批）：四个表单（产品/系列/新闻/案例）的名称·描述·标题·正文·摘要都已是"一行一语言的翻译表"，本组件把"按 10 种语言逐语言编辑同一组字段"收敛成一处。⚠️ **语言码来自 `lib/lang.ts#SUPPORTED_LANGS`（唯一来源），组件内不手写语言数组**（手写一份就会在下次加语言时漏掉，而漏掉的表现是"那种语言永远编辑不了"）；校对状态徽章走 `translationEntry`（**数据口径**，草稿也要能编辑），**不能用** `pickTranslated`（那是公开页展示口径，会把 draft 当不存在）。⚠️ **留空某语言的主字段 = 保存时删除该语言行**（`zh`/`en` 除外，后端 400）——面板对"将被删除"的语言给一条提示防误删 |
| **admin/ProductForm** | 产品新增/编辑表单：companyCode 失焦校验、多图上传/排序/设主图、`FileUploadRef` 触发 pending 上传，导出 `ProductFormData`。**名称/描述已改用 `TranslationsPanel`（10 语言）**，字段集与校验由 `lib/product-form-mapping.ts` 提供 |
| **admin/Sidebar** | 后台侧边栏：**11 项菜单**（含 `/admin/logs`、B11 新增的 `/admin/translations`）、悬停展开(240px)否则 64px、显示 PENDING 联系数 badge、底部用户信息。⚠️ 悬停展开的 `setHovering` 是**布局逻辑不是样式**，不要按"后台悬停一律用 CSS"那条把它删掉。⚠️ 旧稿记"12 项菜单"与实际不符——按 `menuItems` 数组数出是 11 项 |
| **home/LatestNews** | 首页「最新动态」区块（OP-25）。**服务端组件**——这一块要出现在首屏 HTML 里才有意义，所以它直接 import `lib/news.ts`（纯数据模块），而不是走客户端 `lib/api.ts` |
| **home/ProductShowcase** | 首页 Featured Products 网格：真实后端数据优先，按系列展示、链到 `/series/<slug>`；后端不可达时降级为静态回退 |
| **home/StatisticsBand** | 首页转化数据带（B5 / OP-61 的 A 档）：4 项指标（15+ 年 / 50+ 国家 / 500+ 客户 / 1000+ 产品），取值全部来自**既有**的 `home.statistics.*` 键（10 语言早已齐备，未新增键）。**client 组件**（复用首页 `motion` 渐入，`whileInView`）。⚠️ **纯展示、零交互元素**——不引入多余的键盘焦点停靠点，`StatisticsBand.test.tsx` 断言"无 `a[href]/button/input/select/textarea/[tabindex]`"。⚠️ **不是认证/资质条**——`about.certifications` 的 4 项认证是否真实持有**未确认**（OP-64 / B7 未拍板），本组件不引用那组键，守卫断言渲染结果里不出现任何认证名 |
| **products/ProductCard** | 前台产品卡片（产品中心网格与详情页"相关产品"共用）：抽出来之前两边各写一份，取名/取图/缺图兜底/尺寸声明会各自漂移。可点范围是**整卡**（stretched link：绝对定位的 `<Link>` 铺满，作 article 最后一个子元素），另有**两个**压在它之上的独立焦点目标——"定制"按钮与**材质链接**（B12/OP-70，链到 `?category=<后端材质码>`，无材质码时退回纯文本）。故整卡共 **3 个 Tab 停靠点**，`ProductCard.test.tsx` 的焦点流守卫**锁确切个数**；材质链接**有意不拦截导航**（卡片三处共用，只有真链接三处都成立） |
| **layout/Navbar** | 公共顶部导航：滚动 > 50px 切背景、7 链接、下划线动画、已登录显示欢迎语 + ADMIN 入口 + 退出、移动端汉堡。透明态见 `lib/navTheme.ts` |
| **layout/Footer** | 公共页脚：品牌描述 + 社交(Email/WhatsApp/LinkedIn) + 快速链接 + 产品分类 + 联系信息 |
| **icons/index.tsx** | 图标唯一来源（**47 个具名组件**），内部包装 `@phosphor-icons/react/dist/ssr`、字重统一 `bold`。页面/组件里不得手写 `<svg>` 图标，守卫 `lib/icon.test.ts` 拦 |

> ⚠️ **已删除的两个组件**（旧稿仍列着，别照抄）：`JsonLd`（OP-16：0 引用，且 `Article`/`FAQPage` 两个变体没有合法数据源——现在 JSON-LD 是各页面内联输出，见 §6.8）；`LazyLoad`（`IntersectionObserver` 包装，随内容区重构被移除）。

### 6.4 库层 (lib)

#### lib/api.ts
- 单例 `apiClient = new ApiClient()`，导出全部 TS 接口类型（`ApiResponse<T>` 仅 `success/message/data?` 简化版；`PageResponse<T>` 含 content/totalElements/totalPages/size/number/first/last/empty；`ProductResponse` 含 `installationMethodName/materialName` 装配字段 + `translations`/`seriesTranslations` 译文映射）。
- **多语言相关类型（B11）**：`TranslationProviders`（`GET .../providers` 的 data，就地收窄——契约里它是 `Map<String,Object>` 退化成 `Record<string,unknown>`）、`TranslationGenerationResult`（= 契约 `TranslationGenerationResponse`，含 `generated`/`skippedReviewed`/`failed`/`usage`）、`TranslationEntityType = 'product'|'series'|'news'|'case'`。⚠️ 译文映射的值类型（`ProductTranslationEntry` 等）**必须显式重包**——`Map<String,X>` 生成 `additionalProperties`，其值 `$ref` 被生成器降级成全可选，不重包就会"外层严、嵌套松"地静默退化（见 `lib/contract.ts`）。
- `API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080'`。
- **双通道鉴权**：`request()` 统一 `credentials: 'include'`(生产同源由 httpOnly JWT cookie 处理)；`getHeaders()` 额外注入 `Authorization: Bearer <localStorage token>`(本地跨端口 :3000→:8080)。
- `handleResponse()`：读 `X-New-Token` 响应头刷新 localStorage(续期)；`translateErrorCode()` 用 i18n `auth.errors.*` 翻译后端错误码与字段级 validation 错误。
- `uploadFile()` 用 **XMLHttpRequest** 支持 `upload.onprogress` 进度。
- 接口分组：Auth、Products(CRUD+分页/搜索/分类/排序+copy+batchDelete+checkCompanyCode+exportUrl+**adminList**)、Contacts、Files(upload+batchUpload+getByBusinessType+getById+delete+getAll+downloadUrl+adminList)、字典(Series/**getSeriesAdmin（含 draft，G1）**/Materials/InstallationMethods)、Admin(users+settings+publicSettings+operationLogs)、CMS(Cases/News)、**Translations(providers + generateTranslations + reviewTranslation)**。

#### lib/auth.tsx
- `AuthProvider` + `useAuth` Context。
- state：`user`/`token`/`isLoading`；初始化从 localStorage 读 `authToken`/`authUser`，`isValidUser()` 类型守卫。
- `login(token,user)` 写 state+localStorage；`logout()` 先 `apiClient.logout()`(清后端 cookie) 再 clearAuth；`checkAuth()` 调 `getCurrentUser` 刷新。
- 派生：`isAdmin = user.role === 'ADMIN' && !!token`；`isAuthenticated = !!user && !!token && isValidUser(user)`。

#### lib/useAdminFetch.ts
- 后台"进入页面即取数"的统一取数原语（OP-12）：`useAdminFetch(load, deps, failureMessage)` → `{ data, loading, error, setError, reload, mutate }`。
- **为什么需要它**：此前 11 个后台页各自手写 `useEffect(() => { fetchX() }, [deps])` + 带 setState 的取数函数，每处挂一条 `eslint-disable react-hooks/set-state-in-effect`。实测（探针验证）"只把 `setLoading` 挪进触发器"与"把 setState 全挪到 `await` 之后"**都过不了**该规则——规则看的是"effect 回调（及其同步调用到的函数）里有没有 setState 调用"，不区分 `await` 前后。正解是**让 effect 回调本身不含 setState**：取数整体放进 effect 内新建的 async 闭包（React 官方"effect + 异步取数"的形状）。
- **`deps` 只放原始值**（页码 / 筛选词 / id…），内部 `JSON.stringify` 折成依赖键（effect 依赖必须是字面量数组，不能展开调用方给的数组）；`load` 允许是每次渲染新建的闭包，由 ref 转存最新值，因此调用方不必套 `useCallback`。
- **`cancelled` 守卫**：deps 变化或卸载后，上一次请求的结果（成功或失败）一律丢弃——修掉旧写法"连点翻页时慢响应覆盖新页数据"的竞态。
- **`mutate`** 供乐观更新（改一行状态不必重取整页）；**`setError`** 供页面自己的操作失败（删除/保存失败）复用同一条横幅。
- 守卫：`lib/useAdminFetch.test.tsx`（6 用例）+ `lib/noEffectSetState.test.ts`（4 用例，全仓不得再出现该规则的 disable）。

#### lib/useFormState.ts
- 三张表单（login / register / contact）共用的**表单状态机 + 校验口径唯一来源**（2026-09-20 收敛）。`.ts` 文件、不含 JSX。
- 纯函数：`EMAIL_PATTERN` / `isEmail`（邮箱格式的**唯一口径**，此前同一份正则散在 4 个文件里）、`hasErrors`、`withoutField`、`fieldClass`。
- Hook：`useFormState<T>(initial)` → `{ values, setValues, errors, setErrors, isSubmitting, setIsSubmitting, handleChange, clearFieldError }`。`handleChange` 同时更新值并清掉该字段错误。
- ⚠️ **`withoutField` 在该字段本来没错误时必须返回同一个对象引用**：调用点是 `setErrors(prev => withoutField(prev, name))`，每次新建对象会让"改输入"这个高频动作每次都触发一次多余渲染。这是本模块唯一"看起来可以省掉"、实则有测试钉住的地方。
- ⚠️ **`fieldClass` 的 `extra` 是"替换"而不是"叠加"横向内边距**：login 的输入框左侧有图标，传 `ps-10 pe-4`；若 `px-4` 与 `ps-10` 同时出现，谁生效取决于生成 CSS 的顺序，不可控。
- 守卫：`lib/useFormState.test.ts`（9 用例）；`lib/emailPattern.test.ts`（2 用例）扫 `app`/`components`/`lib`，**除本文件外不得再出现邮箱正则字面量**（带防空转断言 `MIN_FILES`）。

#### lib/products-query.ts（`/products` 服务端查询的**纯函数**，B10 / OP-68）
`app/products/page.tsx` 是服务端组件，负责"把 URL 翻译成后端请求"，而这段翻译里有几条**错了也不报错**的口径（页码越界、排序字段不在白名单、系列 slug 要解析成 `seriesId`、材质必须用代码）——抽成纯函数就能用单测钉死，而不是靠读服务端组件去发现。
- 导出：`PRODUCTS_PAGE_SIZE = 12`（分页组件、页码换算、后端请求三处必须同值）、`ProductSortOption` / `PRODUCT_SORT_OPTIONS` / `DEFAULT_PRODUCT_SORT` / `resolveProductSort`、`parsePageParam`、`ProductQuery` / `parseProductQuery`、`resolveSeriesId`、`isKnownMaterial`、`buildProductsApiPath`。
- **三条硬口径**：① **排序只能用白名单**（`newest`→`createdAt desc` / `code`→`companyCode asc`）——**刻意不做"按名称排序"**（名称已迁到 `product_translations`，后端 `SORTABLE_FIELDS` 里没有 `name`，传一个"看起来合理"的字段只会静默错序）；② **系列 URL 用 slug**（兼容旧中文名），后端只认 `seriesId` → 必须 `resolveSeriesId` 解析（复用 `findSeriesByKey`，与 `/series/<key>` 同一处口径）；③ **材质用后端代码**（`?category=`），不是显示名。
- ⚠️ **页码 1 起，0/1 转换全链路唯一**：URL 用**人读的 1 起页码**（`?page=2` = 第 2 页，第 1 页省略成裸 `/products`）；`buildProductsApiPath` 里 `-1` 转成 Spring `Pageable` 的 0 起 index——**全链路只有这一处转换**，避免 0/1 混用导致"翻页跳一段"的静默漏数据。非法页码（非数字 / 非正数）一律收敛到 1（分页参数是外部输入，`PageRequest.of(NaN,…)` 会 500）。
- ⚠️ **不 import 任何服务端专用模块**（`next/headers` 等）——客户端组件也可安全引用其中的常量（`PRODUCTS_PAGE_SIZE` / `PRODUCT_SORT_OPTIONS`）。
- 守卫：`lib/products-query.test.ts`（23 用例）。

#### lib/admin-theme.ts
共享内联样式常量(基于 `var(--admin-*)`)：`adminText`/`adminTextSecondary`/`adminTextMuted`/`adminInputStyle`/`adminErrorStyle`/`adminSuccessStyle`。
⚠️ 旧稿还列着 `gradientBtn`（135deg `#06d6f0`→`#a855f7`）——**它已随 OP-40 删除**（零调用，且青紫渐变是全站明令禁止的第三套配色，守卫 `lib/design.test.ts` 会拦）。

#### lib/analytics.ts
`trackEvent({action,category,label,value})` 与 `trackPageView(url)`：调 `window.gtag`，GA 未加载优雅降级；含 `Window.gtag` 全局类型声明。

#### lib/contact-form.ts
`ContactFormData`/`FormErrors` 接口；`validateForm`(name≥2 / email 走 `lib/useFormState.ts` 的 `EMAIL_PATTERN` / message≥10)；`isFormValid()`。
⚠️ 校验结果用**稳定错误码**（`required`/`tooShort`/`emailInvalid`）而非英文句子——文案在组件层用 `t()` 翻译（OP-54③）。

#### lib/translations.ts（B11 多语言取值的**唯一原语**）
把"按当前语言取哪个字段、取不到怎么回退、草稿算不算数"这套逻辑从四处各写一遍收敛到一处（四处各写一份回退链就是"改一边忘一边"的漂移源，而漂移是静默的：页面显示空串、或显示了不该显示的草稿）。
- **两条口径分开，别混用**：
  - `pickTranslated(translations, lang, field)` —— **展示口径**（公开页用）：走回退链 **请求语言 → en → zh**，且**严格白名单**——只有显式 `reviewStatus === 'reviewed'` 可读；`draft`、以及**任何缺 `reviewStatus` 的条目**（旧数据 / 后端漏填 / 字段被裁剪）一律视同不存在。**永远返回字符串**（绝不 `undefined`/`null`，否则字面量 `undefined` 会进 DOM）。
  - `translationEntry(translations, lang)` —— **数据口径**（管理端用）：原样取某语言的那一行（不回退、不判 draft），草稿也要能编辑。⚠️ **把两者分开**才不会出现"编辑页把回退到的 en 值当成该语言自己的值又存回去"。
- 另有 `hasReadableName()`（"这份译文整体上有没有名字"，与 `readableValue` 同白名单口径）。
- ⚠️ **严格白名单是 fail-closed**：缺 `reviewStatus` **不**放行（否则"后端漏填/旧数据"会被当成已校对显示出来）。后端公开读接口已只返回 `reviewed` 行，前端这层是**纵深防御**（设计 §1.2 要求两层过滤）。
- ⚠️ 本模块**无运行时副作用、不 import `lib/api.ts`**（后者顶层 `import i18n` + `new ApiClient()`）：`lib/news.ts` / `lib/cases.ts` / `lib/catalog.ts` 会被服务端组件（详情页、`sitemap.ts`、首页 `LatestNews`）import，不能顺带初始化浏览器端单例。
- 守卫：`lib/translations.test.ts`（**25 用例**）。

#### lib/translation-form.ts（「多语言表单模型」↔「`translations` 请求体」公共原语）
四个后台表单都要做同一件事：把译文读进表单模型 → 用户在 10 语言里编辑 → 折回请求体。机制收敛到本模块，四个实体模块只声明"自己的字段集 + 主字段"。纯数据/纯函数、无副作用。
- **三条口径**：① **读进表单走 `translationEntry`（数据口径），绝不用 `pickTranslated`**——用后者会把"回退到的 en 值"当成"该语言自己的值"，10 种语言会被**全部填上**，提交时凭空造出 8 行不存在的译文；② **提交语义**：语言键**未出现**在模型里 → 后端不动该语言；主字段**非空** → upsert；主字段**为空串** → **删除该语言行**（`name` NOT NULL，"清空"只能是删行）；`zh`/`en` 不可删；③ **主字段必填**（`zh` 必填，产品创建额外要求 `en`），前端提前拦——只依赖后端 400 的文案是英文码、用户看不懂。
- 导出：`readForm` / `withField` / `langFields` / `emptyLangFields` / `isBlank` / `isFilled` / `validatePrimary`；类型 `TranslationForm` / `LangFields` / `TranslationFieldSpec`（**`toPayload` 不在这里**，由各实体的 form-mapping 模块提供）。

#### `{product,series,news,case}-form-mapping.ts`（四实体的字段集声明）
每个模块只声明"该实体有哪些字段、哪个是主字段、创建时哪些语言必填"，并导出 `toForm` / `toPayload` / `validate`：
- `lib/product-form-mapping.ts`：`name` + `description`，主字段 `name`，创建时 `zh`+`en` 都必填（延续旧 `nameCn`/`nameEn` 的 `@NotBlank` 不变量）。守卫 7 用例。
- `lib/series-form-mapping.ts`：`name` + `description`，主字段 `name`（另叠 `slug` 必填，见 §5.4）。守卫 9 用例。
- `lib/news-form-mapping.ts`：`title` + `summary` + `content`，主字段 `title`。守卫 7 用例。
- `lib/case-form-mapping.ts`：`title` + `description`，主字段 `title`。守卫 7 用例。

#### 其余模块（旧稿没有，按需查阅）

| 模块 | 职责 |
|---|---|
| `lib/contract.ts` | 契约原语（`Schemas`/`Contract`/`AssertTrue`/`IsAssignable`）。**只有类型、零运行时值**——服务端组件 import 它不会把 `i18n` 与 `new ApiClient()` 拖进 SSR。见 §6.2「API 契约类型」 |
| `lib/api-types.ts` | 由契约快照**生成**的类型（入仓，别手改） |
| `lib/server-api.ts` | **服务端取数唯一入口** `fetchApi`。SSR 页面都走它，不要在页面里裸 `fetch` |
| `lib/lang.ts` | 语言事实源：`SUPPORTED_LANGS`（10 个，顺序即后台面板渲染顺序）/ `LANG_LABELS`（各语言**自称**，供后台逐语言标注）/ `DEFAULT_LANG='en'` / `RTL_LANGS` / `isRtl()` / `resolveLang()` / `persistLanguage()`（写 localStorage + `language` cookie）。⚠️ `SUPPORTED_LANGS` 与 `LANG_LABELS` 必须同步，`TranslationsPanel.test.tsx` 断言两者键集合相等 |
| `lib/translations.ts` | **多语言取值唯一原语**（`pickTranslated` 展示口径 / `translationEntry` 数据口径 / `hasReadableName`）。零运行时副作用、不依赖 `lib/api.ts`，可被服务端组件 import。见上方专节 |
| `lib/translation-form.ts` | 「多语言表单模型」↔「`translations` 请求体」公共原语（`readForm`/`withField`/`validatePrimary`…）。见上方专节 |
| `lib/{product,series,news,case}-form-mapping.ts` | 四实体的表单字段集声明 + `toForm`/`toPayload`/`validate`。见上方专节 |
| `lib/locale-dict.ts` | 语言元数据（各语言的本地名、国旗等） |
| `lib/navTheme.ts` | 导航栏透明态路由名单 `DARK_HERO_ROUTES`（**实底是默认**，名单是特权） |
| `lib/products-query.ts` | `/products` 服务端查询纯函数（B10 / OP-68）：URL ↔ 后端参数、页码 1 起 + 唯一 0/1 转换、排序白名单、系列 slug→id。见上方专节 |
| `lib/design.ts` | 设计档位复用取值（`BADGE_STYLE` 等），事实源是 `app/globals.css` |
| `lib/format.ts` | 日期/数字本地化格式化（按当前语言） |
| `lib/news.ts` / `lib/cases.ts` / `lib/catalog.ts` | 三份 DTO 镜像（**已改为契约派生**）+ 路径口径（`newsDetailPath` / `caseDetailPath` / `productsFilterPath`）。⚠️ **路径只能在这一处拼**，列表卡片与 sitemap 共用；就地拼错会交出一批 404 URL 而不报任何错。⚠️ `productsFilterPath` 的材质参数叫 `category`、收的是**后端材质码**（`product.material`，如 `steel`）而**不是**显示名（`materialName`）——参数对不上时列表页**静默退回全量**（B10 起该收敛在**服务端**：`app/products/page.tsx` 用 `isKnownMaterial` 判，不在字典里的代码不采用；旧客户端 `products.some(p => p.material === urlMaterial)` 判据已随服务端化移除），不报任何错。⚠️ **B10 / OP-68 起 `productsFilterPath` 还带 `search` / `sort` / `page`**（`page` 是 **1 起**、第 1 页省略；发后端的 0/1 转换在 `lib/products-query.ts#buildProductsApiPath`，全链路唯一）。⚠️ **B11 起显示名不再来自扁平字段**：`SeriesItem`/`CatalogProduct` 等携带 `translations`，名称/描述一律经 `lib/translations.ts#pickTranslated` 取值（旧的 `productDisplayName` / `seriesDisplayName` 的"除 zh 外一律回退英文"逻辑已被回退链取代） |
| `lib/contact-prefill.ts` | 联系表单预填：发起页**显式传 `?type=custom\|project`**，文案嗅探只作旧链接兜底 |
| `lib/authMode.ts` | 鉴权模式判定（生产同源走 Cookie / 本地跨端口走 localStorage Bearer） |
| `lib/image-optimization.ts` | **图片优化口径唯一入口**（OP-67 前置件）：`UNOPTIMIZE_REMOTE_IMAGES`（当前 `true`，即保持"远程图跳过优化"的现状）+ `isRemoteImage()` / `unoptimizeImage()`。⚠️ `unoptimized` 属性**只准写 `unoptimizeImage(...)`**——手写 `startsWith('http')`、或直接用 `isRemoteImage()`（它会绕过开关），都会让 A/B 的对照组与实验组混在一起、结论失真。守卫 `lib/image-optimization.test.ts`（负向扫描 + 按文件计数）。开关默认 `true`，等预发环境受控 A/B 再动 |
| `lib/sourceScan.ts` | 守卫共用扫描器（剥注释、收集 className 表达式），供 `design`/`rtl`/`a11y`/`image-optimization` 等守卫复用。`scan(matcher, optionsOrSkip?)` 第二参兼容旧的 token 级跳过函数，或传 `ScanOptions { dirs?, skipFile?, skip? }`（例：图片守卫临时把范围扩到 `lib/`）。⚠️ **别把 `lib` 写进 `SCAN_DIRS` 常量**——`lib/format.ts` 的 `pl: 'pl-PL'` 会命中 RTL 守卫的物理类分支。`stripComments` 删块注释时**保留等量换行**，否则守卫报出的行号会整体前移 |
| `lib/useFocusTrap.ts` | 焦点陷阱 hook（弹窗用） |

### 6.5 国际化 (i18n)

- **实现**：客户端 i18n(`'use client'`)，`i18next`+`initReactI18next`。`i18n/index.ts` **按运行环境分流**导出两个入口：**SSR** → `createRequestI18n(resources, lng)`（每请求新建独立实例，纯工厂、不碰单例、不设 `bootstrapped`）；**浏览器** → `ensureClientI18n(resources, lng)`（首次同步 `init`、后续增量 `addResourceBundle` 补齐，避免重复 init 报错）。语言包**按需加载**（见下条）；SSR 并发串语言的成因与修法见 §6.5.2。
- **语言包按需加载（OP-11 / D7）**：`i18n/index.ts` **不再静态 import 全部 10 个语言包**（否则 ~269KB 全打进首屏）。改为：根布局（`app/layout.tsx`，服务端）按 cookie 读到的语言 `await loadLocale(lang)` + `loadLocale('en')` 只取「当前语言 + en 回退」，作为 `resources` 经 `Providers` 的 props 交给客户端 i18n **同步初始化**——首屏即正确语言、**无英文闪烁**，且首屏 JS 不再含其余 9 个包。`loadLocale`（`i18n/loadLocale.ts`）用动态 `import` 映射，每个语言包是独立 lazy chunk（不进首屏）。运行时切到尚未加载的语言时，`LanguageSwitcher` 才 `loadLocale` 再 `addResourceBundle`（罕见操作，异步可接受）。
- **支持 10 语言**：`en`(English/GB)、`zh`(中文/CN)、`ru`(Русский)、`es`(Español)、`pt`(Português/BR)、`ar`(العربية/SA)、`he`(עברית/IL)、`pl`(Polski)、`sr`(Srpski/RS)、`uk`(Українська/UA)。语言白名单的唯一来源是 `lib/lang.ts#SUPPORTED_LANGS`（服务端 / 客户端 / 切换器三处共用），后台面板另用 `LANG_LABELS`。
- **初始语言**：根布局服务端 `cookies()` 读 `language` → `resolveLang()`（缺失/未知回落 `en`）；该语言作为 `lng` 随 `resources` 一起交给 `createRequestI18n`（SSR）/ `ensureClientI18n`（浏览器）初始化，SSR **即按该语言渲染**（带 cookie 的用户首屏即为本语言，不再先 en 后切换）。`fallbackLng: 'en'`、`interpolation.escapeValue: false`。
- **locale 命名空间**：`nav`、`auth`(含 positions/sources/errors)、`home`、`about`、`products`、`productDetail`、`productCategories`、`categories`、`cases`、`news`、`contact`、`download`(含 videos/catalog)、`emailCapture`、`footer`、`notFound`、`upload`。
- **SSR 同步**：`layout.tsx` 服务端 `cookies()` 读 `language` → 决定 `<html lang>`，并加载对应 `resources`；`Providers` 用 `initialLang` + `resources` 初始化（SSR 走 `createRequestI18n`、浏览器走 `ensureClientI18n`，取代原先的模块单例 `changeLanguage`，首屏即正确语言、无 hydration mismatch）；`LanguageSwitcher` 切换写 localStorage + cookie。（⚠️ 早期另有内联 `<script>` 写 `window.__NEXT_LANGUAGE__`，该全局**全仓只写不读**、且是 dev 下 404 那条 React 警告 `Encountered a script tag while rendering React component` 的唯一来源，OP-87 已删；**别再引入不带 `type` 的内联 `<script>`**，否则警告复发。）

> **SEO/SSR 语言范围（OP-23，2026-09-17 拍板）**：**SEO 只做 en**。`layout.tsx` 服务端按 cookie 解析语言（`lib/lang.ts` 的 `resolveLang`，`DEFAULT_LANG = 'en'`），10 种语言都能拿到正确的 SSR 首屏；但**爬虫不带 cookie，因此只会拿到英文页面**，且站点不存在 `/en`、`/zh` 路由，`alternates` 里也就没有 `languages`（hreflang）可声明。结论：`zh/ru/es/pt/ar/he/pl/uk/sr` 对搜索引擎不可见，属**有意接受的取舍**（要做多语言 SEO 需 `/[lang]/` 真实路由 + hreflang，见 §6.8 与 OP-38）。口径由 `lib/seo.test.ts` 双向守卫。

#### 6.5.1 RTL（阿语 / 希伯来语）

- **RTL 语言**：`ar`、`he`（`lib/lang.ts` 的 `RTL_LANGS` + `isRtl()` 是唯一事实来源）。
- **方向来源**：SSR 由 `app/layout.tsx` 输出 `<html lang dir>`；切换语言时由 `components/Providers.tsx` 运行时改 `document.documentElement.dir`。
- **布局口径**：方向类**一律用逻辑属性**——`ms/me`、`ps/pe`、`start/end`、`text-start/text-end`、`border-s/border-e`，内联样式用 `borderInlineEnd` 这类。全仓 57 处物理类已于 2026-09-15 换完（`text-left`→`text-start` 等）。
  - **唯一例外**：`components/admin/ProductForm.tsx` 的「主图」徽章用物理 `left-1/2 -translate-x-1/2` 居中（换 `start-1/2` 会在 RTL 偏半个元素宽），代码内已注释。
  - **守卫**：`lib/rtl.test.ts` 扫描 `app/` + `components/` 源码（先剥注释），出现物理方向类或物理内联样式即失败；例外须在 `ALLOWED_CLASSES` 登记并写明理由。
  - 已用 Tailwind v4.2.4 的 PostCSS 管道实测：负值逻辑类 `-start-4`/`-ms-1`/`-start-[9999px]` 会生成；而 `rounded-l/r`、`border-l/r`、`text-left` **仍是物理属性**，故必须被守卫拦下。
- **图标方向**：方向性箭头用 `rtl:rotate-180`（含 hover 位移镜像 `rtl:group-hover:-translate-x-1`）——逻辑属性无法替代"把箭头掉头"，这类 `rtl:` 变体**不是**待清理的补丁，别和定位类的 `rtl:` 混在一起删。
- **`manifest.ts` 的 `lang: 'en'` / `dir: 'ltr'` 保持不动**：按 Web App Manifest 规范，这两个字段描述的是**清单自身文字**（name/description 均为英文）的方向，不是站点 UI 方向；manifest 是静态路由、读不到 cookie，"站点支持 RTL"由 `<html dir>` 表达。文件内已加注释，避免被当成漏改。

#### 6.5.2 SSR 并发串语言（B11 修复，方案 A）

**症状**：并发请求下，某个 `ru` 请求会渲染成 `en`（双向）——实测 dev 环境约 **3%** 的请求串语言。

**根因**：模块级导出的 i18n **单例**上有一个**可变的** `language` 字段，`changeLanguage()` 改的正是它。浏览器每标签页只有一个用户，单例天然正确；但 **SSR 是一个 Node 进程并发服务多个请求**：请求 A(en) 在 `await` 处让出后，请求 B(ru) 调 `changeLanguage('ru')` 会改写 A 正在用的 `i18n.language`，于是 A 后续渲染（客户端组件在 SSR 期间读 `i18n.language`）读到 B 的语言。⚠️ 旧注释自称"避免不同请求的语言包互相污染"——它只覆盖了 **resources（语言包）**，**漏掉了「当前语言」这一项**，而事故恰恰出在这一项上。

**修复口径（`i18n/index.ts` + `components/Providers.tsx`）**：
- **SSR**：`Providers` 在 `typeof window === 'undefined'` 时调 `createRequestI18n(resources, initialLang)`——**每请求新建独立实例**，互不共享可变状态，彻底消除并发面。`resources` 内联时 `init()` 是**同步**的，返回后 `instance.language` 立即正确 → SSR 首帧即正确语言、无需 `await`。⚠️ **刻意不调用 `initReactI18next`**：那会改写 react-i18next 的模块级默认实例，反而把"请求级"破坏成"全局"；也**刻意不触碰模块单例、不设 `bootstrapped`**（本函数必须是纯工厂）。
- **浏览器**：仍用模块单例 `ensureClientI18n`（一个标签页一个用户、一次一种语言，单例天然正确；`LanguageSwitcher` 切语言改的正是它；`lib/api.ts` 等模块级使用者也继续用它）。⚠️ `ensureClientI18n` **仅客户端可调用**——它会改单例的 `language`，在 SSR 路径调用即重新引入本次修掉的并发 bug。
- 两个实例都经 `I18nextProvider` 用 React context 下发，因此所有 `useTranslation()` 调用点**零改动**即自动读到"本次请求/本标签页"的实例（react-i18next 17 的实例解析优先级：props → I18nContext → 模块级全局）。`typeof window === 'undefined'` 是 SSR 判据（客户端组件在 SSR 期间同样执行），语义与 `process.env.NEXT_RUNTIME === 'nodejs'` 等价。

**可复现证据（探针，不是单测）**：`klearvoy-web/scripts/i18n-ssr-concurrency.mjs`——**60 并发 × 4 轮 = 240 次**请求交替 `ru`/`en`，断言"客户端组件在 SSR 渲染出的文案"里出现该语言的标记串。三条硬判据（缺一条就假绿）：① **不看 `<html lang>`**（它由 cookie 在 SSR 输出、**恒正确**，用它断言永远 0 失败）——必须断言客户端组件在 SSR 渲染的文案（取 `productDetail.customizationAvailable` 的 en/ru 文案，`ProductDetailClient` 用 `i18n.language` 决定，正是 bug 现场）；② **取语言包里的标记串**（不是库里的产品名，否则探针要先插 ru 译文才能跑、很脆）；③ **防空转前置断言**（先单线程抓一次确认标记串确实在渲染区，否则"错误语言计数=0"可能只是"标记串压根不在 HTML 里"）。另需**剥掉 `<script>`**（Next 会把整份 `resources` 序列化进 `self.__next_f.push`，那里同时含 en/ru 文案）。退出码：`0`=无串语言 / `1`=有串语言 / `2`=前置断言失败（探针无效，别信结果）。用法 `I18N_PROBE_BASE_URL=http://localhost:3100 node scripts/i18n-ssr-concurrency.mjs`。

**⚠️ 探针的两条硬约束（QA 实测 2026-09-21，比数字本身更重要）**：
- **(a) 跑探针必须冷启动 dev server**：把 `Providers` 的 SSR 分支改回 `ensureClientI18n` 后，**不重启** dev server 直接跑探针 → **`0/240`（exit 0，假绿）**；kill 掉 dev server 重启后同一个探针 → **`29/240`（exit 1）**。含义：`next dev` 的热更新**没有**把这个改动应用到已编译的页面上——**"改完代码直接跑探针看 `0/240` 就算通过"这种验证方式是不可靠的**。
- **(b) 单次 `0/240` 不足以作为"无 bug"的证据**：QA 在 buggy 态三次冷启动跑，波动极大——`60×4` → **29/240**、`60×4` → **1/240**、`120×4` → **34/480**（都 exit 1）。第二次只有 `1/240`，与脚本注释自陈的"20 并发偶发 `0/240`"是同一弱点、只是阈值更高。→ **口径：探针必须先能红（证伪实验），且"修复态绿"要多次跑**（本次修复态 `0/240` 与 `0/480` 两次都是 0）。
- **证伪实验（"探针能红"的唯一实测证据）**：把 `components/Providers.tsx` 的 SSR 分支**手工改回** `ensureClientI18n` → **冷启动** dev server → 探针得 **`29/240`**，样例行：`例：cookie=ru 的响应渲染区里没有「Доступна кастомизация」，却出现了「Customization Available」`；复原方式**手工改回**（**不用** `git checkout --`），并用 `git hash-object components/Providers.tsx` 证明改前/改后都是 `1ff554da5f15c026ed885d93214db035f0aab982`。

**守卫**：`lib/i18nSsrIsolation.test.ts`（3 用例，锁"`createRequestI18n` 是纯工厂、不碰单例/不设 bootstrapped"）+ `i18n/request-i18n.test.ts`（5 用例，锁请求级实例互不干扰）。

### 6.6 管理后台

#### 布局 (`app/admin/layout.tsx`)
- 整个 admin 段被 `AdminRoute` 包裹；`.admin-dark` 容器(CSS 变量实为 Bento 2.0 浅色配色)。
- 桌面端侧边栏在 flex 流中(不覆盖内容)，移动端 fixed overlay+drawer。
- 顶部 sticky header：汉堡菜单、返回网站链接、用户名/角色、头像(首字母)、退出(二次确认 modal)。
- 主内容区 `max-w-[1440px]` + `animate-pageEnter`。

#### 各管理页面（共 13 个）

| 路由 | 职责 |
|---|---|
| `/admin` | 仪表盘：4 KPI 卡(产品/联系/用户/系列+本月增量)、近 6 月趋势柱状图、最近产品/联系列表；并行 fetch 聚合 |
| `/admin/products` | 列表：分页(PAGE_SIZE=10)、搜索、分类过滤、排序、多选批量删除、复制、图片预览 modal |
| `/admin/products/new` | 新增：包装 `ProductForm`（名称/描述走 `TranslationsPanel` 10 语言），提交后跳 `?created=1` |
| `/admin/products/[id]/edit` | 编辑：先 fetch 填充 `ProductForm`(`key={id}` 强制重挂载)；处理无效 ID/加载/错误三 fallback |
| `/admin/contacts` | 按状态过滤(PENDING/PROCESSING/COMPLETED)；打开详情自动 PENDING→PROCESSING；可回复+改状态+删除 |
| `/admin/users` | 列表 + 启用/禁用 toggle + 改角色(USER/ADMIN) |
| `/admin/dict` | 3 Tab(series/material/install)统一 CRUD 接口映射。⚠️ **series 的名称/描述已迁到 10 语言**（`SeriesResponse` + `TranslationsPanel`），**且 `slug` 必填**——`normalizeSlug` 只允许 `[a-z0-9-]`，纯中文名生成不出 slug 会 400（见 §5.4 / §5.6.3），故系列新增/编辑必须手填英文 slug |
| `/admin/cases` | 列表 + 编辑表单(title/desc/sector/image/status/sortOrder)；标题/描述走 `TranslationsPanel` 10 语言（旧的 `titleEn`/`descEn` 扁平字段已删） |
| `/admin/news` | 列表 + 编辑表单(featured/sortOrder/publishedAt/category)；标题/摘要/正文走 `TranslationsPanel` 10 语言 |
| `/admin/translations` | **翻译管理独立页（B11 第 7 批）**：顶部 provider 状态条（`enabled=false` 时禁用生成按钮，别让用户点了才吃 503）、四实体 Tab（产品/系列/新闻/案例）、每条显示 10 语言的**覆盖 + 状态**（已校对/草稿/未填写）、生成机翻（`force=true` 二次确认）、逐语言校对通过/撤销、跳转编辑页；**生成结果完整展示** `generated`/`skippedReviewed`/`failed`/`usage`（尤其 `skippedReviewed`——只报"成功"会让运营误以为全翻了）。取数走 `lib/useAdminFetch`；语言状态走 `translationEntry`（数据口径，草稿也要能看见/校对） |
| `/admin/files` | 分页+搜索+类型过滤(image/video/document)，grid/list 视图切换 |
| `/admin/settings` | 分组(SITE/UPLOAD/SECURITY)编辑+保存 |
| `/admin/logs` | 操作日志：分页 + `action` / `targetType` 过滤，按 `createdAt` 倒序。⚠️ 旧稿的 §10 曾记"该路由缺失、侧边栏悬空链接"——**已修复** |

> **取数口径（OP-12，v2.27）**：上表 13 个页面的"进入页面即取数"**一律走 `lib/useAdminFetch.ts`**——
> `loading` / `error` / 过期响应丢弃 / `reload` 由该原语统一提供，页面只描述"取什么"（`load`）与
> "什么时候该重新取"（`deps` 原始值数组）。**不要再在页面里手写 `useEffect` + 带 setState 的取数函数**
> （那会重新需要 `eslint-disable react-hooks/set-state-in-effect`，守卫 `lib/noEffectSetState.test.ts` 会拦）。
> 列表数据的编辑态尽量**派生**而不是再存一份 state（settings 的编辑态、产品编辑页的初值都已按此改）。

### 6.7 前端认证机制

1. **登录**(`/login`)：`apiClient.login` → 后端返回 `{accessToken, user}` → `useAuth().login(token,user)` 写 state + localStorage；生产同源由 httpOnly cookie 处理。
2. **持久化**：`AuthProvider` 初始化从 localStorage 恢复，`isValidUser` 校验。
3. **路由守卫**(`AdminRoute`)：`useEffect` 若 `!isAuthenticated`→`/login`；若 `!isAdmin`→`/`；过渡态 spinner/"权限不足"卡片。
4. **会话校验**：`checkAuth()` 调 `/api/auth/me` 刷新；失败 logout。
5. **登出**：`logout()` 先 `apiClient.logout()`(清后端 cookie)→clearAuth；admin 有二次确认 modal，确认后 `window.location.href='/'`。
6. **角色判定**：`isAdmin = user.role === 'ADMIN' && !!token`。
7. **Token 续期**：`apiClient.handleResponse` 检测 `X-New-Token` 自动更新 localStorage。
8. **Navbar 联动**：`isAuthenticated` 显示欢迎语；`isAdmin` 显示 Admin 链接；提供退出。

### 6.8 SEO 与结构化数据

> **语言口径（OP-23，2026-09-17 拍板）**：**SEO 只做 en**。站点不存在 `/en`、`/zh` 这类语言路由
> —— 语言由客户端 cookie 切换，同一个 URL 按 cookie 返回不同语言；爬虫不带 cookie，而
> `lib/lang.ts` 的 `DEFAULT_LANG = 'en'`，所以搜索引擎**永远只拿到英文页面**（`html lang="en"`
> + 英文 title/description）。zh 及其余 9 种语言对搜索引擎不可见，这是有意接受的取舍。
> 因此 `layout.tsx` 的 `alternates` **只有 `canonical`，没有 `languages`（hreflang）**——
> 给"只有一套 URL"的站点声明 hreflang 等于让爬虫去抓不存在的路径。
> 要让多语言可被单独收录需 `/[lang]/` 真实路由 + hreflang + 各自 canonical（**OP-38，记为不采纳**）。
> 口径由 `lib/seo.test.ts` **双向**守卫：没有 `app/[lang]/` 就不许出现 hreflang，
> 有了就必须出现——免得"加了路由忘了声明"这种半成品上线。

- **metadata**(`layout.tsx`)：`title.template='%s | Klearvoy'`、description、**15 个** keywords、`metadataBase`、`alternates.canonical`（**无 `languages`**，见上）、`robots`(index/follow+googleBot)、`openGraph`(1200x630)、`twitter`(summary_large_image)、`icons`、`verification`(Google/Bing 预留)。`viewport` 单独导出含 `themeColor`。跨页共享的 `openGraph`/`twitter` 片段在 `app/shared-metadata.ts`（Next 对 metadata 是**浅层合并**，页面自己写了 `openGraph` 就会整块覆盖父级）。
- **内联 JSON-LD**(`layout.tsx` head)：`Organization`(logo/foundingDate 2010/contactPoint 佛山/+86-198-7859-9413/sameAs LinkedIn+Twitter)、`WebSite`(SearchAction→`/products?search=`)、`BreadcrumbList`(Home/Products/Contact)。
- **JSON-LD 输出点**：**13 个 `<script type="application/ld+json">` 块，分布在 8 个文件**（`layout`×2、`about`、`cases`、`cases/[id]`×2、`news`、`news/[id]`×2、`products/[id]`×2、`series/[slug]`×2），各自带页面级条件。实际用到的 `@type`：Organization×5、BreadcrumbList×5、ItemList×3、CollectionPage×2、Article×2、WebPage×2，以及 Product / WebSite / Brand / ContactPoint / PostalAddress / QuantitativeValue / Thing 各 1。<br>⚠️ 旧稿记"7 处内联"且断言 `Article` 变体"没有合法数据源"——**两句都过期了**：OP-09 之后 `/news/<id>`、`/cases/<id>` 有了真实正文与独立 URL，`Article` 由这两个详情页输出（列表页仍是 `CollectionPage`，不该输出 `Article`）；`/series/[slug]`（OP-24）也补了 2 块。**`components/JsonLd.tsx` 确已删除**（OP-16：0 引用；`FAQPage` 至今没有合法数据源）。
- **sitemap.ts**：静态页面列表 + 三类动态条目——全部 `/products/[id]` 与 `/series/<key>`（`size=500`）、`/news/<id>`、`/cases/<id>`。**每类各自独立降级**（后端不可达时只丢那一类，静态页照出），并过滤 `id <= 0` 的脏数据。路径用 `newsDetailPath` / `caseDetailPath` 产出而**不是就地拼字符串**——口径只能有一处，拼错会交出一批 404 URL 而完全不报错。**不声明 `alternates.languages`**（同上）。
- **robots.ts**：`userAgent:*` allow `/`、disallow `['/admin/','/api/']`；**单独禁止 `GPTBot` 全站**；`sitemap`+`host` 指向 SITE_URL。
- **manifest.ts**：PWA，name `Klearvoy Hardware Furniture`、`display:standalone`、theme_color `#171717`、3 icons(48/192/512)、categories `['business','manufacturing']`。
- **其他**：`template.tsx` 每次路由切换 `trackPageView`(GA SPA 上报)；`next.config` `compress: true` + `removeConsole`（**`experimental.optimizeCss` 已于 OP-42 移除**，它依赖停止维护的 critters）；`<meta name="google" content="notranslate">` 防自动翻译。
- **meta description 长度口径（≤ 160 字符，OP-97）**：`products` / `contact` / `seriesPage` 三条元描述都要
  在 **160** 字符以内（Google 桌面端 SERP 大约 155–160 开始截断，按像素宽度算、各语言略有差异）。
  ⚠️ 这条口径此前**没有守卫**——`lib/catalog.test.ts` 只校验**键存在**与**键位对齐**，值的**长度**不查，
  于是 2026-09-22 改稿时 7 个语种悄悄越线（最长 uk contact 190、pl 183、ru 179），只有人肉量才看得见。
  现由该文件的 `meta description 长度（SERP 截断线 160 字符）` 三条用例守住（含防空转）。
  ⚠️ `products.metaDescription` 是**双重用途**——既进 `app/products/page.tsx` 的 metadata，又被
  `app/products/ProductsClient.tsx` 当深色 hero 的**可见副标题**渲染，所以压长度时不能压成关键词堆砌。
  ⚠️ `seriesPage.metaDescription` 带 `{{series}}` 占位符，**渲染后的长度取决于数据库里的系列名**，
  静态查不到，所以只能查"模板 + 20 字符预留"（实测最长系列名 `1-Bar Handle Series` 19 字符）——
  那是**上界**而不是精确值。

### 6.9 设计系统

**口径的事实源**：`klearvoy-web/app/globals.css`（token 与 `.btn-*` 档位）、
`lib/design.ts`（复用取值）、`lib/design.test.ts`（守卫）、`lib/rtl.test.ts`（方向守卫）、
`lib/navTheme.ts`（导航栏透明态路由名单）、`lib/navTheme.test.ts`（其守卫）。
`klearvoy-web/DESIGN_SYSTEM.md` 是说明性文档（2026-09-16 已按 E 组设计统一批重写）。

- **灰阶**：只有 `zinc` 一条色带。冷灰 `gray-*` 整套 token 与映射已删除（`gray-900` 与
  `zinc-900` 亮度对比度仅 1.0:1、只看得出色相差异，页脚曾因此单独"发蓝"）。`--secondary`
  删除、`--border` 改 zinc-200。最深底 `zinc-950`、深色区块/页脚 `zinc-900`、
  浅底 `zinc-50`、边框 `zinc-200`。
- **强调色**：`--accent: #C4A484`（黄铜，用于 eyebrow 刻线 / 导航下划线）+
  `--accent-hover: #A8895F`（同色相加深档）。此前的第二种金 `--accent-dark: #B8860B`
  已删除。**黄铜底必须配 `text-zinc-900`**（白字仅 2.34:1 不达 AA；zinc-900 字 7.58:1）。
- **语义色**：成功 `emerald-50/600`、警告 `amber-50/100/700`、错误 `red-50/100/700`。
- **徽章/标签**：单色 `bg-zinc-100 text-zinc-700`，由 `lib/design.ts` 的 `BADGE_STYLE`
  单一提供（案例页行业 + 新闻页分类共用）；六彩 pastel 配色表已删除。
- **字体**：全站 Inter（`--font-sans`）。摆设性 `--font-heading`（与 sans 同值）已删除。
  base 层 `h1~h6` 字重 **600**（后台 admin 的 `h1` 仍 700，属密集工具界面的另一套约定）；
  `h1,h2` 直接生效 `text-wrap: balance`（自定义 `.text-balance` 与内置工具类重复，已删）。
- **档位**：圆角**只有两档**——`rounded-full`（胶囊/圆形/徽章/小元素）与 `rounded-2xl`
  （卡片/面板/输入框/按钮/缩略图）；图标字重统一 `bold`（在 `components/icons` 内决定，调用点不得自传 `weight`）；视口单位统一 `min-h-dvh`。
- **按钮档位**（`@layer components`，均带 44px 命中区与 focus-visible 焦点环）：
  `.btn-primary`（深色实底）/ `.btn-secondary`（白底描边）/ `.btn-ghost-dark`（深色底上的透明描边）。
  放在 components 层是有意的：Tailwind v4 层序为 `theme → base → components → utilities`，
  所以 `className="btn-secondary bg-white"` 里的工具类仍可覆盖。
- **CSS 变量**：前台 `--background/foreground/primary/accent/accent-hover/cta/border/card-bg`；
  后台 `--admin-bg(#f9fafb)/--admin-bg-card(#fff)/--admin-text(#18181b)/...` + 状态色
  `--admin-blue/green/amber/purple`(含 `-bg` 半透明变体)。
- **`@theme inline`**：把 CSS 变量映射为 Tailwind color/font tokens。
- **工具类**（`@layer utilities`）：`.transition-smooth`、`.animate-pageEnter`、`.line-clamp-2/3`、
  `.skip-link`；`.btn-*` 三档在 `@layer components`。
  （`.animate-float` / `.animate-pulse-slow` / `.gradient-text` / `.glass-effect` / 自定义
  `.text-balance` 等 0 引用类已清理。）
- **公开页表单控件的焦点环**：`globals.css` 的 `main :is(input, select, textarea):focus-visible`
  → `outline: 2px solid rgba(24,24,27,0.55)`（对白底 3.87:1）。**别给这些控件写 `outline-none`**
  （utilities 层会盖掉它）。`.btn-*` 的焦点环外层是 `rgba(24,24,27,0.55)`（3.89:1）。
- **Admin 工具类**：`.admin-dark`、`.admin-card`、`.drawer-overlay`、`.admin-dark tbody tr:hover`（表格行悬停）。
- **后台焦点环**：由 `globals.css` 一条作用域规则统一提供——
  `.admin-dark :is(a, button, input, select, textarea, [tabindex]):focus-visible` →
  `outline: 2px solid var(--admin-blue); outline-offset: 1px`（`--admin-blue` #2563eb 落白底 5.16:1）。
  **后台源码里不许写 `outline-none`/`outline-hidden`**：它们在 `@layer utilities`，
  层序 `theme→base→components→utilities` **后面的层赢、与选择器优先级无关**，写一个就盖掉规则
  （此前 29 处控件因此"Tab 过去看不到焦点"）。用作用域规则而非逐控件挂类名：后者要改 29 处、
  且新控件照样会忘。
- **后台悬停一律用 CSS**：不要 `onMouseEnter`/`onMouseLeave` 直接改 `style` ——
  内联样式优先级最高，会挡住所有 CSS 状态。表格行由 `.admin-dark tbody tr:hover` 统一提供，
  其余挂 `hover:bg-[var(--admin-bg-hover)]` 这类任意值类；会改文字色的要把基色从内联搬进 className。
  `Sidebar` 的 `setHovering` 是**布局逻辑**（悬停展开）不是样式，保留。守卫在 `lib/design.test.ts`。
- **后台 auth 水合**：`AdminRoute` 必须**等 `isLoading` 落地再判定**。React effect 子先父后，
  `AdminRoute` 的 effect 跑在 `AuthProvider` 读 localStorage / 向后端查当前用户之前，
  不等就会把有效会话硬刷新当成"未登录"踢回 `/login`（生产走 Cookie 需等网络请求，必然撞上）。
  守卫 `components/AdminRoute.test.tsx`：**它挂的是真实的 `AuthProvider`，不是 mock 的 `useAuth`**——
  要锁的就是"谁先跑"，把 `isLoading` 当成入参传进去正好绕开它。改这块时别把它简化成 mock。
- **导航栏透明态**（`lib/navTheme.ts`）：导航栏未滚动时透明、白字，**只在"背后是深色 hero"
  的页面成立**。`DARK_HERO_ROUTES` 列出这 7 个路由（`/`、`/about`、`/products`、`/cases`、
  `/news`、`/contact`、`/download`），**实底是默认**——这样新页面忘了登记只会"不够飘逸"，
  不会"导航栏看不见"（实测白字落 `#f9fafb` 上仅 1.03:1，`/privacy` 与 `/products/[id]` 都漏过）。
  匹配**精确**不做前缀（`/products` 有 hero、`/products/[id]` 没有）。无 hero 的页面里
  导航栏是 `fixed` 且不透明，`ClientLayout` 给 `<main>` 加 `pt-20` 让位
  （= 实底高度 80px = `py-3`×2 + `h-14`；改高度要同步 `NAV_OFFSET_CLASS`）。
- **响应式断点**：375 / 768 / 1024 / 1440。
- **反模式**：禁 emoji 图标（用 SVG）、禁 hover 布局偏移、禁冷灰 `gray-*`、
  禁浅底 `zinc-400`（**有守卫，见下**——这条口径长期"只有文档、没有守卫"，代价是手工改过 11 处、
  之后又在 `/products` 搜索框漏了 2 处）、禁黄铜底白字、禁混用圆角档位、禁 `min-h-screen`、禁物理方向类。
- **图标**：唯一来源 `components/icons/index.tsx`（**47 个具名组件**），**内部包装 `@phosphor-icons/react/dist/ssr`**，
  字重统一取 `bold`。页面/组件里不再手写 `<svg>` 图标——守卫 `lib/icon.test.ts` 拦 `viewBox="0 0 24 24"`
  的内联 svg（Phosphor viewBox 是 256，手写 24 视口图标已归零，守卫为绝对规则）。
  尺寸走 `size` prop、颜色走父级 `text-*`、默认 `aria-hidden="true"`；
  **方向性图标内置 `rtl:rotate-180`** 并用逻辑方向命名（`ChevronStart`/`ChevronEnd`）。
  非图标的手写 svg（语言旗帜 `0 0 30 20`、播放键/进度环 `0 0 20 20`、多路径插图）不受管辖，
  故守卫无需白名单。调用点不得自传 `weight`——档位在模块内统一决定（`lib/design.test.ts` 守卫拦）。
- **守卫**：`lib/design.test.ts`（**19 用例**）拦冷灰类名 / 非档位圆角 / `min-h-screen` /
  调用点自传 weight / 已删 token / 黄铜底白字 / **删了 outline 不给焦点环** /
  **后台写 `outline-none`**（会盖掉作用域规则）**+ 该规则必须仍在** / **焦点指示色比 zinc-500 浅** /
  **浅底写 `text-zinc-400`**（**登记制**：只许出现在登记过的深色底文件里，且每文件出现次数必须与
  登记值**完全相等**——多了要改 `text-zinc-500` 或登记 + 写明底色为何是深的，少了要同步调小，
  免得登记表变成假数；另配一条"同一个 `className` 表达式里浅底类名与 `text-zinc-400` 并存"的
  确定性规则——按**整块 `className` 表达式**判、**不按行**，因为模板字符串与条件分支会把两者拆到
  不同行、按行扫命中数为 0） /
  **后台用鼠标事件直接改 style**；`lib/rtl.test.ts`（4 用例）拦物理方向类；
  `lib/icon.test.ts`（3 用例）拦手写图标；`lib/navTheme.test.ts`（6 用例）拦"导航栏透明态名单 ↔ 页面源码"
  脱节；`lib/noEffectSetState.test.ts`（4 用例）拦"取数又走回 `set-state-in-effect` 白条"（含"11 个后台页必须仍引用 `useAdminFetch`"）；
  `lib/a11y.test.ts`（4 用例）拦"`<button>` 包住块级/标题元素"以及**整卡入口的覆盖式形状**
  （绝对定位铺满 + `aria-label` + 自闭合——**关键在形状不在标签名**，OP-09 起整卡入口是 `<Link>`）；
  `lib/detail-pages.test.ts`（8 用例）拦详情页接线四件事（路由存在 / 段下无段级 `loading.tsx` /
  详情页非客户端组件且必须 `notFound()` / 覆盖式链接数 == 详情路径调用数）；
  `lib/emailPattern.test.ts`（2 用例）拦"邮箱正则又被手写一份"——扫 `app`/`components`/`lib`，
  **只放行定义处 `lib/useFormState.ts`**（按相对路径精确匹配），带防空转断言。
  前两者的扫描器共用 `lib/sourceScan.ts`（`noEffectSetState` 刻意**不**去注释——要抓的东西就在注释里）。
  **别把守卫关掉**——那等于把口径退回成口头约定。
- **组件级测试（2026-09-20 补齐 OP-56 遗留的"表单校验"那一层）**：`app/login/page.test.tsx`（6）、
  `app/register/page.test.tsx`（5）、`app/contact/ContactClient.test.tsx`（4）。断言用**可访问名**
  （`getByLabelText` / `getByRole('alert')`），不用 `container.querySelector`；contact 那条专门比对
  **错误行的 `id` 与输入框 `aria-describedby` 互相指向**，而不只是"有 `role="alert"`"。

  > ⚠️ **上列用例数是 2026-09-18 实跑 `vitest` 得到的**（design 16 / rtl 4 / icon 3 / navTheme 6 /
  > noEffectSetState 4 / a11y 4 / detail-pages 8 / useAdminFetch 6）。**不要用 `grep -c "it("` 数**——
  > 同样的文件用 grep 会数出 26 / 4 / 5 / 6 / 10 / 5 / 16 / 6：`it(` 也出现在注释、字符串与
  > 表格驱动的用例名里。**用例数一律以实跑输出为准。**

### 6.10 组件依赖关系

（合并自旧版维基 §6「前端依赖」）

```
app/layout.tsx
    └─ Providers (i18n + AuthProvider)
         └─ ClientLayout (Framer Motion)
              └─ page.tsx / 子路由
                   ├─ components/layout (Navbar/Footer)
                   └─ lib/api.ts + lib/auth.tsx
```

**组件依赖**：
- `AdminRoute` → `useAuth()`
- `Navbar` → `useAuth()` + `useTranslation()`
- `ProductForm` → `apiClient`（字典/产品接口）
- `FileUpload` → `apiClient.uploadFile()`（multipart `POST /api/files/upload`，XHR 带 `upload.onprogress`）

---

## 7. 前后端协作与数据契约

### 统一响应格式

后端所有响应包装在 `ApiResponse<T>`（6 字段）：

```json
{
  "success": true,
  "message": "登录成功",
  "description": null,
  "data": {...},
  "timestamp": "2026-09-07T10:00:00Z",
  "path": null
}
```

前端 `ApiResponse<T> = { success, message, data? }`（仅消费 3 字段）；分页 `PageResponse<T> = { content, totalElements, totalPages, size, number, first, last, empty }`。

### 多语言译文的数据契约（B11 / OP-69）

四实体响应都带一个 `translations` 映射（键=语言码，值=该语言的条目），**恒为对象**（无译文时后端给 `{}`，不是 `null`），且**只含真实存在**的语言行（未翻译的语言不出现键 → 前端走回退链）。**公开读接口只返回 `review_status='reviewed'` 的行**（`draft` 对前台视同不存在，见 §5.3），**管理端读接口不过滤**（草稿要能被看到、编辑、校对）。

| 响应 DTO 的 `translations` 值 | 字段 | 必填 | 可空 |
|---|---|---|---|
| `ProductTranslationResponse` | `name` / `description` / `reviewStatus` | `name` | `description` |
| `SeriesTranslationResponse` | `name` / `description` / `reviewStatus` | `name` | `description` |
| `NewsTranslationResponse` | `title` / `summary` / `content` / `reviewStatus` | `title` | `summary` / `content` |
| `CaseTranslationResponse` | `title` / `description` / `reviewStatus` | `title` | `description` |

另有 `ProductResponse.seriesTranslations`（反规范化的系列译文，值同 `SeriesTranslationResponse`）——⚠️ 它也必须过公开读的 `reviewed` 过滤（`stripUnreviewedSeriesTranslations`），否则"未校对内容不上前台"这条不变量会从这条侧路被绕过（见 §5.3）。

- ⚠️ **可空性判据只有 DDL 一条**（列允许 NULL 才标 `@Schema(nullable = true)`）：`name`/`title` 是 **NOT NULL**（"存在一行 = 该语言有标题"，保证 `<h1>` 不为空），描述/摘要/正文**可空**（空描述是合法状态）。
- ⚠️ **本契约是 OpenAPI 3.1.0**，而 3.1 **删掉了 `nullable` 关键字**——可空表现为 `"type": ["string","null"]`，断言 `.nullable` 会永远报 PathNotFound（看起来像"注解没生效"，后端侧那条断言当初就这么走偏过）。
- ⚠️ **嵌套引用必须显式换成本地严格版**：生成产物里 `translations` 的值是 `components["schemas"]["XxxTranslationResponse"]`（**全可选**）——`Map<String,X>` 的 `additionalProperties` 值 `$ref` 会被生成器降级。故 `lib/api.ts` 把它重包成 `Record<string, ProductTranslationEntry>`，`lib/contract.ts` 定义 `ProductTranslationEntry = Contract<Schemas['ProductTranslationResponse'], 'name'>`（News/Case 用 `'title'`）。不重包就会"外层严、嵌套松"地静默退化。

**前端取值口径**（两套，不可互换，见 §6.4）：公开页一律走 `lib/translations.ts#pickTranslated`（**展示口径**：回退链 请求语言→en→zh + 严格白名单只保留 reviewed）；管理端编辑/预览走 `translationEntry`（**数据口径**，草稿也要能编辑）。

### 认证契约

- 双通道：`Authorization: Bearer <token>`(localStorage) + httpOnly Cookie `klearvoy_token`(防 XSS)。
- 滑动续期：后端 `JwtAuthenticationFilter` 在剩余半生命周期时下发 `X-New-Token` 响应头，前端 `handleResponse` 自动刷新 localStorage。
- 错误码翻译：后端返回机器码(`getCode()` 返回枚举名) → 前端 `translateErrorCode(code)` 用 i18n `auth.errors.<code>` 翻译。

### 文件上传流程（服务端中转，唯一路径）

```
1) 前端 → POST /api/files/upload（multipart/form-data：file + businessType [+ businessId] [+ sensitive]）
   ← 后端：类型/大小白名单 → FileMagicValidator 真实文件头校验 → AliOssUtil.upload → 落 FileRecord
   ← 返回 FileResponse（含 fileUrl；敏感文件不回传 URL）

2) 敏感文档（含密钥/凭据）→ GET /api/files/{id}/download-url（ADMIN）
   ← 返回 10 分钟限时预签名 GET URL，每次请求重新签发
```

⚠️ **2026-09-20 起不再有"客户端直传 OSS"这条链路**（原 `GET /api/files/presigned-url` + `POST /api/files/confirm` 已整体删除）。删除理由：① 前端**零调用方**（后台上传一直走 multipart）；② 服务端拿不到字节流就做不了真实文件头校验（魔数），而预签名 PUT **不签 `Content-Length`**，大小上限在签名层拦不住——等于一条"看着有能力、实际没人用且守不住"的路径；③ 它还是"传了却从不 confirm 的孤儿对象"的唯一来源，删掉后这个窗口在**结构上**关死。`AliOssUtil` 的**读**方向预签名（`generatePresignedDownloadUrl`）必须保留——它是私有桶文件的唯一入口。

### 文件类型限制

（旧版维基 §7.2 完整表并入；**2026-09-18 已按代码收敛**，见下方注）

| 业务类型 | 允许类型 | 最大 |
|----------|----------|------|
| avatar / products | jpg/jpeg/png/gif/webp | 10MB |
| videos | mp4/avi/mov/wmv/flv | 500MB |
| document | pdf/doc/docx/xls/xlsx/ppt/pptx/txt | 50MB |

> **注（2026-09-18 已核实，不再是"两版说法不一致"）**：以 `FileService` 的常量为准——
> `ALLOWED_IMAGE_TYPES = {jpg, jpeg, png, gif, webp}`（10MB）、
> `ALLOWED_VIDEO_TYPES = {mp4, avi, mov, wmv, flv}`（500MB）、
> `ALLOWED_DOC_TYPES = {pdf, doc, docx, xls, xlsx, ppt, pptx, txt}`（50MB）。
> 即**上表是对的**；§5.4 旧稿那句括号里漏掉的 `jpeg` / `docx` / `xlsx` / `pptx` 是错的（已在 §5.4 更正）。
> 另外 `businessType` 为其他/缺省时走"三组合并"分支，**上限按图片的 10MB**——这条旧稿两版都没写。
> 扩展名只是第一道；真实类型还要过 `util/FileMagicValidator` 的魔数校验。

---

## 8. 项目运行方式

### 8.1 环境要求

| 工具 | 最低版本 | 用途 |
|------|---------|------|
| JDK | 21 (LTS) | 后端运行环境 |
| Maven | 3.8+ | 后端构建（或用项目 wrapper） |
| MySQL | 8.0+ | 数据库服务 |
| Node.js | 20+ (LTS) | 前端运行环境 |
| npm / pnpm | 最新版 | 前端包管理 |

### 8.2 数据库准备

```sql
mysql -u root -p
CREATE DATABASE klearvoy_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

> 启动后端后，表结构与字典/演示数据由 **Flyway 迁移**（`db/migration/V1..V21`）自动完成——V1 基线建表、V2 系列英名与 slug、V3 用户 token 版本、V4 种子化字典/演示数据（INSERT IGNORE 幂等）、V5 文件敏感标记、V6 乐观锁版本列；**V7 建四张 `*_translations` 翻译表，V8~V11 分别把 products / series / news_articles / case_projects 的存量中英内容搬入并删除旧双语列**（B11 / OP-69，见 §5.5.1）；**V12 给三张内容表的默认排序列补索引**（架构评审 P0-3，纯 DDL 加索引、不改列不动数据）；**V13 建 8 张产品字典/译文表**（类目/风格系列/表面处理三组字典及其译文 + 材质·安装方式译文）、**V14 扩 `products` 列并建 3 张关系表**（`product_materials`/`product_finishes`/`product_variants`，并复活 `product_images`）、**V15 灌字典种子**、**V16 导入 2026 产品数据（209 条）**、**V17 回填变体安装方式与默认标记**、**V18 修 2026 产品图占位地址为真实 OSS URL**、**V19 修重号型号 LM.2003 的错位图**、**V20 回填 `files` 表幻影 `file_path`**、**V21 清除 15 条历史测试产品**；⚠️ **`V13~V21` 都不是 DDL 破坏性迁移**（无 `DROP COLUMN`/`DROP TABLE`），但 **`V21` 会删数据**（`DELETE FROM products`/`product_images`）。`schema.sql`/`data.sql` 均已删除。默认管理员由 `AdminBootstrapInitializer` 依 `ADMIN_EMAIL`/`ADMIN_PASSWORD` 环境变量幂等创建（`data.sql` 不含账号）。
>
> ⚠️ **V8~V11 是破坏性迁移**（`DROP COLUMN`，MySQL DDL 隐式提交、无法整体回滚），故拆成"V7 建表 + 四实体各自搬迁"以便逐个验证/逐个回滚、降低线上风险。⚠️ **迁移脚本不在测试覆盖内**（测试用 H2 + `ddl-auto=create-drop`，见 §5.11）——改 `db/migration/*.sql` 必须人工复核，跑绿了也不代表迁移可用。

### 8.3 启动后端

```bash
cd klearvoy-backend

# 1) 复制开发配置
#    ⚠️ 目标是 klearvoy-backend/config/application-dev.yml，**不是** src/main/resources/ 下
#    （application.yml 用 `spring.config.import: optional:file:./config/application-dev.yml` 导入；
#      放进 resources/ 既不生效、又会被打进 jar）
mkdir -p config
cp src/main/resources/application-dev.example.yml config/application-dev.yml
# 编辑 config/application-dev.yml 填入：spring.datasource.url/username/password、aliyun.oss.*、jwt.secret(≥32 字符)、jwt.expiration(默认 86400000=24h)

# 2) 运行（首次下载依赖）
mvn spring-boot:run
# 配合 DevTools，修改 src/main/ 下 Java 文件自动热重启
```

**验证**：`curl http://localhost:8080/api/auth/me` → HTTP 401，返回 `{"success":false,"message":"UNAUTHORIZED","description":"请先登录",...}` 即服务正常（未认证访问受保护接口返回 401 JSON）。

**默认管理员（启动时注入，示例命令合并自旧版维基 §8.2）**：`data.sql` 不含账号，启动前设置环境变量 `ADMIN_EMAIL` / `ADMIN_PASSWORD`：

```bash
ADMIN_EMAIL=admin@klearvoy.com ADMIN_PASSWORD=<你的密码> mvn spring-boot:run
```

**打包 JAR**：

```bash
mvn clean package -DskipTests
java -jar target/klearvoy-backend-1.0.0.jar
java -jar target/klearvoy-backend-1.0.0.jar --spring.profiles.active=prod
```

### 8.4 启动前端

```bash
cd klearvoy-web

# 1) 安装依赖
npm install

# 2) 配置环境变量（从 env 复制或新建 .env.local）
# NEXT_PUBLIC_API_URL=http://localhost:8080
# NEXT_PUBLIC_SITE_URL=https://www.klearvoy.com
# NEXT_PUBLIC_GA_ID=

# 3) 开发服务器
npm run dev

# 生产构建
npm run build
npm run start
```

### 8.5 访问地址

| 服务 | 地址 | 说明 |
|------|------|------|
| 前端官网 | http://localhost:3000 | Next.js 开发服务器 |
| 后台管理 | http://localhost:3000/admin | 需 ADMIN 账号登录 |
| 后端 API | http://localhost:8080 | Spring Boot 服务 |
| API 健康检查（无需认证） | http://localhost:8080/api/public/health | 探活；`/readiness` 带依赖检查 |
| API 受保护示例 | http://localhost:8080/api/auth/me | ⚠️ **需要认证**：未带凭证时**返回 401 才是正常的**（旧稿写"无需认证"是错的） |

### 8.6 测试与质量

```bash
# 后端测试
cd klearvoy-backend
mvn test                       # 全部
mvn test -Dtest=*ControllerTest
mvn test -Dtest=*ServiceTest

# 前端质量
cd klearvoy-web
npm run lint
npm run build
```

---

## 9. 部署与生产

### 9.1 服务器环境

- Vultr 法兰克福单实例 VPS（1 vCPU / 1 GB RAM / 25 GB SSD），Ubuntu 26.04 LTS x64。
- Nginx 反向代理 + HTTPS 终止。**站点配置的唯一事实源是 `deploy/nginx/klearvoy.conf`**（80 段只做 ACME 校验 + 301 跳 HTTPS；443 段含 TLS 与安全响应头）。证书用 `certbot certonly --webroot` 签发——**不要用 `certbot --nginx`**，它会改写站点配置、与模板里已有的 443 段重复。
- 安全响应头（OP-98）：HSTS / X-Content-Type-Options / X-Frame-Options / Referrer-Policy / Permissions-Policy，以及 **Report-Only 模式的 CSP**（观察零违规后再把头名改成 `Content-Security-Policy` 转强制）。
- 详细拓扑与操作见 docs/handbook/部署手顺.md（唯一部署手顺）。

### 9.2 后端生产建议

1. **JWT Secret**：`openssl rand -hex 32` 生成强随机密钥(≥32 字符)。
2. **Profile**：`--spring.profiles.active=prod`，敏感值由环境变量注入(`DB_USERNAME/DB_PASSWORD/OSS_*/JWT_SECRET`)。
3. **CORS**：`WebConfig` 中限制允许的 Origin（不要 `*`）。
4. **MySQL**：生产账号只授必要权限(非 root)，开启慢查询日志。
5. **OSS**：使用 RAM 子账号 AK，仅授指定 Bucket Put/Get/Delete。⚠️ 凭据只放 `/etc/klearvoy/env`（服务器）或 gitignore 覆盖的 `config/application-dev.yml`（开发机），**不要写进 PATH 或全局环境变量**——每个子进程都会继承，`env` 输出与崩溃转储都会带出去。prod 下凭据为占位符或空时 `OssCredentialProductionCheck` 会在启动打 ERROR：那时 `isConfigured()` 为假、服务层会静默走 dev mock，上传接口返回成功但文件根本没落到 OSS。
6. **JVM 参数**（1GB 内存机型，与 systemd 单元 -Xmx512m 一致；OP-58 修正旧稿 -Xmx2g）：
   ```bash
   java -Xms256m -Xmx512m \
        -XX:+UseG1GC \
        -XX:+HeapDumpOnOutOfMemoryError \
        -jar target/klearvoy-backend-1.0.0.jar \
        --spring.profiles.active=prod
   ```
7. **Systemd 守护**：`Restart=on-failure`。
8. **反代真实 IP 与限流扩展性**（合并自旧版维基 §8.2）：生产经 Nginx 反代 `/api/` 时必须设置 `proxy_set_header X-Real-IP $remote_addr`——后端登录限流与审计日志据此取真实客户端 IP，直连 8080 时相关头可被伪造。当前限流为**单实例内存实现**（`ConcurrentHashMap`），多实例部署需改用 Redis 集中计数。

### 9.3 Nginx 反代配置

**/api 反代片段（最小可用）**：

```nginx
location /api/ {
    proxy_pass         http://127.0.0.1:8080;
    proxy_set_header   Host              $host;
    proxy_set_header   X-Real-IP         $remote_addr;
    proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_set_header   X-Forwarded-Proto $scheme;
    proxy_read_timeout 300s;  # 大文件上传超时
    client_max_body_size 500m;
}
```

**完整反代模板**（合并自旧版维基 §9.1；`alias` 路径按实际部署目录调整）：

```nginx
# 静态资源
location /_next/static/ {
    alias /var/www/klearvoy-web/.next/static/;
    expires 30d;
}
location /assets/ {
    alias /var/www/klearvoy-web/public/assets/;
    expires 7d;
}

# Next.js
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}

# Spring Boot API
location /api/ {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 300s;
    client_max_body_size 500m;
}
```

### 9.4 前端部署

- `npm run build` 产出 `.next/`，由 Nginx 托管静态资源 `.next/static`，动态路由走 Next.js 进程(`npm run start` 或 PM2/systemd 守护)。
- 生产同源时前后端同域，由 httpOnly Cookie 处理鉴权，避免跨端口 cookie 问题。
- `CNAME` 指向 GitHub Pages 自定义域名（若使用 Pages 托管静态资源）。

---

## 10. 已知问题与注意事项

> 本节原为"代码审查中发现的待改进点"清单（写于 2026-09-07）。**2026-09-18 全量复核时逐条实测**，10 条里 **7 条已经解决**——旧稿的"已知问题"已不能直接当待办用，故按实测状态重排。

### 10.1 仍在的（实测 2026-09-18；B11 后 2026-09-21 复核）

1. **`--admin-cyan` 命名漂移**：`app/globals.css` 里仍以 alias 形式保留 `--admin-cyan: #2563eb`（注释写明"旧名映射到新值，供后台仍在用的读取"），`app/admin/users/page.tsx` 仍引用它。**能跑、只是名字骗人**（叫 cyan 实际是蓝）。
2. **后台"暗色"实为浅色**：`DESIGN_SYSTEM.md` 与类名 `admin-dark` / `admin-glow-cyan` 沿用旧暗色语义，CSS 变量早已是 Bento 2.0 浅色调色板。改名的代价（几十处类名 + 文档）大于收益，**有意保留**。
3. **`lib/api.ts` 里已无本地可空重包**（2026-09-20 收口）：旧稿写的"两处"、次稿写的"一处"都已不成立——`UserResponse` / `ContactResponse`（2026-09-19）与 `FileResponse`（2026-09-20）先后按数据库列约束补上 `@Schema(nullable = true)`（见 §7），前端现在**零**本地可空声明，可空性只有契约一个来源。本地只剩"补必填"这一件事（`Contract` 的第二个参数）。⚠️ B11 新增的 `translations` 映射沿用同一口径：`name`/`title` 由 `Contract<…, 'name'|'title'>` 补成必填，不引入新的本地可空声明。
4. **本地仓库卫生**：`logs/`（约 2MB 排查产物）与 `klearvoy-backend/*.sql`（两份含哈希/真实联系方式的备份）**仍在工作区**，应移出仓库目录。属"动本地文件"的人工事项，不由代理执行。
5. **测试覆盖的真正盲区**（旧稿那份清单已不成立，见 §5.11）：Flyway 迁移脚本本身（**B11 的 V7~V11 尤其要人工复核**，它们是破坏性 `DROP COLUMN` 迁移）、`OssCleanupService` 的真实 OSS 交互、**机翻上游的真实 LLM 调用**（测试走 `MockTranslationProvider`）、运维侧（systemd / Nginx / 证书续期）。<br>**2026-09-23 补**：迁移的**幂等性**这一半已补上机器守卫——`scripts/check-migration-idempotency.mjs`（CI 的 `docs` job）静态拦截"`INSERT INTO` 一张带 `UNIQUE KEY` 的表却不带 `WHERE NOT EXISTS`"（V8~V11 的 4 条数据搬迁已加守卫；DDL **有意保持原样**，列缺失时应报错而非静默跳过）；半途失败（`flyway_schema_history.success=0`）的应急处置见新增的《[迁移半途失败恢复手顺](./docs/handbook/迁移半途失败恢复手顺.md)》。⚠️ **但"迁移在真实 MySQL 上跑得通"这件事仍然没有自动化覆盖**——测试用 H2 + `ddl-auto=create-drop` + Flyway 关闭，上线前仍须人工过一遍 SQL 并先备份。
6. **敏感文件功能需私有桶**（**2026-09-23 更新：接线缺口已补齐**）：未配 `aliyun.oss.private-bucket-name` 时敏感文档上传会被**拒绝**（有意为之，避免静默存进公共桶）。⚠️ 此前 **prod 环境在物理上无法配置它**——`application-prod.yml` 里根本没有这个键，即使设了 `OSS_PRIVATE_BUCKET_NAME` 环境变量也**没人读**（键名对不上 = 等于没接），于是 prod 只能落到基线 `application.yml` 的 `your-private-bucket-name` 占位符 → `hasPrivateBucket()` 恒假。现已补上 `private-bucket-name: ${OSS_PRIVATE_BUCKET_NAME:}`（**带冒号的空默认值**：缺变量不阻断启动，只让敏感文档上传被拒 + 启动打一条 WARN；写成裸占位符会把整站挡在门外，代价不成比例）。**剩下的纯人工动作**：在 OSS 控制台建一个 ACL=private 的**独立**桶并把桶名填进 `/etc/klearvoy/env`。
7. **机翻子系统依赖外部 LLM 配置**（B11，**有意为之**）：`translation.enabled=false` / 未配时，生成端点返回 **503 `TRANSLATION_NOT_CONFIGURED`**（loud 优于 silent），后台翻译管理页据此**禁用生成按钮**。这不是缺陷而是"没配就明说"的取舍；未配置不影响已校对译文的前台展示。
8. **`sr`/`uk`/`pl` 等新语言的译文质量取决于机翻 + 人工校对**：迁移只搬入原有 zh/en（标 `reviewed`），其余 8 种语言靠机翻生成 `draft` 后人工校对；**未校对的 draft 对前台不可见**（走回退链），这是有意设计而非"缺内容"。

### 10.2 已解决的（旧稿仍列着，别照抄）

| 旧稿条目 | 实测结论 |
|---|---|
| ① `application.yml` 含真实 DB 密码 / JWT secret | ✅ **已解决**：现在全是 `${DB_PASSWORD:}` / `${JWT_SECRET:}` 环境变量占位，真实值放 gitignore 的 `config/application-dev.yml`（由 `optional:file:` 导入） |
| ② `/admin/logs` 路由缺失、侧边栏悬空链接 | ✅ **已解决**：`app/admin/logs/page.tsx` 存在，后台冒烟 13 页里包含它（且带分页断言） |
| ③ download 页 PDF 资源缺失（下载 404） | ✅ **已解决**：`public/assets/catalogs/` 下有两份 PDF（`closet-accessories.pdf`、`new-klearvoy-catalog-2026.pdf`）。⚠️ 这两份**都不对应任何产品系列**（OP-17） |
| ④ `react-hook-form` 声明未使用 | ✅ **已解决**：OP-53 已把该依赖从 `package.json` / 锁文件 / `node_modules` 三处一并删除（全站零 `import` 确认过）；三张表单的重复校验状态机**有意未重构**，属独立条目，不必先补回依赖 |
| ⑦ `klearvoy-web/env` 无扩展名且含密钥 | ✅ **已解决**：该文件已不存在，统一为 `.env.example`（占位符，入仓）+ `.env.local` / `.env.production*`（真实值，被 `.gitignore` 的 `.env*` 排除） |
| ⑧ 测试覆盖盲区（Auth/JWT/各 Service 无测试） | ✅ **已解决**：见 §5.11，现为 **67 个测试类 / 526 用例**，含 **12 个**真实容器集成测试 |
| ⑨ `setSecure(false)` 生产应改 true | ✅ **已解决**：改为读配置 `app.jwt.cookie-secure`（dev 缺省 `false`），`application-prod.yml` 里已设 `true`，也可用 `APP_JWT_COOKIE_SECURE` 覆盖（属性名是 `app.jwt.cookie-secure`，Spring 松散绑定只认 `APP_` 前缀；写 `JWT_COOKIE_SECURE` 会映射成 `jwt.cookie-secure`、无人读取，不报错也不生效） |
| ⑩ 管理员账号注入路径不一致 | ✅ **已解决**：`AdminBootstrapInitializer` 依 `ADMIN_EMAIL` / `ADMIN_PASSWORD` 幂等创建 `role=ADMIN` 账号（`data.sql` 不含账号） |
| **B11-① i18n SSR 并发串语言**（约 3% 请求渲染成别的语言） | ✅ **已解决**（2026-09-21，方案 A）：模块单例的 `i18n.language` 是**进程级可变状态**，SSR 并发下被 `changeLanguage` 互相改写。修法 = 请求级实例工厂 `createRequestI18n`（SSR）+ 浏览器端单例 `ensureClientI18n`，由 `Providers` 按 `typeof window === 'undefined'` 分流。可复现证据 = `scripts/i18n-ssr-concurrency.mjs`（60 并发 × 4 轮）；守卫 = `lib/i18nSsrIsolation.test.ts` + `i18n/request-i18n.test.ts`。详见 §6.5.2 |
| **B11-② 公开搜索命中 draft 译文** | ✅ **已解决**：产品搜索的 EXISTS 子查询曾漏 `review_status='reviewed'` 条件，访客能用**只存在于草稿里**的词搜出产品（draft 变成公开结果集的"存在性探针"）。修法 = 公开/管理端**拆两条查询**（`ProductSearchScope`），见 §5.6.1 |
| **B11-③ LIKE 转义符 H2 不兼容** | ✅ **已解决**：转义符从反斜杠换成 `!`——Hibernate 6 把 JPQL `'\'` 渲染成 SQL `'\\'`（两字符），H2 不处理字符串字面量里的反斜杠、直接报 `Error in LIKE ESCAPE`（SQLState 22025），导致整个搜索查询在测试库上跑不起来。见 §5.6.2 |
| **B11-④ `pickTranslated` fail-open 风险** | ✅ **已解决**：改为**严格白名单**——只有显式 `reviewStatus==='reviewed'` 可读，`draft` 与**任何缺 `reviewStatus` 的条目**一律视同不存在（缺省不放行）。见 §6.4 |

---

## 附：相关文档索引

- 项目总览：[README.md](./README.md)
- 后端详细：[klearvoy-backend/README.md](./klearvoy-backend/README.md)
- 前端详细：[klearvoy-web/README.md](./klearvoy-web/README.md)
- 设计系统：[klearvoy-web/DESIGN_SYSTEM.md](./klearvoy-web/DESIGN_SYSTEM.md)
- AI 编码规则：[klearvoy-web/AGENTS.md](./klearvoy-web/AGENTS.md)、[klearvoy-web/CLAUDE.md](./klearvoy-web/CLAUDE.md)
- 中文深度文档：[docs/handbook/](./docs/handbook/)（本地启动与测试手顺、部署手顺、上线脚本使用手顺、Flyway 三篇、DBX 连接线上数据库手顺、Git 提交推送手顺、图片存储迁移方案）
- 服务器环境：[memory/server-environment.md](./memory/server-environment.md)

---

*文档生成时间：2026-09-07｜**2026-09-18 全量复核**（按目录实际文件重数计数、逐条实测 §10 的 10 条"已知问题"、把两处"两版说法不一致"按代码收敛）。⚠️ **2026-09-20 局部更新**：删掉客户端直传 OSS 链路（response DTO 14→**13**、测试类 39→**38**、用例 299→**280**、真实容器集成测试 5→**4**），并收敛三张表单的校验状态机（组件 19→**22**、前端用例 279→**305**）。⚠️ **2026-09-21 更新（B11 / OP-69 多语言改造）**：四实体名称·描述·正文从固定双语列迁到 4 张 `*_translations` 表（Flyway V7~V11）——实体 11→**15**、Repository 11→**15**、DTO 增 4 对 `*Translation` 与 `SeriesResponse`/`TranslationGenerationResponse`、新增机翻子系统（`translation/` 12 类 + `TranslationAdminController`）与公开/管理端**两条搜索口径**；前端新增 `/admin/translations` 独立页与 `TranslationsPanel` 组件、`lib/translations.ts`+`lib/translation-form.ts`+四个 `*-form-mapping.ts` 数据层，并修复 i18n SSR 并发串语言（方案 A）。⚠️ **2026-09-22 更新（B5 + B10 + B13）**：首页转化数据带落地（B5 = OP-61 的 A 档，组件 23→**24**）；`/products` **服务端化**（B10 = OP-68 完成）——搜索 / 排序 / 分页全部 URL 驱动、真实导航，新增 `lib/products-query.ts` 纯函数（页码 **1 起**、0/1 转换全链路唯一），后端新增 `search` + `category` + `seriesId` **组合查询**（`searchByFilters` / `searchByFiltersIncludingDrafts`，保公开读不泄露 draft 不变量）；`/products` 不再 `size=500`（B13 = OP-72 部分：缓存口径仍未拍板）；后端测试 47→**49** 类 / 389→**406** 用例（真实容器 8→**10**）、前端 403→**441** 用例（43→**46** 文件）。⚠️ **2026-09-22 补充（分页稳定性修复，OP-95）**：`/products` 服务端分页上线后**端到端实测**发现翻页**重复 + 漏行**——真库 15 条公开产品里有 **10 条 `createdAt` 完全相同**，排序只按 `createdAt desc`、无兜底键 → 并列顺序随执行计划漂移（`page=0` ∪ `page=1` 并集 **14/15**、id 14 重复、**id 16 一页都没有**）。抽出 `ProductController#stableSort` 统一追加唯一兜底键 `id`（公开列表 + 管理端列表 + 三个遗留公开端点共用一处实现），并补两条守卫（反射断言 `Sort` 形状 + 真容器全并列翻页，见 §5.6.4）；修复后同库实测并集 **15/15**、重复 `[]`、漏行 `[]`。后端测试 49→**51** 类 / 406→**411** 用例（真实容器 10→**11**），前端未改动。**同批发现但未修（已登记）**：`GET /api/files/admin/list` 越权（`SecurityConfig` 规则顺序写反 → 任何已审核的普通账号可读整个文件库，OP-96）、管理端 6 处分页点同类排序隐患（OP-95 遗留面）。⚠️ **2026-09-22 续批（OP-96 已修 + OP-95 遗留面收口）**：① `SecurityConfig` 里 `/api/files/admin/**` 提到 `GET /api/files/**` **之前**（先匹配先赢 → ADMIN 规则此前对 GET 是死规则；`FileController#listAllFiles` 又是该控制器**唯一**没写 `@PreAuthorize` 的端点），新增真实容器回归 `FileAdminListAuthorizationIntegrationTest`（匿名 401 / USER 403 / ADMIN 200 / 合法入口仍 200），变异把顺序改回去即**精确变红**；② 排序口径抽成 **`common/StableSort`（全仓唯一实现点）**，管理端 6 处分页点全部改调它，`ProductController#stableSort` 降级为白名单包装并委派，`queryProducts` 的排序内联进 `PageRequest.of`；新增 `StableSortTest`（4 例确定性）+ `PaginationSortConventionTest`（1 例**源码口径守卫**，扫 `src/main/java` 全部 `PageRequest.of`，含注释剥离与防空转断言）；③ **纠正一处错误知识**——`AuthService#getAllUsers` 原注释称"`createdAt` 同一微秒内并列概率可忽略"，而 DDL 里 `users.created_at` / `files.created_at` 是**秒级** `datetime`（不是 `datetime(6)`），同秒批量写入即并列；④ `ContactService#getAllContactsForExport` 同用该排序但**不分页**（无页边界），有意不改；⑤ 一条既有测试 `AuthServiceTest#getAllUsers_returnsPage` 被本批改红（它断言的是缺陷口径 `Sort.by("createdAt").descending()`），已改为 `Sort.by(DESC, "createdAt", "id")`。后端测试 51→**54** 类 / 411→**420** 用例（真实容器 11→**12**），前端本批**零改动**。⚠️ **2026-10-04 更新（2026 产品数据落库）**：实体 15→**27**、业务表 16→**27**（`V13` 加 8 张类目/风格系列/表面处理字典及其译文表、`V14` 加 `product_materials`/`product_finishes`/`product_variants` 并复活 `product_images`）、Repository 15→**27**、Controller 14→**17**（新增 ProductCategory/ProductStyle/SurfaceFinish 三个控制器）、Service 14→**17**、DTO 21+19→**26+30**；前端组件维持 **24**（实测无新增）；Flyway `V1~V12` → **`V1~V21`**；测试 54 类/420 例 → **67 类/526 例**。

当前基线：后端 **27 实体 / 17 控制器 / 17 服务 / 27 仓库 / 26 请求 + 30 响应 DTO / 67 测试类 526 用例**；前端 **27 页面 / 24 组件** / 10 语言 / **545 用例（51 文件）**。⚠️ 此前记的"40 个测试类"把共用支撑类 `config/AuthTestSupport.java` 也算进去了（它不是测试类），故 **54** 才是真实测试类数（`find` 会数出 **55** 个文件）——两个数别混着报。（**2026-10-04 现状**：已是 **67 个测试类**、`find` 数出 **69** 个 `.java`，多出的 2 个是支撑类 `AuthTestSupport` 与 `CapturingStatementInspector`。）本文件于 2026-09 由 CODE_WIKI.md 与 CODE_WIKI.local.md 合并而成，此后仅此一份权威版本（CODE_WIKI.local.md 已删除）。⚠️ **2026-09-23 计数口径修正（架构评审复核）**：§1 与 §5.5 原写"**15 张实体表** / 15 张表"——把"实体"与"表"混用了：**实体 15 个、表 16 张**（`V1` 12 张 + `V7` 4 张），差的 `product_images` 是无对应实体的遗留死表（全仓 0 处引用）；同处"**23** 个公共组件"更正为 **24**（与本文件 §6.3 及文末基线的 24 一致）。*
