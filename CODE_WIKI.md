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
- **代码规模**：后端 11 张实体表 / 12 个 Controller / 12 个 Service / 11 个 Repository / 13 对请求-响应 DTO；前端 22 个页面（11 前台 + 11 后台）/ 13 个公共组件 / 10 种语言。（注：旧版维基记「13 Controller / 12 实体表 / 13 Repository」，与其自身列出的实体/控制器清单（11 实体、12 控制器唯一行）相矛盾；本稿按实际清单计数为准。）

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
| flyway-core / flyway-mysql | — | 数据库结构迁移（`db/migration`，当前 V1~V6） |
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

---

## 4. 目录结构总览

```
klearvoy-main/
├── klearvoy-backend/                # Spring Boot 后端服务
│   ├── src/main/java/com/klearvoy/
│   │   ├── KlearvoyBackendApplication.java   # 启动入口 (@EnableCaching)
│   │   ├── common/ErrorCode.java            # 错误码枚举（18 项）
│   │   ├── config/                          # SecurityConfig / JwtAuthenticationFilter / OpenApiConfig / WebConfig
│   │   ├── controller/                      # 12 个 REST 控制器
│   │   ├── dto/{request,response}/          # 13 请求 DTO / 13 响应 DTO
│   │   ├── entity/                          # 11 个 JPA 实体
│   │   ├── exception/                       # 4 个异常类（含 GlobalExceptionHandler）
│   │   ├── repository/                      # 11 个 JPA Repository
│   │   ├── security/LoginRateLimiter.java   # 登录限流
│   │   ├── service/                         # 12 个业务服务
│   │   └── util/                            # JwtUtils / AliOssUtil
│   ├── src/main/resources/                  # application*.yml / db/migration(Flyway) / logback-spring.xml
│   ├── src/test/java/com/klearvoy/         # JUnit 5 测试（5 个测试类）
│   ├── pom.xml
│   └── README.md
│
├── klearvoy-web/                    # Next.js 前端应用
│   ├── app/                          # App Router 页面与布局
│   │   ├── (前台路由: / about cases contact download login news products register)
│   │   ├── admin/                    # 后台管理 (暗色/Bento 主题)
│   │   ├── layout.tsx / template.tsx / globals.css / error.tsx / not-found.tsx
│   │   └── sitemap.ts / robots.ts / manifest.ts
│   ├── components/                   # 13 个组件：Navbar / Footer / AdminRoute / Providers / ...
│   ├── i18n/{index.ts,loadLocale.ts,locales/}  # 10 种语言翻译（loadLocale 负责按需动态 import）
│   ├── lib/                          # api.ts / useAdminFetch.ts / auth.tsx / analytics.ts / admin-theme.ts / contact-form.ts
│   ├── public/assets/{images,videos}/
│   ├── next.config.ts / package.json / tsconfig.json / eslint.config.mjs / postcss.config.mjs
│   └── README.md / DESIGN_SYSTEM.md / AGENTS.md / CLAUDE.md
│
├── memory/                          # 项目记忆 (server-environment.md)
├── 工作目录/                         # 中文内部文档（技术选型/部署/上线手顺）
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
  - 公开：`/api/auth/{register,login,logout}`、`GET /api/products/**`、`POST /api/contacts`、`GET /api/public/settings`、`GET /api/public/cases` 与 `/api/public/cases/{id}`、`GET /api/public/news` 与 `/api/public/news/{id}`、`GET /api/{series,materials,installation-methods}`、所有 `OPTIONS`。
    ⚠️ 这些规则是**精确路径**，不覆盖子路径：加子路径端点必须同批登记，否则匿名访客 401（而带 token 自测正常）。
  - `/api/files/**` GET 需 `authenticated()`；`/api/files/admin/**` 需 `ROLE_ADMIN`；其余 `anyRequest().authenticated()`。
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
| **ProductController** | `/api/products` | 产品主数据 CRUD + 复制 + 批量删 + CSV 导出。`GET /`(分页+sortBy/sortDir+search+category+seriesId；OP-71 起 `seriesId` 可选参数走分页查询，详情页相关产品不再拉全量)、`GET /{id}`、`GET /code/{companyCode}`、`GET /search`、`GET /material/{material}`、`GET /status/{status}`、`GET /check-code/{companyCode}`、`GET /export`(CSV+UTF-8 BOM)；写操作 ADMIN |
| **SeriesController** | `/api/series` | 系列字典 CRUD；`GET` 加 `@Cacheable(value="series",key="'all'")` |
| **MaterialController** | `/api/materials` | 材质字典 CRUD；`GET` 加 `@Cacheable(value="materials",...)` |
| **InstallationMethodController** | `/api/installation-methods` | 安装方式字典 CRUD；`GET` 加 `@Cacheable(value="installationMethods",...)` |
| **CaseController** | `/api/public/cases`、`/api/public/cases/{id}`、`/api/admin/cases` | 案例 CMS。公开仅返回 PUBLISHED（单条走 `findByIdAndStatus`，草稿/不存在一律 404）；管理端分页/CRUD |
| **NewsController** | `/api/public/news`、`/api/public/news/{id}`、`/api/admin/news` | 新闻 CMS，中英双语字段；管理端分页/CRUD。单条公开接口同案例，是 `/news/<id>` 详情页与 `Article` JSON-LD 的前置 |
| **ContactController** | `/api/contacts` | 联系表单：`POST /`(访客提交)、`GET /`、`GET /{id}`、`PUT /{id}`(回复)、`DELETE /{id}`、`GET /status/{status}`、`GET /export`(CSV+UTF-8 BOM) |
| **FileController** | `/api/files` | 文件上传/OSS 预签名/落库。`POST /upload`、`POST /batch-upload`(ADMIN)、`GET /presigned-url`、`POST /confirm`、`GET /`、`GET /{id}`、`DELETE /{id}`(ADMIN)、`GET /admin/list`(分页+search+type) |
| **UserAdminController** | `/api/admin/users` | 用户管理（类级 `@PreAuthorize("hasRole('ADMIN')")`）：**列表分页**（`?page=&size=&search=`，search 在 DB 层按姓名/邮箱/公司过滤）、`GET /{id}`、`PUT /{id}/status`、`PUT /{id}/role` |
| **OperationLogController** | `/api/admin/logs` | 审计日志分页查询，支持 `action`+`targetType` 过滤，按 `createdAt` 倒序 |
| **SystemSettingController** | `/api/public/settings`、`/api/admin/settings` | 系统设置 KV。公开仅 SITE 分组；管理端按 group 查询/批量更新 |

### 5.4 Service 业务逻辑层

| Service | 核心职责与关键方法 |
|---|---|
| **AuthService** | `register`(邮箱查重→BCrypt→默认 USER/enabled=false→写 OperationLog)；`login`(先 `LoginRateLimiter.checkAllowed`→`AuthenticationManager.authenticate`→签发带 role JWT→写 LOGIN 日志)；`getCurrentUser/getUserById/getAllUsers/updateUserStatus/updateUserRole`(均写 OperationLog)；`getClientIp`(X-Forwarded-For→X-Real-IP→getRemoteAddr) |
| **ProductService** | 最复杂。`createProduct`(companyCode 唯一性+Series 关联+imagePaths JSON)、`copyProduct`(自动生成 `-副本`/`-副本2` 唯一编码)、`updateProduct`(partial 仅非 null 更新)、`getAllProducts/getProductById/getProductByCompanyCode/searchProducts/getProductsByMaterial/getProductsByStatus/checkCompanyCodeExists/batchDeleteProducts`、`exportProductsCsv`(流式+`csvEscape`)；辅助 `getMaterialNameMap/getInstallationMethodNameMap` 供 `ProductResponse.fromEntity` 装配 |
| **FileService** | 文件类型白名单：图片(jpg/png/gif/webp,10MB)、视频(mp4/avi/mov/wmv/flv,500MB)、文档(pdf/doc/xls/ppt/txt,50MB)；`uploadFile/batchUpload`(校验→AliOssUtil→落 FileRecord)、`getPresignedUrl`(1h 直传)、`confirmFileUpload`(前端直传后落库)、`validateFile`(按 businessType 选扩展名与最大尺寸) |
| **ContactService** | `createContact`(公开)、`getAllContacts/getContactById/updateContactStatus(含 adminReply)/deleteContact/getContactsByStatus/getAllContactsForExport` |
| **CaseService / NewsService** | 模式相似：`getPublished`(公开，sortOrder asc + createdAt desc)、`getAll(page,size)`、`getById`、`create`、`update`(partial)、`delete`。NewsService 在 PUBLISHED 且 publishedAt 为空时填充 `LocalDateTime.now()` |
| **SystemSettingService** | `@PostConstruct initDefaultSettings()` 首次启动注入默认配置(site_name/contact_email/upload_max_size_mb/registration_approval/jwt_expiration_hours 等，分 SITE/UPLOAD/SECURITY)；`getAll(group)`、`getByKey/getValue(key,defaultValue)`、`batchUpdate(Map)` |
| **SeriesService / MaterialService / InstallationMethodService** | 字典类，结构一致：`getAll/getById/create/update/delete`，写校验名称/编码非空与唯一，写 OperationLog |
| **OperationLogService** | `log(action,targetType,targetId,targetName,detail)`：从 SecurityContext 取操作人、从请求头取 IP，落 OperationLog；`getLogs(action,targetType,page,size)` 通过 `findByFilters` 动态查询 |
| **CustomUserDetailsService** | 实现 `UserDetailsService.loadUserByUsername(email)`，委托 `UserRepository.findByEmail`，未找到抛 `UsernameNotFoundException` |

### 5.5 Entity 实体层与数据库设计

所有实体使用 Lombok `@Data + @NoArgsConstructor + @AllArgsConstructor`，标注 `@Entity @Table`，多数在 `@PrePersist/@PreUpdate` 维护时间戳。共 **11 个实体**对应 **11 张表**。

| 实体 | 表名 | 业务领域 | 关键字段 |
|---|---|---|---|
| **User** | users | 用户/认证 | id, email(unique), password, name, phone, company, country, position, sourceChannel, role(USER/ADMIN), enabled, createdAt/updatedAt。**实现 UserDetails**，`getAuthorities()` 返回 `ROLE_<role>` |
| **Product** | products | 产品主数据 | companyCode(unique), nameCn, nameEn, installationMethod, material, seriesId(ManyToOne→Series, LAZY), subtype, status, creator, remark, imagePath, **imagePaths(JSON 列存多图)** |
| **Series** | series | 产品系列字典 | name(unique), description |
| **Material** | materials | 材质字典 | code(unique, ZA/SS/AL/BR/PL/WO), name |
| **InstallationMethod** | installation_methods | 安装方式字典 | code(unique, LM/LQ/ZA/LJ/LT/WL), name |
| **CaseEntity** | case_projects | 案例展示 | title/titleEn, description/descriptionEn, sector, image, status(PUBLISHED/DRAFT), sortOrder |
| **NewsEntity** | news_articles | 新闻动态 | title/titleEn, summary/summaryEn, content/contentEn, category, image, status, featured, sortOrder, publishedAt |
| **Contact** | contacts | 联系表单 | name, email, phone, company, subject, message, status(PENDING/REPLIED/CLOSED), adminReply。`@CreationTimestamp/@UpdateTimestamp` |
| **FileRecord** | files | 文件元数据 | originalName, fileName, fileUrl, filePath, fileType, businessType, businessId, fileSize, suffix, uploaderId/uploaderName |
| **OperationLog** | operation_logs | 审计日志 | operatorId, operatorName, action(CREATE/UPDATE/DELETE/LOGIN/...), targetType, targetId, targetName, detail, ip |
| **SystemSetting** | system_settings | 系统配置 (KV) | settingKey(unique), settingValue, settingType(STRING/NUMBER/BOOLEAN), settingGroup(SITE/UPLOAD/SECURITY), label, description |

**表级索引**（schema.sql 显式声明）：
- `users`：email UNIQUE 自带索引
- `products`：company_code UNIQUE、material 索引、status 索引、series_id 外键索引
- `files`：business_type / business_id / uploader_id 索引
- `operation_logs`：operator_id / action / target_type / created_at 索引
- `system_settings`：setting_key UNIQUE
- `materials / installation_methods / series`：code/name UNIQUE 自带索引

### 5.6 Repository 数据访问层

共 **11 个 Repository**。

- **实现方式**：Spring Data JPA，全部为接口，继承 `JpaRepository<T, Long>`，标注 `@Repository`，无任何实现类，依赖运行时代理。
- **方法命名约定查询**：`findByEmail`、`existsByCompanyCode`、`findByStatusOrderBySortOrderAscCreatedAtDesc`。
- **自定义 JPQL**：
  - `ProductRepository.searchByKeyword`：`nameCn/nameEn/companyCode` 模糊匹配。
  - `OperationLogRepository.findByFilters`：`:action IS NULL OR o.action = :action` 可选过滤。
  - `FileRepository.findByUploaderId`：自定义排序查询。
- **常用派生查询方法速览**（合并自旧版维基 §4.6，与上文互补）：
  - `ProductRepository`：`findByCompanyCode` / `existsByCompanyCode` / `findByStatus` / `findByMaterial` / `findBySeriesId`
  - `FileRepository`：`findByBusinessType` / `findByBusinessTypeAndBusinessId`（支持分页）
  - `SystemSettingRepository`：`findBySettingGroup`
  - `CaseRepository` / `NewsRepository`：`findByStatus`（前台公开数据）

### 5.7 DTO 数据传输对象

- **request/**（共 13 个，带 `@Valid` 校验）：`LoginRequest`、`RegisterRequest`、`ProductCreateRequest`、`ProductUpdateRequest`、`DictCreateRequest`(系列/材质/安装方式通用)、`DictUpdateRequest`、`NewsRequest`、`CaseRequest`、`ContactCreateRequest`、`ContactReplyRequest`、`UserRoleRequest`、`UserStatusRequest`、`SettingsUpdateRequest`。
- **response/**（共 13 个）：`ApiResponse<T>`(统一包装 success/message/description/data/timestamp/path)、`UserResponse`、`LoginResponse`(accessToken+user)、`ProductResponse`、`DictResponse`、`NewsResponse`、`CaseResponse`、`ContactResponse`、`FileResponse`、`PresignedUrlResponse`(OSS 预签名 PUT URL)、`BatchUploadResponse`、`OperationLogResponse`、`SettingsResponse`。

> 前端 `lib/api.ts` 中的 `ApiResponse<T>` 是简化版，仅 `success/message/data?` 三字段（见 §6.4）。

### 5.8 异常处理与错误码

#### GlobalExceptionHandler (`@RestControllerAdvice`)
统一异常 → `ApiResponse` 转换：

| 异常 | HTTP | ErrorCode |
|---|---|---|
| `ResourceNotFoundException` | 404 | NOT_FOUND |
| `BusinessException` | 400 | BAD_REQUEST |
| `BadCredentialsException` | 401 | INVALID_CREDENTIALS |
| `DisabledException` | 403 | ACCOUNT_DISABLED |
| `AccessDeniedException` | 403 | ACCESS_DENIED |
| `MethodArgumentNotValidException` | 400 | VALIDATION_ERROR（字段级 errors map） |
| `ExpiredJwtException` | 401 | TOKEN_EXPIRED |
| `JwtException` | 401 | INVALID_TOKEN |
| `RateLimitException` | 429 | 含 `Retry-After` 响应头 |
| `DataIntegrityViolationException` | 400 | "数据冲突，可能存在关联数据无法删除" |
| `ConstraintViolationException` | 400 | VALIDATION_ERROR |
| `MethodArgumentTypeMismatchException` | 400 | BAD_REQUEST（路径/查询参数**类型**不对，OP-85） |
| `Exception`（兜底） | 500 | INTERNAL_ERROR |

> ⚠️ **凡是"请求形状不对"都必须 4xx，不能落 500**（OP-85）。实测过一整类漏网：路径变量 / 查询参数
> 类型转换失败（`/api/products/abc`、`?page=abc`）抛的 `MethodArgumentTypeMismatchException`
> 一度没有 handler → 落兜底分支变 500 + `log.error`，13 处参数都能被一串非数字打成 500。
> 代价是双重的：调用方被"服务器内部错误"误导；而 5xx 是错误率与告警的输入，任何人都能凭构造 URL
> 灌噪声、淹掉真实的 500。**新增 handler 后请顺手确认它没有被兜底分支抢走**——
> 回归测试 `RequestShapeIntegrationTest`（真实容器）就是为此，只测 handler 本身的话少写一条
> `@ExceptionHandler` 也照样绿。

#### 自定义异常（4 个类）
- `BusinessException`：通用业务异常（仅 message）。
- `ResourceNotFoundException`：多种构造器，自动拼装 "xxx not found with ..."。
- `RateLimitException`：携带 `retryAfterSeconds`，转 429。
- `GlobalExceptionHandler`：`@RestControllerAdvice` 总入口。

#### ErrorCode 枚举 (`common/ErrorCode.java`)
共 **18 项**错误码，集中维护中英文描述（`getZh()/getEn()`）+ 机器码（`getCode()` 返回 `name()`），覆盖四大类：
- **Authentication**：`INVALID_CREDENTIALS`、`ACCOUNT_DISABLED`、`TOKEN_EXPIRED`、`INVALID_TOKEN`、`ACCESS_DENIED`
- **Business**：`EMAIL_ALREADY_EXISTS`
- **Validation**：`VALIDATION_ERROR`、`EMAIL_REQUIRED`、`EMAIL_INVALID`、`PASSWORD_REQUIRED`、`PASSWORD_TOO_SHORT`、`NAME_REQUIRED`、`NAME_TOO_LONG`
- **Generic**：`BAD_REQUEST`、`NOT_FOUND`、`METHOD_NOT_ALLOWED`、`INTERNAL_ERROR`

### 5.9 工具类

#### JwtUtils (`util/JwtUtils.java`)
- jjwt 0.12.x API，HS256 签名。
- `generateTokenWithRole`：claims 中放 `role`。
- `extractUsername` / `extractExpiration` / `validateToken` / `getJwtExpiration`。

#### AliOssUtil (`util/AliOssUtil.java`)
- 阿里云 OSS 客户端封装。
- **生命周期**：`@PostConstruct init()` 根据 `isConfigured()` 判断是否真建 OSSClient，未配置时进入 mock 模式（返回 `https://mock-oss.example.com/...`），开发零配置可跑；`@PreDestroy destroy()` 关闭客户端。
- **业务类型 → 存储路径映射**（静态 Map）：avatar→`images/avatar/`、products→`images/products/`、videos→`videos/products/`、document→`files/document/`、其他→`files/other/`。
- **核心方法**：`generateFileName`(UUID 去横线+原后缀)、`upload(MultipartFile,businessType)`/`upload(InputStream,businessType,fileName)`、`generatePresignedUrl(businessType,fileName,expirationSeconds)`(返回 `uploadUrl/fileUrl/filePath/fileName/expirationSeconds` 五元组)、`delete(filePath)`、`exists(filePath)`、`getFileSize(filePath)`。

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

- **位置**：`src/test/java/com/klearvoy/{controller,service}/`。
- **框架**：JUnit 5 (Jupiter) + Mockito (`@ExtendWith(MockitoExtension.class)`) + spring-boot-starter-test + spring-security-test。
- **特点**：全 `@Mock + @InjectMocks` 单元隔离，无 Spring 上下文启动；`@DisplayName` 中文用例描述；`MockMultipartFile` 模拟上传。
- **已有测试类（5 个）**：`FileServiceTest`(13 用例，覆盖单/批上传、预签名 URL、查询、删除、空文件、超限、不支持类型、OSS 删除失败)、`FileControllerTest`、`InstallationMethodControllerTest`、`MaterialControllerTest`、`SeriesControllerTest`。
- **覆盖盲区**：Auth/Security/JWT 集成测试、ProductService、CaseService、NewsService、ContactService、SystemSettingService 暂无测试。

### 5.12 依赖关系总览

（本节合并自旧版维基 §6「依赖关系」，计数按 §1/§5.5/§5.6 修正为 12 控制器 / 12 服务 / 11 仓库 / 11 实体）

**后端分层依赖**：

```
Controller (12)
    │  依赖
    ▼
Service (12) ──── 依赖 ────► OperationLogService (日志横切)
    │                            ▲
    ▼                            │
Repository (11) ── JPA ──► Entity (11)
    │
    ▼
MySQL 8.x
```

**服务间依赖**：
- `AuthService` → `UserRepository`、`JwtUtils`、`AuthenticationManager`、`OperationLogService`、`LoginRateLimiter`
- `ProductService` → `ProductRepository`、`SeriesRepository`、`MaterialRepository`、`InstallationMethodRepository`、`OperationLogService`
- `FileService` → `FileRepository`、`AliOssUtil`
- `OperationLogService` → `OperationLogRepository`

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
| `next.config.ts` | `compress: true`、`poweredByHeader: false`；`images.formats: ['image/avif','image/webp']`，自定义 `deviceSizes/imageSizes`，`remotePatterns` 允许任意 https；`experimental.optimizeCss: true`；`compiler.removeConsole` 仅生产 |
| `tsconfig.json` | `target: ES2017`、`strict: true`、`noEmit`、`moduleResolution: bundler`、`jsx: react-jsx`、`isolatedModules`、`incremental`；路径别名 `@/*` → `./*` |
| `eslint.config.mjs` | flat config，继承 `eslint-config-next/core-web-vitals` 与 `/typescript`，globalIgnores `.next/out/build`、`next-env.d.ts` |
| `postcss.config.mjs` | 仅启用 `@tailwindcss/postcss`（Tailwind v4 集成方式） |

**环境变量**（代码引用）：
- `NEXT_PUBLIC_API_URL`（默认 `http://localhost:8080`）
- `NEXT_PUBLIC_SITE_URL`（默认 `https://www.klearvoy.com`）
- `NEXT_PUBLIC_GA_ID`（Google Analytics，可空）

> 注：`klearvoy-web/env` 无扩展名文件**含敏感密钥**（OSS AK/SK、DB 凭据、JWT_SECRET），用于生产部署注入，不应提交至公开仓库。

### 6.2 路由结构

采用 App Router。`app/layout.tsx` 为根布局（async 函数，服务端 `cookies()` 读 `language` cookie 决定 `<html lang>` 并注入 `window.__NEXT_LANGUAGE__`），`app/template.tsx` 为路由切换模板（包裹 `animate-pageEnter` + 调用 `trackPageView`）。共 **24 个页面**（13 前台 + 11 后台）。

| 路由 | 类型 | 职责 |
|---|---|---|
| `/` | Client | 首页：Hero、关于简介、6 产品分类卡片、3 段工厂视频播放器(自定义进度条+播放列表)、CTA |
| `/about` | Client | 公司介绍：Hero + 故事 + 4 项优势 |
| `/products` | Server+Client | 服务端 `fetch` 产品列表(`/api/products?page=0&size=500`, `cache:'no-store'`)，按系列 / 材质过滤（均在客户端完成）；骨架由**页面内** `<Suspense>` 提供（`ProductsSkeleton.tsx`，OP-86 起不再用段级 `loading.tsx`） |
| `/products/[id]` | Server+Client | 服务端取产品 + 同系列相关产品(`GET /api/products?seriesId={id}&size=8`，排除当前产品后取最多 4 条，OP-71 起不再拉全量 500)，`notFound()` 兜底给 404；**上方不能有段级 `loading.tsx`**（否则软 404，见下方 ⚠️） |
| `/cases` | Server+Client | 服务端取案例（`/api/public/cases`），按行业 sector 过滤；输出 `CollectionPage` + `ItemList`（每条带 `url`）。卡片是**覆盖式链接**指向 `/cases/<id>`，弹窗已删（OP-09） |
| `/cases/[id]` | Server | 案例详情页（OP-09）：服务端取单条（`/api/public/cases/{id}`，只返 PUBLISHED），草稿/不存在/非数字 id 一律 `notFound()`；输出 `BreadcrumbList` + `Article`（行业放 `about`）。**纯服务端组件**（正文零客户端 JS），**上方不能有段级 `loading.tsx`**（否则软 404） |
| `/news` | Server+Client | 服务端取已发布新闻（`/api/public/news`），按分类过滤；输出 `CollectionPage` + `ItemList`（每条带 `url`）。卡片是**覆盖式链接**指向 `/news/<id>`，弹窗已删（OP-09） |
| `/news/[id]` | Server | 新闻详情页（OP-09）：服务端取单条（`/api/public/news/{id}`，只返 PUBLISHED），草稿/不存在/非数字 id 一律 `notFound()`；输出 `BreadcrumbList` + `Article`（分类放 `articleSection`）。**纯服务端组件**，**上方不能有段级 `loading.tsx`** |
| `/contact` | Client | 联系表单；支持 URL 参数预填(`?subject=&message=`)用于"定制"跳转 |
| `/download` | Client | 资源下载 + 视频预览 + EmailCaptureModal 邮箱采集；系列区块**每系列一张卡片**链到该系列筛选后的列表（`/products?series=<slug>`，OP-17；显示名与链接键复用 `lib/catalog.ts` 的 `seriesDisplayName` / `seriesKeyFromGroup`） |
| `/login` | Client | 贸易买家登录，成功后按角色跳转(ADMIN→`/admin`，否则 `/`) |
| `/register` | Client | 注册申请(含 country/position/source 选项) |
| `/admin/*` | Client | 后台管理(独立布局，无 Navbar/Footer) |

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

> **注（已核实，2026-09）**：旧版维基记载 `/products` 前台列表页提供「搜索 + 材质/系列/安装方式筛选 + 排序」，**与实现不符**，已核实并更正：该页实际只有**系列**与**材质**两组筛选，全部在客户端完成，筛选状态同步到地址栏 `?series=`（系列名）/ `?category=`（材质代码），可分享、可后退；**没有搜索框，也没有排序控件，也没有安装方式筛选**。后端 `GET /api/products` 虽然支持 `page`/`size`/`search`/`sortBy`/`sortDir`，但前台未接入前三个以外的用法（该页固定 `page=0&size=500`，筛选在客户端二次处理）。
> 相关遗留项（产品页缓存口径、搜索/排序未接入）见《[优化点跟踪表](./docs/handbook/优化点.md)》§11。详情页"相关产品"已按 `seriesId` 精确取数（OP-71 落地，见 v2.14）。
>
> **注（已核实，2026-09）**：`/cases` 与 `/news` 原为纯客户端取数页（首屏 HTML 里没有任何正文），已改为
> 服务端取数 + 客户端交互层：列表随首屏下发并输出 `CollectionPage`（两页都带 `ItemList`），
> 筛选与"按语言本地化日期"留在客户端。两页的排序都**尊重后端的 `sortOrder`**，前台不再二次排序。
> 相关遗留项见《[优化点跟踪表](./docs/handbook/优化点.md)》§11 与 §4（OP-14 / OP-73）。
>
> **OP-09 起（2026-09-18）文章与案例各自有独立 URL 与详情页**：列表卡片整体链到
> `/news/<id>` / `/cases/<id>`，原来的弹窗（连同 Escape / 滚动锁 / 焦点陷阱）整套删除——
> 弹窗是它们"没有独立 URL、不能被单独收录"的唯一原因。`Article` 结构化数据由**详情页**输出
> （列表页仍是 `CollectionPage`，不该输出 `Article`）；`app/sitemap.ts` 补两类动态条目，
> 各自独立降级、并过滤 `id <= 0` 的脏数据。路径口径只有一处：`lib/news.ts` 的 `newsDetailPath`
> 与 `lib/cases.ts` 的 `caseDetailPath`（列表卡片与 sitemap 共用）。接线守卫在
> `lib/detail-pages.test.ts`。

**无头冒烟验证（smoke runner）**：`klearvoy-web/scripts/smoke.mjs`（D4 / OP-13，v2.16 落地）是独立于 vitest 的前端"渲染不崩"验证，与后端 244 用例（数据层正确性）互补。
- 命令：`npm run smoke` 连本机已有 dev server（默认 `http://localhost:3000`）；`SMOKE_BASE_URL=… npm run smoke` 连指定地址；`SMOKE_START_DEV=1 npm run smoke` 自动起 `next dev -p 3210` 闭环（跑完 kill，避免占用 3000）；`SMOKE_CHROME=/path/chrome npm run smoke` 覆盖浏览器（默认按平台探测系统 Chrome / Chromium）。
- 覆盖页：首页 `/`、产品列表 `/products`、产品详情 `/products/1`、案例 `/cases`、案例详情 `/cases/1`、新闻 `/news`、新闻详情 `/news/1`、后台 `/admin`（共 8 页）。详情页 id 可用 `SMOKE_PRODUCT_ID` / `SMOKE_CASE_ID` / `SMOKE_NEWS_ID` 换成库里真实存在的记录，以覆盖"真实内容"而不只是"正确地 404"。
- 断言：`status < 500` + `title` 非空 + `main/h1` 存在 + 真实运行时错误为 0。
- **错误分级**（关键）：后端未起造成的 `fetch failed` / `ERR_CONNECTION_REFUSED` 等是"网络噪声"，标 ⚠ 警告、不判失败；`pageerror`（未捕获异常）与真实 `console.error` 才标 ! 判失败。这样后端缺席时仍能验证"页面没崩"，后端就绪时又能暴露真实问题。
- 依赖 `puppeteer-core`（devDependency，**不打包浏览器、零下载**，只连本机已装 Chrome），不污染生产 bundle。

**后台页面回归冒烟（admin smoke runner）**：`klearvoy-web/scripts/admin-smoke.mjs`（OP-12，v2.27 落地），命令 `npm run smoke:admin`（`SMOKE_START_DEV=1` 时自动起 `next dev -p 3211`）。
- 用途：后台 13 个页面的取数统一走 `lib/useAdminFetch.ts` 之后，坏法都在"页面接线"上（取数没有终态、改了筛选不再重新取数、分页点了没反应），`tsc` 与单测都抓不到。
- 做法：`page.evaluateOnNewDocument` 注入 localStorage 假 ADMIN 凭证（`NEXT_PUBLIC_API_URL` 是绝对地址 → 前端走 localStorage Bearer 模式，不需要后端），再在**网络层**拦截 `/api/**` 返回固定 fixture（含 CORS 预检响应）——于是不需要后端、也不需要管理员密码，渲染的仍是**真实**页面代码。
- 覆盖页：`/admin`（仪表盘）、`/admin/products`（含 `?created=1` 的一次性提示）、`/admin/products/new`（产品新增）、`/admin/products/<id>/edit`、`/admin/cases`、`/admin/news`、`/admin/contacts`、`/admin/dict`、`/admin/files`、`/admin/logs`、`/admin/users`、`/admin/settings`（共 **13 页**）。
- 断言：渲染不崩（无 `pageerror` / 无真实 `console.error`）+ **取数有终态**（骨架 `.animate-pulse` 与"加载中"最终消失）+ 数据真渲染出来 + 分页页点「下一页」能取到第 2 页。
- 错误分级口径与 `smoke.mjs` 一致；两者端口错开（3210 / 3211），可同时跑。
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
- **契约表达不了的两件事**（用 `Contract<…>` 显式声明一次，理由就地注释）：① `required` 只来自 Jakarta 校验注解——`ProductUpdateRequest.version` 在契约里是**可选**的，但后端缺它一律 409；② 契约写 `FileResponse.fileUrl: string`，而敏感文件实际返回 `null`。
- **契约原语在 `lib/contract.ts`**（`Schemas` / `Contract` / `AssertTrue` / `IsAssignable`）：那个模块**只有类型、零运行时副作用**。三份 DTO 镜像（`lib/news.ts` / `lib/cases.ts` / `lib/catalog.ts`）也要用它们，而那三个模块被**服务端组件** import（新闻/案例详情页、`sitemap.ts`、首页 `LatestNews`），不能反过来依赖 `lib/api.ts`（它顶层 `import i18n` 并 `new ApiClient()`）。
- ⚠️ **嵌套引用必须显式换成本地严格版**：生成产物里嵌套位置写的是 `components["schemas"]["XxxResponse"]`（**全可选**），直接沿用会让"必填"只在外层生效、嵌套一层静默退化。
- **可空性由后端 `@Schema(nullable = true)` 表达**（OP-77 遗留，2026-09-18）：`NewsResponse` / `CaseResponse` / `DictResponse` / `ProductResponse` 四个 DTO 已按**数据库约束**标注（列 NOT NULL 就不标，不写防御性注解）。⚠️ 本契约是 **OpenAPI 3.1.0**，而 3.1 **删掉了 `nullable` 关键字**，可空表现为 `"type": ["string","null"]`——断言 `.nullable` 会永远报 PathNotFound，看起来像"注解没生效"（后端侧那条断言当初就这么走偏过）。**仍未标**：`UserResponse` / `ContactResponse`（`phone` / `adminReply` 等），所以 `lib/api.ts` 里那两处本地兜底还在。
- 守卫：`lib/api-contract.test.ts`（产物↔快照同步 + 前端依赖的字段必须在场 + **快照必须表达可空** + 防空转反证）；分页形状由 `lib/api.ts` 的 `PaginationContractAnchor` 在**编译期**锚定——⚠️ `vitest run` **不做**类型检查，所以这类断言不能只写在测试文件里。

**文档表格守卫**：`scripts/check-doc-tables.mjs`（仓库根，零依赖），CI 里是独立的 `docs` job。

- **为什么要有**：`docs/handbook/优化点.md` 是**唯一事实源**，但它的表格一直靠手工核对，已经**连续漏过 3 次**（v2.48 结尾声称"改完用脚本复核全表 0 处未转义"，随后又查出 3 处裸竖线 + 12 处缺格）。手工核对的失效方式很隐蔽：**内容落到错的表头下面，而眼睛会读成正常**。
- 查两类缺陷：① 单元格里的**裸竖线**（GFM 里 `\|` 才转义，**反引号内的 `|` 也一样会截行**）；② 行的格数与表头不符。
- 判据是"按**未转义**竖线切格、再比对格数"，不是数竖线个数；带**防空转断言**（扫不到 10 张表即失败，否则路径写错也会静默通过）。
- 跑法：`node scripts/check-doc-tables.mjs [目录…]`（默认 `docs/`），退出码非 0 即失败。
- ⚠️ **行尾必须钉死 LF**：根 `.gitattributes` 给两个产物写了 `text eol=lf`。同步守卫是**逐字节**比对"现场生成结果 vs 入仓文件"，而 Windows 默认 `core.autocrlf=true` 会在 checkout 时把它们转成 CRLF → 守卫在**新 clone 上直接变红**（只有写下它们的机器是绿的，实测新检出是 4580/3207 行 CRLF）。
- **三份 DTO 镜像已迁移**（2026-09-18，OP-77 遗留收口）：`NewsArticle` / `CaseProject` / `SeriesItem` / `CatalogProduct` 与 `lib/catalog.ts` 的本地 `ApiEnvelope` 全部改为从契约派生，**"哪些字段一定在"来自数据库约束**（`Contract<…>` 第二个参数，与 `lib/api.ts` 同一套口径）。镜像**只声明前台消费的字段**——`status` / `creator` / `remark` / `version` 这类内部字段不声明，等于声明"前台只消费这些"，后端改它们的名字不会误伤。⚠️ `CatalogProduct` 的必填清单必须与 `lib/api.ts` 的 `ProductResponse` 保持一致：不一致的症状是"同一字段在管理端必填、在前台可空"，而它只在把一份对象传给另一边的函数时才报错，很难一眼看出根因。

### 6.3 公共组件

共 **13 个组件**。

| 组件 | 职责 |
|---|---|
| **Providers** | 顶层 Provider 组合：`AuthProvider > I18nextProvider`；接收 `initialLang` + `resources`（服务端按 cookie 加载的「当前语言 + en 回退」），经 `ensureI18n(resources, initialLang)` 同步初始化 i18n，首屏即正确语言、避免 SSR/CSR hydration mismatch |
| **ClientLayout** | 根布局主体：按 `pathname` 决定是否渲染 Navbar/Footer，始终渲染 BackToTop，包 `<main id="main-content">` |
| **AdminRoute** | 后台路由守卫：未认证→`/login`；非 ADMIN→`/`；过渡态 spinner / "权限不足"卡片 |
| **BackToTop** | 滚动 > 400px 显示的返回顶部按钮，`scrollTo({behavior:'smooth'})` |
| **EmailCaptureModal** | 下载前邮箱采集模态：验证邮箱、调 `submitContact` 上报线索、`trackEvent('email_capture')`、ESC 关闭、失败不阻塞下载 |
| **FileUpload** | `forwardRef` 拖拽上传：drag&drop+点击、进度条(XHR `upload.onprogress`)、预览(Blob URL)、删除、卸载清理、`useImperativeHandle` 暴露 `uploadFiles()` |
| **JsonLd** | 可复用 Schema.org 组件，支持 Organization/Product/BreadcrumbList/Article/FAQPage，渲染 `<script type="application/ld+json">` |
| **LanguageSwitcher** | 10 语言下拉，每语言自绘 SVG 国旗；切换写 localStorage + `language` cookie(max-age 1 年,SameSite=Lax) 同步 SSR |
| **LazyLoad** | 基于 `IntersectionObserver` 的懒加载容器，`threshold=0.1`、`once=true` |
| **admin/ProductForm** | 产品新增/编辑表单：companyCode 失焦校验、多图上传/排序/设主图、`FileUploadRef` 触发 pending 上传，导出 `ProductFormData` |
| **admin/Sidebar** | 后台侧边栏：10 项菜单、悬停展开(240px)否则 64px、显示 PENDING 联系数 badge、底部用户信息 |
| **layout/Navbar** | 公共顶部导航：滚动 > 50px 切背景、7 链接、下划线动画、已登录显示欢迎语 + ADMIN 入口 + 退出、移动端汉堡 |
| **layout/Footer** | 公共页脚：品牌描述 + 社交(Email/WhatsApp/LinkedIn) + 快速链接 + 产品分类 + 联系信息 |

### 6.4 库层 (lib)

#### lib/api.ts
- 单例 `apiClient = new ApiClient()`，导出全部 TS 接口类型（`ApiResponse<T>` 仅 `success/message/data?` 简化版；`PageResponse<T>` 含 content/totalElements/totalPages/size/number/first/last/empty；`ProductResponse` 含 `installationMethodName/materialName/seriesName` 装配字段）。
- `API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080'`。
- **双通道鉴权**：`request()` 统一 `credentials: 'include'`(生产同源由 httpOnly JWT cookie 处理)；`getHeaders()` 额外注入 `Authorization: Bearer <localStorage token>`(本地跨端口 :3000→:8080)。
- `handleResponse()`：读 `X-New-Token` 响应头刷新 localStorage(续期)；`translateErrorCode()` 用 i18n `auth.errors.*` 翻译后端错误码与字段级 validation 错误。
- `uploadFile()` 用 **XMLHttpRequest** 支持 `upload.onprogress` 进度。
- 接口分组：Auth、Products(CRUD+分页/搜索/分类/排序+copy+batchDelete+checkCompanyCode+exportUrl)、Contacts、Files(presignedUrl+confirm+upload+getByBusinessType+delete+getAll)、字典(Series/Materials/InstallationMethods)、Admin(users+settings+publicSettings+operationLogs)、CMS(Cases/News)。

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

#### lib/admin-theme.ts
共享内联样式常量(基于 `var(--admin-*)`)：`adminText`/`adminTextSecondary`/`adminTextMuted`/`gradientBtn`(135deg `#06d6f0`→`#a855f7`)/`adminInputStyle`/`adminErrorStyle`/`adminSuccessStyle`。

#### lib/analytics.ts
`trackEvent({action,category,label,value})` 与 `trackPageView(url)`：调 `window.gtag`，GA 未加载优雅降级；含 `Window.gtag` 全局类型声明。

#### lib/contact-form.ts
`ContactFormData`/`FormErrors` 接口；`validateForm`(name≥2/email 正则/message≥10)；`isFormValid()`。

### 6.5 国际化 (i18n)

- **实现**：客户端 i18n(`'use client'`)，`i18next`+`initReactI18next`。`i18n/index.ts` 导出 `ensureI18n(resources, lng)`——首次同步 `init`、后续增量 `addResourceBundle` 补齐（避免重复 init 报错、也避免跨请求语言包互相污染）；语言包**按需加载**，详见下条。
- **语言包按需加载（OP-11 / D7）**：`i18n/index.ts` **不再静态 import 全部 10 个语言包**（否则 ~269KB 全打进首屏）。改为：根布局（`app/layout.tsx`，服务端）按 cookie 读到的语言 `await loadLocale(lang)` + `loadLocale('en')` 只取「当前语言 + en 回退」，作为 `resources` 经 `Providers` 的 props 交给客户端 i18n **同步初始化**——首屏即正确语言、**无英文闪烁**，且首屏 JS 不再含其余 9 个包。`loadLocale`（`i18n/loadLocale.ts`）用动态 `import` 映射，每个语言包是独立 lazy chunk（不进首屏）。运行时切到尚未加载的语言时，`LanguageSwitcher` 才 `loadLocale` 再 `addResourceBundle`（罕见操作，异步可接受）。
- **支持 10 语言**：`en`(English/GB)、`zh`(中文/CN)、`ru`(Русский)、`es`(Español)、`pt`(Português/BR)、`ar`(العربية/SA)、`he`(עברית/IL)、`pl`(Polski)、`sr`(Srpski/RS)、`uk`(Українська/UA)。
- **初始语言**：根布局服务端 `cookies()` 读 `language` → `resolveLang()`（缺失/未知回落 `en`）；该语言作为 `lng` 随 `resources` 一起交给 `ensureI18n` 同步初始化，SSR **即按该语言渲染**（带 cookie 的用户首屏即为本语言，不再先 en 后切换）。浏览器端 `LanguageSwitcher` 读 cookie/localStorage 切换。`fallbackLng: 'en'`、`interpolation.escapeValue: false`。
- **locale 命名空间**：`nav`、`auth`(含 positions/sources/errors)、`home`、`about`、`products`、`productDetail`、`productCategories`、`categories`、`cases`、`news`、`contact`、`download`(含 videos/catalog)、`emailCapture`、`footer`、`notFound`、`upload`。
- **SSR 同步**：`layout.tsx` 服务端 `cookies()` 读 `language` → 决定 `<html lang>` 与注入 `window.__NEXT_LANGUAGE__`，并加载对应 `resources`；`Providers` 用 `initialLang` + `resources` 经 `ensureI18n` 初始化（取代原先的 `changeLanguage`，首屏即正确语言、无 hydration mismatch）；`LanguageSwitcher` 切换写 localStorage + cookie。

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

### 6.6 管理后台

#### 布局 (`app/admin/layout.tsx`)
- 整个 admin 段被 `AdminRoute` 包裹；`.admin-dark` 容器(CSS 变量实为 Bento 2.0 浅色配色)。
- 桌面端侧边栏在 flex 流中(不覆盖内容)，移动端 fixed overlay+drawer。
- 顶部 sticky header：汉堡菜单、返回网站链接、用户名/角色、头像(首字母)、退出(二次确认 modal)。
- 主内容区 `max-w-[1440px]` + `animate-pageEnter`。

#### 各管理页面（共 11 个）

| 路由 | 职责 |
|---|---|
| `/admin` | 仪表盘：4 KPI 卡(产品/联系/用户/系列+本月增量)、近 6 月趋势柱状图、最近产品/联系列表；并行 fetch 聚合 |
| `/admin/products` | 列表：分页(PAGE_SIZE=10)、搜索、分类过滤、排序、多选批量删除、复制、图片预览 modal |
| `/admin/products/new` | 新增：包装 `ProductForm`，提交后跳 `?created=1` |
| `/admin/products/[id]/edit` | 编辑：先 fetch 填充 `ProductForm`(`key={id}` 强制重挂载)；处理无效 ID/加载/错误三 fallback |
| `/admin/contacts` | 按状态过滤(PENDING/PROCESSING/COMPLETED)；打开详情自动 PENDING→PROCESSING；可回复+改状态+删除 |
| `/admin/users` | 列表 + 启用/禁用 toggle + 改角色(USER/ADMIN) |
| `/admin/dict` | 3 Tab(series/material/install)统一 CRUD 接口映射 |
| `/admin/cases` | 列表 + 编辑表单(title/titleEn/desc/descEn/sector/image/status/sortOrder) |
| `/admin/news` | 列表 + 编辑表单(featured/sortOrder/publishedAt/category) |
| `/admin/files` | 分页+搜索+类型过滤(image/video/document)，grid/list 视图切换 |
| `/admin/settings` | 分组(SITE/UPLOAD/SECURITY)编辑+保存 |

> **取数口径（OP-12，v2.27）**：上表 11 个页面的"进入页面即取数"**一律走 `lib/useAdminFetch.ts`**——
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

- **metadata**(`layout.tsx`)：`title.template='%s | Klearvoy'`、description、14 keywords、`metadataBase`、`alternates.canonical`（**无 `languages`**，见上）、`robots`(index/follow+googleBot)、`openGraph`(1200x630)、`twitter`(summary_large_image)、`icons`、`verification`(Google/Bing 预留)。`viewport` 单独导出含 `themeColor`。跨页共享的 `openGraph`/`twitter` 片段在 `app/shared-metadata.ts`（Next 对 metadata 是**浅层合并**，页面自己写了 `openGraph` 就会整块覆盖父级）。
- **内联 JSON-LD**(`layout.tsx` head)：`Organization`(logo/foundingDate 2010/contactPoint 佛山/+86-198-7859-9413/sameAs LinkedIn+Twitter)、`WebSite`(SearchAction→`/products?search=`)、`BreadcrumbList`(Home/Products/Contact)。
- **JSON-LD 输出点**：7 处内联（layout×2、about、cases、news、products/[id]×2），各自带页面级条件。**`components/JsonLd.tsx` 已删除**（OP-16：0 引用，且 `Article`/`FAQPage` 两个变体没有合法数据源）。
- **sitemap.ts**：静态页面列表 + 全部 `/products/[id]` 详情页（`size=500`，后端不可达时降级为静态页）；**不声明 `alternates.languages`**（同上）。
- **robots.ts**：`userAgent:*` allow `/`、disallow `['/admin/','/api/']`；**单独禁止 `GPTBot` 全站**；`sitemap`+`host` 指向 SITE_URL。
- **manifest.ts**：PWA，name `Klearvoy Hardware Furniture`、`display:standalone`、theme_color `#171717`、3 icons(48/192/512)、categories `['business','manufacturing']`。
- **其他**：`template.tsx` 每次路由切换 `trackPageView`(GA SPA 上报)；`next.config` `compress: true` + `removeConsole`（**`experimental.optimizeCss` 已于 OP-42 移除**，它依赖停止维护的 critters）；`<meta name="google" content="notranslate">` 防自动翻译。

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
  禁浅底 `zinc-400`、禁黄铜底白字、禁混用圆角档位、禁 `min-h-screen`、禁物理方向类。
- **图标**：唯一来源 `components/icons/index.tsx`（38 个具名组件），**内部包装 `@phosphor-icons/react/dist/ssr`**，
  字重统一取 `bold`。页面/组件里不再手写 `<svg>` 图标——守卫 `lib/icon.test.ts` 拦 `viewBox="0 0 24 24"`
  的内联 svg（Phosphor viewBox 是 256，手写 24 视口图标已归零，守卫为绝对规则）。
  尺寸走 `size` prop、颜色走父级 `text-*`、默认 `aria-hidden="true"`；
  **方向性图标内置 `rtl:rotate-180`** 并用逻辑方向命名（`ChevronStart`/`ChevronEnd`）。
  非图标的手写 svg（语言旗帜 `0 0 30 20`、播放键/进度环 `0 0 20 20`、多路径插图）不受管辖，
  故守卫无需白名单。调用点不得自传 `weight`——档位在模块内统一决定（`lib/design.test.ts` 守卫拦）。
- **守卫**：`lib/design.test.ts`（15 用例）拦冷灰类名 / 非档位圆角 / `min-h-screen` /
  调用点自传 weight / 已删 token / 黄铜底白字 / **删了 outline 不给焦点环** /
  **后台写 `outline-none`**（会盖掉作用域规则）**+ 该规则必须仍在** / **焦点指示色比 zinc-500 浅** / **后台用鼠标事件直接改 style**；`lib/rtl.test.ts`（4 用例）拦物理方向类；
  `lib/icon.test.ts`（3 用例）拦手写图标；`lib/navTheme.test.ts`（6 用例）拦"导航栏透明态名单 ↔ 页面源码"
  脱节；`lib/noEffectSetState.test.ts`（4 用例）拦"取数又走回 `set-state-in-effect` 白条"（含"11 个后台页必须仍引用 `useAdminFetch`"）；
  `lib/a11y.test.ts`（4 用例）拦"`<button>` 包住块级/标题元素"以及**整卡入口的覆盖式形状**
  （绝对定位铺满 + `aria-label` + 自闭合——**关键在形状不在标签名**，OP-09 起整卡入口是 `<Link>`）；
  `lib/detail-pages.test.ts`（8 用例）拦详情页接线四件事（路由存在 / 段下无段级 `loading.tsx` /
  详情页非客户端组件且必须 `notFound()` / 覆盖式链接数 == 详情路径调用数）。
  前两者的扫描器共用 `lib/sourceScan.ts`（`noEffectSetState` 刻意**不**去注释——要抓的东西就在注释里）。
  **别把守卫关掉**——那等于把口径退回成口头约定。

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
- `FileUpload` → `apiClient.getPresignedUrl()` / `confirmFileUpload()`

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

### 认证契约

- 双通道：`Authorization: Bearer <token>`(localStorage) + httpOnly Cookie `klearvoy_token`(防 XSS)。
- 滑动续期：后端 `JwtAuthenticationFilter` 在剩余半生命周期时下发 `X-New-Token` 响应头，前端 `handleResponse` 自动刷新 localStorage。
- 错误码翻译：后端返回机器码(`getCode()` 返回枚举名) → 前端 `translateErrorCode(code)` 用 i18n `auth.errors.<code>` 翻译。

### 文件直传流程（推荐）

```
1) 前端 → GET /api/files/presigned-url?businessType=product&fileName=xx.jpg
   ← 返回 { uploadUrl(PUT), fileUrl(最终访问), filePath(OSS key), fileName, expirationSeconds }

2) 前端 → PUT uploadUrl，Body = 文件二进制（XHR upload.onprogress 进度）

3) 上传成功 → POST /api/files/confirm（fileUrl/filePath/originalName/businessType/... 落库）
```

### 文件类型限制

（旧版维基 §7.2 完整表并入；扩展名清单与新版 FileService 白名单不一致，见下方注）

| 业务类型 | 允许类型 | 最大 |
|----------|----------|------|
| avatar / products | jpg/jpeg/png/gif/webp | 10MB |
| videos | mp4/avi/mov/wmv/flv | 500MB |
| document | pdf/doc/docx/xls/xlsx/ppt/pptx/txt | 50MB |

> **注（两版说法不一致，需人工复核）**：新版维基 §5.4 记 FileService 白名单为「图片 jpg/png/gif/webp(10MB)、视频 mp4/avi/mov/wmv/flv(500MB)、文档 pdf/doc/xls/ppt/txt(50MB)」，缺 `jpeg` 及文档类 `docx/xlsx/pptx`（旧版含）；大小限制两版一致。实际允许扩展名以 `FileService.validateFile` 代码为准。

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

> 启动后端后，表结构与字典/演示数据由 **Flyway 迁移**（`db/migration/V1..V4`）自动完成——V1 基线建表、V4 种子化字典/演示数据（INSERT IGNORE 幂等）；`schema.sql`/`data.sql` 均已删除。默认管理员由 `AdminBootstrapInitializer` 依 `ADMIN_EMAIL`/`ADMIN_PASSWORD` 环境变量幂等创建（`data.sql` 不含账号）。

### 8.3 启动后端

```bash
cd klearvoy-backend

# 1) 复制开发配置
cp src/main/resources/application-dev.example.yml src/main/resources/application-dev.yml
# 编辑 application-dev.yml 填入：spring.datasource.url/username/password、aliyun.oss.*、jwt.secret(≥32 字符)、jwt.expiration(默认 86400000=24h)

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
| API 健康检查 | http://localhost:8080/api/auth/me | 无需认证 |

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
- Nginx 反向代理 + HTTPS 终止（certbot 托管证书）。
- 详细拓扑与操作见 docs/handbook/部署手顺.md（唯一部署手顺）。

### 9.2 后端生产建议

1. **JWT Secret**：`openssl rand -hex 32` 生成强随机密钥(≥32 字符)。
2. **Profile**：`--spring.profiles.active=prod`，敏感值由环境变量注入(`DB_USERNAME/DB_PASSWORD/OSS_*/JWT_SECRET`)。
3. **CORS**：`WebConfig` 中限制允许的 Origin（不要 `*`）。
4. **MySQL**：生产账号只授必要权限(非 root)，开启慢查询日志。
5. **OSS**：使用 RAM 子账号 AK，仅授指定 Bucket Put/Get/Delete。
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

> 以下为代码审查中发现的待改进点，供后续维护参考（本次文档生成未做修改）。

1. **`application.yml` 含真实凭据且未 gitignore**：`klearvoy-backend/src/main/resources/application.yml` 第 30 行写入真实 DB 密码（原文为实际口令，已按维护规范脱敏为 `<redacted-db-password>`），第 41 行写入 JWT secret base64 字符串。`.gitignore` 仅排除 `application-dev.yml`，未排除 `application.yml`，存在凭据提交风险。建议将敏感值移至 `application-dev.yml`/`application-prod.yml`，或注入环境变量。
2. **`/admin/logs` 路由缺失**：`Sidebar` 菜单含 `/admin/logs`，但 `app/admin/logs/` 目录不存在；`apiClient.getOperationLogs` 接口已就绪但前端无页面消费——悬空链接，点击触发 admin `not-found`。
3. **download 页 PDF 资源缺失**：`app/download/page.tsx` 引用 `/assets/catalogs/*.pdf`，但 `public/assets/` 下只有 `images/` 与 `videos/`，下载会 404。
4. **react-hook-form 声明未使用（已解决）**：OP-53 已把该依赖从 `package.json` / 锁文件 / `node_modules` 三处一并删除（全站零 `import` 确认过）；三张表单的重复校验状态机**有意未重构**，属独立条目，不必先补回依赖。
5. **`--admin-cyan` 命名漂移**：变量名仍为 cyan，数值已改为 `#2563eb`(蓝)；`emerald→green` 同属色彩重命名遗留；`FileUpload`/`ProductForm` 仍引用 `var(--admin-cyan)`。
6. **后台"暗色"实为浅色**：`DESIGN_SYSTEM.md` 与组件类名 `admin-dark`/`admin-glow-cyan` 沿用旧暗色语义，CSS 变量已是 Bento 2.0 浅色调色板。
7. **`env` 文件无扩展名且含敏感密钥**：`klearvoy-web/env` 含 OSS AK/SK、DB 凭据、JWT_SECRET，需确认 `.gitignore` 规则覆盖（当前 `.gitignore` 未显式排除该路径），避免提交。
8. **测试覆盖盲区**：Auth/Security/JWT 集成测试、ProductService、CaseService、NewsService、ContactService、SystemSettingService 暂无测试。
9. **Cookie secure 标志**：`JwtAuthenticationFilter` 中 `setSecure(false)`，生产 HTTPS 环境应改为 `true`。
10. **管理员账号注入路径不一致（已解决）**：新增 `AdminBootstrapInitializer`，启动时依环境变量 `ADMIN_EMAIL`/`ADMIN_PASSWORD` 幂等创建 `role=ADMIN` 账号；README/CODE_WIKI 已同步（`data.sql` 不含账号）。

---

## 附：相关文档索引

- 项目总览：[README.md](./README.md)
- 后端详细：[klearvoy-backend/README.md](./klearvoy-backend/README.md)
- 前端详细：[klearvoy-web/README.md](./klearvoy-web/README.md)
- 设计系统：[klearvoy-web/DESIGN_SYSTEM.md](./klearvoy-web/DESIGN_SYSTEM.md)
- AI 编码规则：[klearvoy-web/AGENTS.md](./klearvoy-web/AGENTS.md)、[klearvoy-web/CLAUDE.md](./klearvoy-web/CLAUDE.md)
- 中文深度文档：[docs/handbook/](./docs/handbook/)（技术选型方案、项目架构与启停手顺、本地启动与测试手顺、Flyway 三篇、部署手顺、DBX 连接线上数据库手顺、Git 提交推送手顺）
- 服务器环境：[memory/server-environment.md](./memory/server-environment.md)

---

*文档生成时间：2026-09-07｜基于代码仓库实际状态编写（后端 11 实体 / 12 控制器 / 12 服务 / 11 仓库 / 13+13 DTO；前端 22 页面 / 13 组件 / 10 语言）。本文件于 2026-09 由 CODE_WIKI.md 与 CODE_WIKI.local.md 合并而成，此后仅此一份权威版本（CODE_WIKI.local.md 已删除）。*
