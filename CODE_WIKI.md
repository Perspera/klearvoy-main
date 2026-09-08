# Klearvoy 代码维基 (Code Wiki)

> 本文档为 Klearvoy 项目的完整代码维基，涵盖项目整体架构、模块职责、关键类与函数、依赖关系及运行方式。
> 生成日期：2026-09-06 · 最后同步代码版本：main 分支

---

## 目录

- [1. 项目概述](#1-项目概述)
- [2. 系统架构总览](#2-系统架构总览)
- [3. 技术栈](#3-技术栈)
- [4. 后端详解 (klearvoy-backend)](#4-后端详解-klearvoy-backend)
  - [4.1 包结构](#41-包结构)
  - [4.2 启动类](#42-启动类)
  - [4.3 配置层 config](#43-配置层-config)
  - [4.4 控制器层 controller](#44-控制器层-controller)
  - [4.5 服务层 service](#45-服务层-service)
  - [4.6 仓库层 repository](#46-仓库层-repository)
  - [4.7 实体层 entity](#47-实体层-entity)
  - [4.8 DTO 层 dto](#48-dto-层-dto)
  - [4.9 异常处理 exception](#49-异常处理-exception)
  - [4.10 安全层 security](#410-安全层-security)
  - [4.11 工具层 util](#411-工具层-util)
- [5. 前端详解 (klearvoy-web)](#5-前端详解-klearvoy-web)
  - [5.1 目录结构](#51-目录结构)
  - [5.2 App Router 路由](#52-app-router-路由)
  - [5.3 组件层 components](#53-组件层-components)
  - [5.4 Lib 层](#54-lib-层)
  - [5.5 国际化 i18n](#55-国际化-i18n)
  - [5.6 配置文件](#56-配置文件)
- [6. 依赖关系](#6-依赖关系)
- [7. 核心业务流程](#7-核心业务流程)
  - [7.1 认证与授权流程](#71-认证与授权流程)
  - [7.2 文件上传（阿里云 OSS 预签名直传）](#72-文件上传阿里云-oss-预签名直传)
  - [7.3 错误处理机制](#73-错误处理机制)
- [8. 项目运行方式](#8-项目运行方式)
  - [8.1 环境要求](#81-环境要求)
  - [8.2 后端启动](#82-后端启动)
  - [8.3 前端启动](#83-前端启动)
  - [8.4 测试](#84-测试)
- [9. 部署要点](#9-部署要点)

---

## 1. 项目概述

**Klearvoy** 是一个面向高端五金家具行业的官方网站项目，采用**前后端分离**架构，集产品展示、采购商注册、后台管理于一体。

- **业务领域**：五金家具（衣柜五金、拉手、铰链、滑轨等）制造与销售
- **核心定位**：企业品牌官网 + 采购商门户 + 内容管理后台
- **目标用户**：全球采购商（前台 10 语言浏览）、企业管理员（后台 CMS）

---

## 2. 系统架构总览

```
┌───────────────────────────────────────────────────────────────┐
│                         用户浏览器                              │
├───────────────────────┬───────────────────────────────────────┤
│   前台展示 (SSR/SSG)   │      后台管理 (CSR)                    │
│  / /products /cases   │      /admin/*                          │
│  /news /about /...    │      仪表盘/产品/字典/用户/日志         │
└───────────┬───────────┴───────────────┬───────────────────────┘
            │                           │
      ┌─────▼───────────────────────────▼──────┐
      │          Nginx (反向代理 + HTTPS)        │
      │    静态资源 .next/static  +  API 转发    │
      └──────────────┬──────────────────────────┘
                     │
          ┌──────────▼──────────┐
          │  Next.js 16 前端     │  端口 3000
          │  (React 19 + TS)    │
          └──────────┬──────────┘
                     │  /api/*  (JWT Bearer / HttpOnly Cookie)
          ┌──────────▼──────────┐
          │  Spring Boot 3 后端  │  端口 8080
          │  (Java 21 + JPA)    │
          └──────────┬──────────┘
                     │
        ┌────────────▼────────────┐
        │   MySQL 8.x    │ 阿里云 OSS │
        │   业务数据     │ 图片/文件    │
        └───────────────────────────┘
```

### 架构特点

| 维度 | 说明 |
|------|------|
| **分层** | 标准三层架构 Controller → Service → Repository → Entity |
| **前端渲染** | Next.js App Router，前台 SSR/SSG，后台 CSR |
| **认证** | JWT 无状态 + HttpOnly Cookie 双载体，滑动过期 |
| **权限** | Spring Security RBAC（USER / ADMIN），`@PreAuthorize` 方法级 |
| **存储** | MySQL 存业务数据，阿里云 OSS 存媒体文件 |
| **国际化** | i18next 10 语言，Cookie + localStorage 持久化 |
| **SEO** | 动态 Metadata、JSON-LD、sitemap.xml、robots.txt |

---

## 3. 技术栈

### 后端

| 技术 | 版本 | 用途 |
|------|------|------|
| Spring Boot | 3.2.0 | REST 框架 |
| Java | 21 (LTS) | 运行环境 |
| Spring Data JPA / Hibernate 6 | — | ORM 持久层 |
| Spring Security | 6.x | 认证授权 |
| JJWT | 0.12.3 | JWT HMAC-SHA256 |
| MySQL Connector/J | 8.x | JDBC |
| Bean Validation | — | `@Valid` 参数校验 |
| Lombok | — | 减少样板代码 |
| 阿里云 OSS SDK | 3.17.4 | 对象存储 |
| Logback | — | 日志 |
| JUnit 5 + MockMvc | — | 测试 |

### 前端

| 技术 | 版本 | 用途 |
|------|------|------|
| Next.js | 16.2.4 (Turbopack) | 前端框架 |
| React | 19.2.4 | UI 库 |
| TypeScript | 5+ | 类型安全 |
| Tailwind CSS | 4+ | CSS 框架（零配置 `@theme`） |
| Framer Motion | 12.38 | 动效 |
| i18next | 26.0.7 | 国际化 |
| react-i18next | 17.0.4 | React 国际化绑定 |
| React Hook Form | 7.73.1 | 表单处理 |
| Phosphor Icons | 2.1.10 | 图标 |
| Critters | 0.0.23 | 关键 CSS 内联 |

---

## 4. 后端详解 (klearvoy-backend)

### 4.1 包结构

```
com.klearvoy/
├── KlearvoyBackendApplication.java   # Spring Boot 启动类
├── common/                           # 公共：ErrorCode 枚举
├── config/                           # 配置类 (Security / JWT Filter / CORS)
├── controller/                       # REST 控制器 (13 个)
├── dto/                              # 请求/响应 DTO
│   ├── request/
│   └── response/
├── entity/                           # JPA 实体 (12 张表)
├── exception/                        # 全局异常处理
├── repository/                       # JPA Repository (13 个)
├── security/                         # 登录限流
├── service/                          # 业务逻辑层 (12 个)
└── util/                             # 工具类 (JWT / OSS)
```

### 4.2 启动类

**`KlearvoyBackendApplication.java`** — Spring Boot 主入口，`@SpringBootApplication` 自动扫描 `com.klearvoy` 下所有组件。

### 4.3 配置层 config

#### SecurityConfig.java

- 禁用 CSRF（无状态 API）
- 会话策略：`STATELESS`
- URL 权限规则：
  - 公开：`/api/auth/register|login|logout`、GET `/api/products/**`、POST `/api/contacts`、GET `/api/public/*`、GET `/api/series`、`/api/materials`、`/api/installation-methods`
  - 需登录：GET `/api/files/**`
  - 需 ADMIN：`/api/files/admin/**` 及所有写操作
  - 其余全部 `authenticated`
- 提供 Bean：`SecurityFilterChain`、`PasswordEncoder` (BCrypt)、`DaoAuthenticationProvider`、`AuthenticationManager`

#### JwtAuthenticationFilter.java

`OncePerRequestFilter`，每个请求执行一次：

| 方法 | 作用 |
|------|------|
| `doFilterInternal()` | 从 Header `Authorization: Bearer xxx` 或 HttpOnly Cookie `klearvoy_token` 提取 JWT → 解析 → 验证 → 写入 `SecurityContext` |
| `extractJwtFromRequest()` | 双渠道提取 Token |
| `setJwtCookie()` | 写入 HttpOnly Cookie（SameSite=Lax，24h） |
| `clearJwtCookie()` | 登出时清除 Cookie |

**滑动过期机制**：Token 剩余有效期不足一半时，自动生成新 Token，通过响应头 `X-New-Token` 返回，前端自动续期。

#### WebConfig.java

- CORS 配置：`allowCredentials=true`，允许所有 Origin/Header/Method，暴露 `X-New-Token` 响应头

### 4.4 控制器层 controller

13 个 REST 控制器，统一返回 `ApiResponse<T>`：

| 控制器 | 路径前缀 | 职责 |
|--------|----------|------|
| AuthController | `/api/auth` | 注册/登录/登出/当前用户 |
| ProductController | `/api/products` | 产品 CRUD、搜索、按材质/状态筛选、CSV 导出、复制、批量删除 |
| SeriesController | `/api/series` | 系列字典 CRUD（带缓存） |
| MaterialController | `/api/materials` | 材质字典 CRUD |
| InstallationMethodController | `/api/installation-methods` | 安装方式字典 CRUD |
| CaseController | `/api/public/cases` + `/api/admin/cases` | 案例：前台公开列表 + 后台 CRUD |
| NewsController | `/api/public/news` + `/api/admin/news` | 新闻：前台公开列表 + 后台 CRUD |
| ContactController | `/api/contacts` | 联系表单提交、后台回复/状态管理/CSV 导出 |
| FileController | `/api/files` | 文件上传、OSS 预签名 URL、确认、列表、删除 |
| UserAdminController | `/api/admin/users` | 用户启用/禁用、角色切换 |
| OperationLogController | `/api/admin/logs` | 操作日志分页查询 |
| SystemSettingController | `/api/public/settings` + `/api/admin/settings` | 系统设置读取/批量更新 |
| FileController | — | 含 `/api/files/admin/list` 管理端文件库 |

### 4.5 服务层 service

| 服务 | 职责 |
|------|------|
| AuthService | 注册（BCrypt 加密、默认 USER 角色、`enabled=false` 待审核）、登录（限流 + 认证 + 签发 JWT）、当前用户、用户状态/角色管理 |
| ProductService | 产品 CRUD、复制（自动生成 `-副本` 编码）、搜索（JPQL LIKE）、CSV 导出（UTF-8 BOM）、操作日志 |
| SeriesService / MaterialService / InstallationMethodService | 字典 CRUD，列表带 `@Cacheable` 缓存 |
| CaseService / NewsService | CMS 内容 CRUD，前台仅返回 `PUBLISHED` 状态 |
| ContactService | 联系表单、回复、状态流转（PENDING→REPLIED→CLOSED）、CSV 导出 |
| FileService | 文件类型/大小校验、OSS 上传、预签名 URL、确认落库、按业务类型查询、删除 |
| OperationLogService | 记录操作日志（自动注入操作者 ID/姓名/IP）、分页筛选查询 |
| SystemSettingService | 按 group 分组读取设置、批量更新 |
| CustomUserDetailsService | Spring Security `loadUserByUsername`，按 email 查用户 |

### 4.6 仓库层 repository

所有 Repository 继承 `JpaRepository<Entity, Long>`，利用 Spring Data 方法名派生查询 + 自定义 `@Query`：

| 仓库 | 关键方法 |
|------|----------|
| UserRepository | `findByEmail()`, `existsByEmail()` |
| ProductRepository | `findByCompanyCode()`, `existsByCompanyCode()`, `findByStatus()`, `findByMaterial()`, `searchByKeyword()` (JPQL LIKE nameCn/nameEn/companyCode), `findBySeriesId()` |
| FileRepository | `findByBusinessType()`, `findByBusinessTypeAndBusinessId()`, `findByBusinessType()` (Page) |
| OperationLogRepository | `findByFilters(action, targetType, pageable)` |
| SystemSettingRepository | `findBySettingGroup()` |
| CaseRepository / NewsRepository | `findByStatus()` (前台公开数据) |

### 4.7 实体层 entity

12 个 JPA 实体对应数据库表：

| 实体 | 表名 | 说明 |
|------|------|------|
| User | users | 用户：email/password/name/phone/company/role/enabled，实现 `UserDetails` |
| Product | products | 产品：companyCode(唯一)/nameCn/nameEn/material/installationMethod/series(多对一)/imagePaths(JSON)/status/creator |
| Series | series | 系列字典：name(唯一)/description |
| Material | materials | 材质字典：code(唯一)/name |
| InstallationMethod | installation_methods | 安装方式字典：code/name |
| CaseEntity | case_projects | 案例：title/titleEn/sector/image/status/sortOrder |
| NewsEntity | news_articles | 新闻：title/titleEn/category/image/status/featured/sortOrder/publishedAt |
| Contact | contacts | 联系表单：name/email/phone/company/subject/message/status(PENDING/REPLIED/CLOSED)/adminReply |
| FileRecord | files | 文件记录：originalName/fileName/fileUrl/filePath/businessType/businessId/fileSize/suffix/uploaderId |
| OperationLog | operation_logs | 操作日志：operatorId/operatorName/action/targetType/targetId/detail/ip |
| SystemSetting | system_settings | 键值设置：settingKey(唯一)/settingValue/settingType/settingGroup(SITE/UPLOAD/SECURITY)/label |

**通用模式**：所有实体使用 `@PrePersist` / `@PreUpdate` 自动维护 `createdAt` / `updatedAt`。

### 4.8 DTO 层 dto

**请求 DTO**（`@Valid` 校验）：
- `LoginRequest`（email/password）
- `RegisterRequest`（email/password/name/phone/company/country/position/source）
- `ProductCreateRequest` / `ProductUpdateRequest`
- `DictCreateRequest` / `DictUpdateRequest`（系列/材质/安装方式通用）
- `NewsRequest` / `CaseRequest`
- `ContactCreateRequest` / `ContactReplyRequest`
- `UserRoleRequest` / `UserStatusRequest`
- `SettingsUpdateRequest`

**响应 DTO**：
- `ApiResponse<T>`：统一包装 `{success, message, description, data, timestamp, path}`
- `LoginResponse`：`accessToken` + `user`
- `ProductResponse`：含 `materialName`/`installationMethodName`/`seriesName` 翻译字段
- `PresignedUrlResponse`：`uploadUrl`/`fileUrl`/`filePath`/`fileName`/`expirationSeconds`
- `BatchUploadResponse`：`successCount`/`failCount`/`successFiles`/`failFiles`

### 4.9 异常处理 exception

**异常类**：
- `BusinessException`：业务异常，携带错误码字符串
- `ResourceNotFoundException`：资源 404
- `RateLimitException`：登录限流，含 `retryAfterSeconds`

**GlobalExceptionHandler**（`@RestControllerAdvice`）统一拦截，将所有异常转为 `ApiResponse`：

| 异常 | HTTP 状态 | 错误码 |
|------|-----------|--------|
| ResourceNotFoundException | 404 | NOT_FOUND |
| BusinessException | 400 | BAD_REQUEST |
| BadCredentialsException | 401 | INVALID_CREDENTIALS |
| DisabledException | 403 | ACCOUNT_DISABLED |
| AccessDeniedException | 403 | ACCESS_DENIED |
| MethodArgumentNotValidException | 400 | VALIDATION_ERROR（含字段级错误 Map） |
| ExpiredJwtException | 401 | TOKEN_EXPIRED |
| RateLimitException | 429 | RATE_LIMITED |
| Exception (兜底) | 500 | INTERNAL_ERROR |

**ErrorCode 枚举**：集中定义所有错误码，含中英文描述（`INVALID_CREDENTIALS`、`EMAIL_ALREADY_EXISTS`、`TOKEN_EXPIRED` 等）。

### 4.10 安全层 security

**LoginRateLimiter.java** — 基于内存的 IP 登录限流：

| 参数 | 值 |
|------|-----|
| 最大尝试次数 | 5 次 |
| 时间窗口 | 5 分钟 |
| 锁定时长 | 15 分钟 |

- `checkAllowed(ip)`：返回剩余锁定秒数，0 表示允许
- `recordFailure(ip)`：记录失败，达阈值后锁定
- `clear(ip)`：登录成功后清除记录

### 4.11 工具层 util

#### JwtUtils.java

JJWT 封装，HMAC-SHA256 签名：

| 方法 | 作用 |
|------|------|
| `generateToken(UserDetails)` | 签发基础 Token |
| `generateTokenWithRole(UserDetails, role)` | 签发含 role claim 的 Token |
| `extractUsername(token)` | 解析 subject（email） |
| `extractExpiration(token)` | 解析过期时间 |
| `validateToken(token, UserDetails)` | 校验用户名匹配 + 未过期 |
| `getJwtExpiration()` | 获取有效期（毫秒） |

配置项：`jwt.secret`（≥32 字符）、`jwt.expiration`（默认 86400000ms = 24h）

#### AliOssUtil.java

阿里云 OSS SDK 封装：

| 方法 | 作用 |
|------|------|
| `upload(MultipartFile, businessType)` | 后端中转上传，返回 URL |
| `generatePresignedUrl(businessType, fileName, expirationSeconds)` | 生成预签名 PUT URL（前端直传） |
| `delete(filePath)` | 删除 OSS 对象 |
| `exists(filePath)` / `getFileSize(filePath)` | 检查存在/获取大小 |
| `generateFileName(originalName)` | UUID 去横线 + 原后缀 |
| `getBasePath(businessType)` | 业务类型→存储路径映射 |

**业务路径映射**：`avatar`→`images/avatar/`、`products`→`images/products/`、`videos`→`videos/products/`、`document`→`files/document/`

**未配置时自动降级**：返回 mock URL，方便本地开发。

---

## 5. 前端详解 (klearvoy-web)

### 5.1 目录结构

```
klearvoy-web/
├── app/                       # Next.js App Router
│   ├── layout.tsx             # 根布局：html + Providers + ClientLayout
│   ├── page.tsx               # 首页
│   ├── globals.css            # Tailwind + @theme 设计令牌
│   ├── products/              # 产品中心
│   ├── cases/ news/ about/ contact/ download/
│   ├── login/ register/
│   └── admin/                 # 后台管理（暗色主题）
├── components/
│   ├── Providers.tsx          # i18n + AuthContext
│   ├── AdminRoute.tsx         # 后台路由守卫
│   ├── ClientLayout.tsx       # 动效容器
│   ├── layout/ (Navbar, Footer)
│   ├── admin/ (Sidebar, ProductForm)
│   └── (FileUpload, JsonLd, LanguageSwitcher, ...)
├── lib/                       # api.ts / auth.tsx / analytics.ts / ...
├── i18n/                      # 10 语言
├── public/assets/             # 图片/视频
├── next.config.ts
└── package.json
```

### 5.2 App Router 路由

**前台页面（公开，浅色主题）**

| 路径 | 页面 |
|------|------|
| `/` | 首页 Hero + 精选产品 + 案例预览 |
| `/products` | 产品列表 + 搜索 + 材质/系列/安装方式筛选 + 排序 |
| `/products/[id]` | 产品详情（主图画廊 + 参数 + 相关推荐） |
| `/cases` | 案例展示 |
| `/news` | 新闻动态 |
| `/about` | 关于我们 |
| `/contact` | 联系我们 + 留言表单 |
| `/download` | 资料下载 |
| `/login` / `/register` | 认证页 |

**后台管理（需 ADMIN，暗色科技风）**

| 路径 | 功能 |
|------|------|
| `/admin` | 仪表盘（统计 + 图表 + 最近活动） |
| `/admin/products` | 产品管理（搜索/筛选/批量删除/CSV 导出） |
| `/admin/products/new`、`/admin/products/[id]/edit` | 产品新建/编辑 |
| `/admin/cases`、`/admin/news` | 案例/新闻 CRUD |
| `/admin/contacts` | 联系表单回复 + 状态管理 |
| `/admin/dict` | 系列/材质/安装方式字典三合一管理 |
| `/admin/files` | 文件库管理 |
| `/admin/users` | 用户启用/禁用 + 角色切换 |
| `/admin/settings` | 系统设置分组配置 |

### 5.3 组件层 components

| 组件 | 职责 |
|------|------|
| Providers.tsx | 根 Provider，包裹 `AuthProvider` + `I18nextProvider`，SSR/CSR 语言同步避免 hydration mismatch |
| ClientLayout.tsx | 客户端布局，Framer Motion 页面过渡动画容器 |
| AdminRoute.tsx | 后台守卫：未登录跳 `/login`，非 ADMIN 跳首页，显示加载/无权限状态 |
| FileUpload.tsx | 文件上传组件，支持 OSS 预签名直传 + 进度条 |
| LanguageSwitcher.tsx | 10 语言切换器，写入 Cookie + localStorage |
| JsonLd.tsx | JSON-LD 结构化数据注入（SEO） |
| layout/Navbar.tsx | 顶部导航（登录状态 + 语言切换 + 后台入口） |
| layout/Footer.tsx | 页脚（版权/联系/导航） |
| admin/Sidebar.tsx | 后台侧边栏（暗色渐变 + 图标导航） |
| admin/ProductForm.tsx | 产品新建/编辑通用表单 |
| BackToTop.tsx | 回到顶部按钮 |
| EmailCaptureModal.tsx | 邮箱订阅弹窗 |
| LazyLoad.tsx | 懒加载包装器 |

### 5.4 Lib 层

#### api.ts — API 客户端

`ApiClient` 类，单例导出 `apiClient`：

- `API_BASE_URL`：`process.env.NEXT_PUBLIC_API_URL`，生产空串走相对路径（Nginx 同域代理）
- `getHeaders()`：自动注入 `Authorization: Bearer <token>`（从 localStorage 读取）
- `request()`：统一 `fetch`，`credentials: 'include'` 携带 HttpOnly Cookie
- `handleResponse()`：
  - 自动读取 `X-New-Token` 响应头续期 Token
  - 401/错误码通过 `i18n.t('auth.errors.${code}')` 翻译为当前语言提示
  - 字段级校验错误自动翻译
- 方法分类：认证、产品、字典、联系、文件（预签名直传 + XHR 进度上传）、用户、设置、日志、案例/新闻 CMS

#### auth.tsx — 认证上下文

`AuthContext` + `useAuth()` Hook：

| 状态/方法 | 作用 |
|-----------|------|
| `user` / `token` | 当前用户对象 + JWT |
| `isAuthenticated` | 是否已登录（含用户对象有效性校验） |
| `isAdmin` | 是否 ADMIN 角色 |
| `login(token, user)` | 保存到 localStorage（`authToken`/`authUser`） |
| `logout()` | 调后端清 Cookie + 清 localStorage |
| `checkAuth()` | 调 `/api/auth/me` 刷新用户信息 |
| `isLoading` | 初始化加载状态 |

#### 其他

- `analytics.ts`：GA4 埋点（load/pageView/event）
- `contact-form.ts`：联系表单提交辅助
- `admin-theme.ts`：后台暗色主题 CSS 变量常量

### 5.5 国际化 i18n

**`i18n/index.ts`** — i18next 初始化：

- 10 种语言：`zh` / `en` / `ru` / `es` / `pt` / `ar` / `he` / `pl` / `uk` / `sr`
- 语言检测优先级：Cookie `language` → localStorage `language` → 默认 `en`
- `fallbackLng: 'en'`

**切换流程**：`LanguageSwitcher` → 写 Cookie + localStorage + `i18n.changeLanguage()` → 全站重渲染

> **SEO/SSR 语言范围（既定决策）**：服务端渲染与 SEO 仅覆盖 `zh`/`en`（`app/layout.tsx` 只把 Cookie 映射为 zh/en 的 `html lang`）；`ru/es/pt/ar/he/pl/uk/sr` 等其余语言为**客户端切换行为**，无独立 SSR/SEO 页面。该取舍为有意接受，如需多语言 SEO 再另行扩展。

### 5.6 配置文件

| 文件 | 说明 |
|------|------|
| `next.config.ts` | 图片 AVIF/WebP 转换、远程域名白名单、`optimizeCss`(Critters)、生产删 console |
| `postcss.config.mjs` | Tailwind CSS 4 PostCSS 插件 |
| `eslint.config.mjs` | ESLint 9 flat config |
| `tsconfig.json` | TypeScript strict 模式 |
| `env` | 环境变量参考模板（`NEXT_PUBLIC_API_URL`、`NEXT_PUBLIC_SITE_URL`、`NEXT_PUBLIC_GA_ID`） |

---

## 6. 依赖关系

### 后端依赖

```
Controller (13)
    │  依赖
    ▼
Service (12) ──── 依赖 ────► OperationLogService (日志横切)
    │                            ▲
    ▼                            │
Repository (13) ── JPA ──► Entity (12)
    │
    ▼
MySQL 8.x
```

**服务间依赖**：
- `AuthService` → `UserRepository`、`JwtUtils`、`AuthenticationManager`、`OperationLogService`、`LoginRateLimiter`
- `ProductService` → `ProductRepository`、`SeriesRepository`、`MaterialRepository`、`InstallationMethodRepository`、`OperationLogService`
- `FileService` → `FileRepository`、`AliOssUtil`
- `OperationLogService` → `OperationLogRepository`

**配置依赖**：
- `SecurityConfig` → `CustomUserDetailsService`、`JwtAuthenticationFilter`
- `JwtAuthenticationFilter` → `JwtUtils`、`CustomUserDetailsService`

### 前端依赖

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

## 7. 核心业务流程

### 7.1 认证与授权流程

```
前端                                后端
 │                                   │
 │ POST /api/auth/login {email,pwd}  │
 │──────────────────────────────────►│ AuthService.login()
 │                                   │  ├─ LoginRateLimiter.checkAllowed(ip)
 │                                   │  ├─ AuthenticationManager.authenticate()
 │                                   │  ├─ JwtUtils.generateTokenWithRole()
 │                                   │  └─ OperationLogService.log("LOGIN")
 │  200 {accessToken, user}          │
 │  + Set-Cookie: klearvoy_token     │
 │◄──────────────────────────────────│
 │                                   │
 │ localStorage 存 token + user      │
 │                                   │
 │ 后续请求:                         │
 │ Authorization: Bearer <token>     │
 │ Cookie: klearvoy_token=xxx        │
 │──────────────────────────────────►│ JwtAuthenticationFilter
 │                                   │  ├─ 解析 JWT
 │                                   │  ├─ loadUserByUsername()
 │                                   │  ├─ validateToken()
 │                                   │  ├─ 写入 SecurityContext
 │                                   │  └─ 若剩余<半有效期 → X-New-Token 续期
 │                                   │
 │ @PreAuthorize("hasRole('ADMIN')") │
 │ 校验通过放行                       │
```

**角色**：`USER`（采购商，注册后默认禁用待审核）、`ADMIN`（管理员）

### 7.2 文件上传（阿里云 OSS 预签名直传）

```
前端                              后端                        OSS
 │                                 │                           │
 │ 1. GET /api/files/presigned-url │                           │
 │    ?businessType=products       │                           │
 │    &fileName=photo.jpg          │                           │
 │────────────────────────────────►│ AliOssUtil                │
 │                                 │  .generatePresignedUrl()  │
 │  {uploadUrl, fileUrl,           │                           │
 │   filePath, fileName}           │                           │
 │◄────────────────────────────────│                           │
 │                                 │                           │
 │ 2. PUT uploadUrl (文件二进制)    │                           │
 │────────────────────────────────────────────────────────────►│
 │                                 │                           │
 │ 3. POST /api/files/confirm      │                           │
 │    {fileUrl, filePath, ...}     │                           │
 │────────────────────────────────►│ FileService              │
 │                                 │  .confirmFileUpload()     │
 │  {file record}                  │  → FileRecord 落库        │
 │◄────────────────────────────────│                           │
```

**文件类型限制**：

| 业务类型 | 允许类型 | 最大 |
|----------|----------|------|
| avatar / products | jpg/jpeg/png/gif/webp | 10MB |
| videos | mp4/avi/mov/wmv/flv | 500MB |
| document | pdf/doc/docx/xls/xlsx/ppt/pptx/txt | 50MB |

### 7.3 错误处理机制

```
Controller 抛出异常
      │
      ▼
GlobalExceptionHandler (@RestControllerAdvice)
      │
      ├─ ResourceNotFoundException → 404 NOT_FOUND
      ├─ BusinessException        → 400 (自定义 message)
      ├─ BadCredentialsException  → 401 INVALID_CREDENTIALS
      ├─ AccessDeniedException    → 403 ACCESS_DENIED
      ├─ MethodArgumentNotValid   → 400 VALIDATION_ERROR + 字段错误 Map
      ├─ ExpiredJwtException      → 401 TOKEN_EXPIRED
      ├─ RateLimitException       → 429 RATE_LIMITED + Retry-After
      └─ Exception (兜底)         → 500 INTERNAL_ERROR
      │
      ▼
统一 ApiResponse {success:false, message:错误码, description:中文描述, data, timestamp, path}
      │
      ▼
前端 api.ts handleResponse()
      ├─ 读取 data.message 作为错误码
      ├─ i18n.t(`auth.errors.${code}`) 翻译为当前语言
      └─ 字段级错误也逐条翻译
```

---

## 8. 项目运行方式

### 8.1 环境要求

| 工具 | 最低版本 |
|------|---------|
| JDK | 21 (LTS) |
| Maven | 3.8+ |
| MySQL | 8.0+ |
| Node.js | 20+ (LTS) |
| npm | 9+ |

### 8.2 后端启动

```bash
cd klearvoy-backend

# 1. 复制开发配置模板
cp src/main/resources/application-dev.example.yml src/main/resources/application-dev.yml
# 编辑填入：数据库连接、OSS 配置、JWT secret

# 2. 创建数据库
mysql -u root -p -e "CREATE DATABASE klearvoy_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

# 3. 启动（首次会下载依赖）
mvn spring-boot:run
```

**验证**：`curl http://localhost:8080/api/auth/me` → `401 {"success":false,"message":"UNAUTHORIZED","description":"请先登录",...}`（未认证访问返回 401 JSON）

**默认管理员**：`data.sql` 不含账号。启动前设置环境变量 `ADMIN_EMAIL` / `ADMIN_PASSWORD`，`AdminBootstrapInitializer` 会幂等创建 `role=ADMIN` 账号，例如：
```bash
ADMIN_EMAIL=admin@klearvoy.com ADMIN_PASSWORD=<你的密码> mvn spring-boot:run
```

**生产打包运行**：
```bash
mvn clean package -DskipTests
java -Xms512m -Xmx2g -jar target/klearvoy-backend-1.0.0.jar --spring.profiles.active=prod
```

> **代理与限流**：生产经 Nginx 反向代理 `/api/` 时必须设置 `proxy_set_header X-Real-IP $remote_addr`（后端登录限流与审计日志据此取真实客户端 IP；直连 8080 时相关头可被伪造）。当前限流为**单实例内存实现**，多实例部署需改用 Redis 集中计数。

### 8.3 前端启动

```bash
cd klearvoy-web

# 1. 安装依赖
npm install

# 2. 配置环境变量
cp env .env.local
# 编辑 .env.local：NEXT_PUBLIC_API_URL=http://localhost:8080

# 3. 启动开发服务器
npm run dev
```

**访问地址**：

| 服务 | 地址 |
|------|------|
| 前端官网 | http://localhost:3000 |
| 后台管理 | http://localhost:3000/admin |
| 后端 API | http://localhost:8080 |

### 8.4 测试

**后端**：
```bash
mvn test                    # 运行全部
mvn test -Dtest=*ControllerTest
mvn test -Dtest=*ServiceTest
```
已有测试类：`FileControllerTest`、`InstallationMethodControllerTest`、`MaterialControllerTest`、`SeriesControllerTest`、`FileServiceTest`

**前端**：
```bash
npm run lint                # ESLint 检查
npm run build               # 构建 + 类型检查
```

---

## 9. 部署要点

### 9.1 Nginx 反向代理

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
    proxy_read_timeout 300s;
    client_max_body_size 500m;
}
```

### 9.2 生产安全清单

- JWT Secret：`openssl rand -hex 32` 生成强随机密钥
- Spring Profile：`--spring.profiles.active=prod`
- HTTPS：Nginx TLS 终止，后端内网 HTTP
- CORS：限制允许的 Origin（不要 `*`）
- MySQL：非 root 账号，只授必要权限
- OSS：RAM 子账号 AK，限定 Bucket 权限
- JVM：`-Xms512m -Xmx2g -XX:+UseG1GC -XX:+HeapDumpOnOutOfMemoryError`
- 进程守护：Systemd 或 PM2，`Restart=on-failure`

### 9.3 数据库初始化

- 建表：仅 Hibernate `ddl-auto: update`（依据 `@Entity` 建表/演进）；原 `schema.sql` 快照已删除，避免与 Hibernate 双轨分叉
- `data.sql`：可选字典/演示数据（不含账号）；MySQL 等非内嵌库默认**不自动执行**（`spring.sql.init.mode` 缺省 `embedded`），需要时手动导入或设为 `always`
- 默认管理员由 `AdminBootstrapInitializer` 依环境变量 `ADMIN_EMAIL` / `ADMIN_PASSWORD` 幂等创建（`role=ADMIN`）

---

## 附录：相关文档

- 项目总览：[README.md](./README.md)
- 后端详细文档：[klearvoy-backend/README.md](./klearvoy-backend/README.md)
- 前端详细文档：[klearvoy-web/README.md](./klearvoy-web/README.md)
- 设计规范：[klearvoy-web/DESIGN_SYSTEM.md](./klearvoy-web/DESIGN_SYSTEM.md)
- 中文深度文档：[工作目录/](./工作目录/)
  - 项目架构与启停手顺
  - 技术选型方案
  - 部署手顺
  - 上线发布手顺
