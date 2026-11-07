# Klearvoy — Code Wiki

> 本文档为 Klearvoy 官网项目的结构化 Code Wiki，基于对实际代码仓库的全量扫描生成，并合并旧版 CODE_WIKI.md 中仍真实有效的内容；涵盖项目整体架构、主要模块职责、关键类与函数说明、依赖关系、数据库设计、API 概览、认证流程以及项目运行方式。
>
> **维护说明**：本文件为唯一权威版本。2026-09 已把 CODE_WIKI.local.md 合并入本文件并删除该文件；旧版 CODE_WIKI.md 与本文说法冲突且无法裁定处，均保留两说并标注「注：两版说法不一致，需人工复核」。此后只维护本文件。

---

## 目录

- [1. 项目概述](#1-项目概述)
- [2. 整体架构](#2-整体架构)
- [3. 技术栈与依赖](#3-技术栈与依赖)（已拆分 ↗）
- [4. 目录结构总览](#4-目录结构总览)
- [5. 后端模块详解 (klearvoy-backend)](#5-后端模块详解-klearvoy-backend)（已拆分 ↗）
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
- [6. 前端模块详解 (klearvoy-web)](#6-前端模块详解-klearvoy-web)（已拆分 ↗）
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
- [7. 前后端协作与数据契约](#7-前后端协作与数据契约)（已拆分 ↗）
- [8. 项目运行方式](#8-项目运行方式)
- [9. 部署与生产](#9-部署与生产)（已拆分 ↗）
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
| **认证** | JWT 无状态 + HttpOnly Cookie 双载体，滑动过期（`X-New-Token`），绝对会话寿命默认 7 天 |
| **权限** | Spring Security RBAC（USER / ADMIN），`@PreAuthorize` 方法级 |
| **存储** | MySQL 存业务数据，阿里云 OSS 存媒体文件 |
| **国际化** | i18next 10 语言，Cookie + localStorage 持久化 |
| **SEO** | 动态 Metadata、JSON-LD、sitemap.xml、robots.txt |

---

## 3. 技术栈与依赖

> 本节已拆分至 [`docs/handbook/技术栈-依赖.md`](./docs/handbook/技术栈-依赖.md)。
> 内含后端依赖清单（pom.xml）、前端依赖清单（package.json）及运行时版本要求。

## 4. 目录结构总览

```
klearvoy-main/
├── klearvoy-backend/                # Spring Boot 后端服务
│   ├── src/main/java/com/klearvoy/
│   │   ├── KlearvoyBackendApplication.java   # 启动入口 (@EnableCaching)
│   │   ├── common/                          # ErrorCode（23 项）/ LikePattern / ProductSearchScope / ReviewStatus / SupportedLangs / QueryGuard / VersionGuard
│   │   ├── config/                          # SecurityConfig / JwtAuthenticationFilter / OpenApiConfig / WebConfig
│   │   │                                    #   + AdminBootstrapInitializer / DdlAutoProductionCheck / OssCredentialProductionCheck / PublicRateLimitFilter
│   │   │                                    #   + RequestIdFilter / RestAuthErrorHandler / OssReconciliationRunner / CacheConfig / CacheNames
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
│   ├── src/main/resources/                  # application*.yml / db/migration(Flyway V1~V25；V25 只给 contacts 加 version。删产品遗留列草稿未入库，不要执行) / logback-spring.xml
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
│   ├── components/                   # 23 个组件：layout/{Navbar,Footer} admin/{Sidebar,ProductForm,AdminDialog,ListState,TranslationsPanel}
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
├── .github/workflows/ci.yml         # CI：backend / web / smoke / secret-scan / docs / deploy
├── .github/workflows/migration-verify.yml  # 独立工作流（#23）：push main 每次跑；改了迁移路径的 PR 也跑。空库建全 V1~V25（V25 不删产品列）
├── memory/                          # 项目记忆 (server-environment.md)
├── logs/                            # 本地排查产物（**不该进仓库**，见 §10）
├── .gitignore
└── README.md                        # 项目总览
```

---

## 5. 后端模块详解 (klearvoy-backend)

> 本节已拆分至 [`docs/handbook/后端模块详解.md`](./docs/handbook/后端模块详解.md)。
> 内含启动入口、实体与表结构（27 实体 / 27 表）、Controller（17 个）、Service（17 个）、Repository（27 个）、DTO（26+30）、认证与安全链、业务逻辑、测试策略、API 概览、数据库 ER 等完整后端知识。

## 6. 前端模块详解 (klearvoy-web)

> 本节已拆分至 [`docs/handbook/前端模块详解.md`](./docs/handbook/前端模块详解.md)。
> 内含框架配置、页面路由（27 页）、公共组件（24 个）、数据层、状态管理、样式体系、i18n（10 语言）、构建与优化、SEO、测试策略等完整前端知识。

## 7. 前后端协作与数据契约

> 本节已拆分至 [`docs/handbook/前后端协作-数据契约.md`](./docs/handbook/前后端协作-数据契约.md)。
> 内含统一响应格式 `ApiResponse<T>`、分页契约、认证流程、API 版本与 URL 约定、错误码清单（23 项）及跨域配置。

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

> 本节已拆分至 [`docs/handbook/部署-生产.md`](./docs/handbook/部署-生产.md)。
> 内含服务器环境、JAR 构建与 systemd 服务、Nginx 配置（唯一事实源）、SSL/TLS、Flyway 迁移策略、健康与就绪探针、环境变量清单及安全响应头。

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
- 中文深度文档：[docs/handbook/](./docs/handbook/)（含后端模块详解、前端模块详解、技术栈、协作契约、部署与生产——均由 `CODE_WIKI.md` 拆分而来）（本地启动与测试手顺、部署手顺、上线脚本使用手顺、Flyway 三篇、DBX 连接线上数据库手顺、Git 提交推送手顺、图片存储迁移方案、静态媒体出仓方案）
- 服务器环境：[memory/server-environment.md](./memory/server-environment.md)

---

*文档生成时间：2026-09-07｜**2026-09-18 全量复核**（按目录实际文件重数计数、逐条实测 §10 的 10 条"已知问题"、把两处"两版说法不一致"按代码收敛）。⚠️ **2026-09-20 局部更新**：删掉客户端直传 OSS 链路（response DTO 14→**13**、测试类 39→**38**、用例 299→**280**、真实容器集成测试 5→**4**），并收敛三张表单的校验状态机（组件 19→**22**、前端用例 279→**305**）。⚠️ **2026-09-21 更新（B11 / OP-69 多语言改造）**：四实体名称·描述·正文从固定双语列迁到 4 张 `*_translations` 表（Flyway V7~V11）——实体 11→**15**、Repository 11→**15**、DTO 增 4 对 `*Translation` 与 `SeriesResponse`/`TranslationGenerationResponse`、新增机翻子系统（`translation/` 12 类 + `TranslationAdminController`）与公开/管理端**两条搜索口径**；前端新增 `/admin/translations` 独立页与 `TranslationsPanel` 组件、`lib/translations.ts`+`lib/translation-form.ts`+四个 `*-form-mapping.ts` 数据层，并修复 i18n SSR 并发串语言（方案 A）。⚠️ **2026-09-22 更新（B5 + B10 + B13）**：首页转化数据带落地（B5 = OP-61 的 A 档，组件 23→**24**）；`/products` **服务端化**（B10 = OP-68 完成）——搜索 / 排序 / 分页全部 URL 驱动、真实导航，新增 `lib/products-query.ts` 纯函数（页码 **1 起**、0/1 转换全链路唯一），后端新增 `search` + `category` + `seriesId` **组合查询**（`searchByFilters` / `searchByFiltersIncludingDrafts`，保公开读不泄露 draft 不变量）；`/products` 不再 `size=500`（B13 = OP-72 部分：缓存口径仍未拍板）；后端测试 47→**49** 类 / 389→**406** 用例（真实容器 8→**10**）、前端 403→**441** 用例（43→**46** 文件）。⚠️ **2026-09-22 补充（分页稳定性修复，OP-95）**：`/products` 服务端分页上线后**端到端实测**发现翻页**重复 + 漏行**——真库 15 条公开产品里有 **10 条 `createdAt` 完全相同**，排序只按 `createdAt desc`、无兜底键 → 并列顺序随执行计划漂移（`page=0` ∪ `page=1` 并集 **14/15**、id 14 重复、**id 16 一页都没有**）。抽出 `ProductController#stableSort` 统一追加唯一兜底键 `id`（公开列表 + 管理端列表 + 三个遗留公开端点共用一处实现），并补两条守卫（反射断言 `Sort` 形状 + 真容器全并列翻页，见 §5.6.4）；修复后同库实测并集 **15/15**、重复 `[]`、漏行 `[]`。后端测试 49→**51** 类 / 406→**411** 用例（真实容器 10→**11**），前端未改动。**同批发现但未修（已登记）**：`GET /api/files/admin/list` 越权（`SecurityConfig` 规则顺序写反 → 任何已审核的普通账号可读整个文件库，OP-96）、管理端 6 处分页点同类排序隐患（OP-95 遗留面）。⚠️ **2026-09-22 续批（OP-96 已修 + OP-95 遗留面收口）**：① `SecurityConfig` 里 `/api/files/admin/**` 提到 `GET /api/files/**` **之前**（先匹配先赢 → ADMIN 规则此前对 GET 是死规则；`FileController#listAllFiles` 又是该控制器**唯一**没写 `@PreAuthorize` 的端点），新增真实容器回归 `FileAdminListAuthorizationIntegrationTest`（匿名 401 / USER 403 / ADMIN 200 / 合法入口仍 200），变异把顺序改回去即**精确变红**；② 排序口径抽成 **`common/StableSort`（全仓唯一实现点）**，管理端 6 处分页点全部改调它，`ProductController#stableSort` 降级为白名单包装并委派，`queryProducts` 的排序内联进 `PageRequest.of`；新增 `StableSortTest`（4 例确定性）+ `PaginationSortConventionTest`（1 例**源码口径守卫**，扫 `src/main/java` 全部 `PageRequest.of`，含注释剥离与防空转断言）；③ **纠正一处错误知识**——`AuthService#getAllUsers` 原注释称"`createdAt` 同一微秒内并列概率可忽略"，而 DDL 里 `users.created_at` / `files.created_at` 是**秒级** `datetime`（不是 `datetime(6)`），同秒批量写入即并列；④ `ContactService#getAllContactsForExport` 同用该排序但**不分页**（无页边界），有意不改；⑤ 一条既有测试 `AuthServiceTest#getAllUsers_returnsPage` 被本批改红（它断言的是缺陷口径 `Sort.by("createdAt").descending()`），已改为 `Sort.by(DESC, "createdAt", "id")`。后端测试 51→**54** 类 / 411→**420** 用例（真实容器 11→**12**），前端本批**零改动**。⚠️ **2026-10-04 更新（2026 产品数据落库）**：实体 15→**27**、业务表 16→**27**（`V13` 加 8 张类目/风格系列/表面处理字典及其译文表、`V14` 加 `product_materials`/`product_finishes`/`product_variants` 并复活 `product_images`）、Repository 15→**27**、Controller 14→**17**（新增 ProductCategory/ProductStyle/SurfaceFinish 三个控制器）、Service 14→**17**、DTO 21+19→**26+30**；前端组件维持 **24**（实测无新增）；Flyway `V1~V12` → **`V1~V21`**；测试 54 类/420 例 → **67 类/526 例**。

当前基线：后端 **28 实体 / 17 控制器 / 24 服务 / 28 仓库 / 26 请求 + 30 响应 DTO / 114 测试类 1118 用例**（2026-10-26；测试规模的**唯一事实源**是 `docs/handbook/后端模块详解.md` §5.11，此处只放快照——**别在这儿堆历史沿革**）；前端 **27 页面 / 23 组件** / 10 语言 / **545 用例（51 文件）**。⚠️ 此前记的"40 个测试类"把共用支撑类 `config/AuthTestSupport.java` 也算进去了（它不是测试类），故 **54** 才是真实测试类数（`find` 会数出 **55** 个文件）——两个数别混着报。（**2026-10-04 现状**：已是 **67 个测试类**、`find` 数出 **69** 个 `.java`，多出的 2 个是支撑类 `AuthTestSupport` 与 `CapturingStatementInspector`。此后又新增 2 个测试类，基线更新为 **69 个测试类**（`find` 数出 **71** 个 `.java`）；**2026-10-12 再增 2 个测试类**（`service/ProductQueryServiceExportTest`、`security/LoginRateLimiterTest`，随 `ProductQueryService` 抽取与登录限流原子化一并补上），当前基线为 **71 个测试类**、`find` 数出 **73** 个 `.java` —— 这是 **2026-10-12 时点**；此后 R-04（`UserAdminAuthorizationIntegrationTest`）与 R-05（`QuotaServiceTest`）各增 1 类，**当前值以上句与 `后端模块详解.md` §5.11 为准**。）本文件于 2026-09 由 CODE_WIKI.md 与 CODE_WIKI.local.md 合并而成，此后仅此一份权威版本（CODE_WIKI.local.md 已删除）。⚠️ **2026-09-23 计数口径修正（架构评审复核）**：§1 与 §5.5 原写"**15 张实体表** / 15 张表"——把"实体"与"表"混用了：**实体 15 个、表 16 张**（`V1` 12 张 + `V7` 4 张），差的 `product_images` 是无对应实体的遗留死表（全仓 0 处引用）；同处"**23** 个公共组件"更正为 **24**（与当时 §6.3 及文末基线的 24 一致；2026-11-04 撤下 `StatisticsBand` 后当前基线为 **23**）。*
