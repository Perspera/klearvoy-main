# Klearvoy 基于 PocketBase + Astro 的重构设计方案

> **适用目标**：在保持现网 **Vultr 法兰克福单实例（1 vCPU / 1 GB RAM / 25 GB SSD / Ubuntu 26.04 LTS）+ 阿里云 OSS** 硬件与存储不变的前提下，将系统从「Next.js 16 + Spring Boot 4 + MySQL 8」重构为「**PocketBase（Go 单二进制 + SQLite WAL）+ Astro 静态化前台**」，将业务代码量压减 **85%–90%**，同时做到**功能一个不少、10 语言真 SEO、内存占用降至 200 MB 以内**。

## 1. 重构目标与新旧架构对照

### 1.1 系统拓扑

```mermaid
flowchart TD
    U["全球 10 语言访客"] --> CF["Cloudflare (免费 CDN / HTTPS / WAF)"]
    CF --> NG["Nginx (~15 MB) — Vultr 1 vCPU / 1 GB RAM"]
    NG -->|"/en/, /zh/, /ar/... 静态页"| ASTRO["Astro 静态 HTML 目录 (零常驻 Node)"]
    NG -->|"/api/* 与 /_/* 管理台"| PB["klearvoy-server (PocketBase Go 单二进制, ~40 MB)"]
    PB --> DB["SQLite WAL (/opt/klearvoy/pb_data/data.db)"]
    PB --> OSS["阿里云 OSS (沿用现网 Bucket 存媒体与定时备份)"]
```

### 1.2 核心指标对比

| 维度 | 现网架构（Next.js + Spring Boot + MySQL 8） | 重构架构（PocketBase + Astro） |
|---|---|---|
| 常驻核心进程 | Nginx + PM2/Node + JVM + MySQL 8（4 个） | Nginx + `klearvoy-server`（2 个） |
| 常规内存占用（含系统） | 450–650 MB（需 2 GB Swap + PM2 200M 安全阀） | 180–220 MB（空余内存 > 750 MB） |
| 数据库与表数量 | MySQL 8.4 / 29 张业务表（含 9 张译文表） | SQLite WAL / 11 个 Collections |
| 手写业务代码量 | 52,353 行（另有 1.34 万行契约胶水） | 约 6,000–8,000 行（Go 约 3,000 + Astro 约 4,000） |
| 10 语言 SEO 能力 | Cookie 切语言，仅英文可被搜索引擎收录 | 10 语言独立 URL（`/[lang]/...`）+ `hreflang` 全收录 |
| 后台管理界面 | 手写 14 个 Admin 页面 | PocketBase 内置 Admin UI + 1 个轻量翻译/发布扩展页 |
| 发布与回滚耗时 | 本地编 jar + 本地 `next build`，停服重启 10–30s | Go 二进制重启 < 100ms + 静态目录软链秒切（0 停服） |

### 1.3 功能 100% 覆盖核对表

| 业务域 | 现网核心功能 | 新架构承接方式 |
|---|---|---|
| 产品中心 | 系列/类目/风格/材质/表面处理/安装方式多维筛选、关键词搜索、产品详情画廊、多规格变体 | 公开聚合 API + Astro 静态详情页 + Preact 筛选 Island |
| 产品后台 | CRUD、复制产品、批量删除、软删除/恢复/物理清理、编码查重、CSV 导出 | PocketBase Admin UI + 少量自定义 Go 端点（复制/导出/清理） |
| 5 套字典与系列 | 类目/风格/表面处理/材质/安装方式（原仅人工翻译）、系列（支持 slug 与机翻） | 合并为 `dictionaries` + `series`，全部支持人工与 AI 机翻 |
| 案例与新闻 | 分类/行业筛选、精选新闻、软删除/恢复、10 语言展示 | `cases` / `news` Collection + Astro 静态化 |
| 10 语言翻译系统 | 10 语种白名单、两态审核（`DRAFT`/`REVIEWED`）、OpenAI 兼容机翻、SSRF 校验、5xx 重试、不覆盖已审核 | 统一 `i18n` JSON 字段 + Go `internal/translate` 模块 + 轻量校对工作台 |
| 采购商与权限 | 注册审核开关、待审计数、状态/角色/改密、最后可用管理员防误删、HttpOnly Cookie、登出全端失效 | PocketBase `users` Auth + `_superusers` + Hook 守护 |
| 联系询盘 | 公开提交、状态筛选、管理员回复、并发防覆盖、CSV 导出 | `contacts` Collection + `updated` 并发校验 + 导出端点 |
| 资料下载与 OSS | 阿里云 OSS 中转上传、魔数校验、500 MB 大文件、预签名下载、孤儿清理 | PocketBase 原生 S3 兼容存储 + Go 上传 Hook（魔数 + WebP 缩略图）+ Cron 清理 |
| 审核邮件与设置 | `email_outbox` 异步队列、幂等去重、SMTP 热配置、系统设置 KV | `email_outbox` + `system_settings` + PocketBase 原生 `NewMailClient()` |
| 审计与仪表盘 | 操作日志自动记录、定期归档、后台汇总指标、健康与就绪探针 | 全局写操作 Hook + 月度 OSS 归档 Cron + SQLite 聚合 SQL |

---

## 2. 推荐仓库结构

采用单仓（Monorepo）组织，前后端与运维配置清晰分层：

```text
klearvoy-v2/
├── server/                        # Go 嵌入 PocketBase 后端（编译为单个二进制）
│   ├── go.mod
│   ├── main.go                    # 入口：注册 migrations / hooks / routes / cron
│   ├── migrations/                # PocketBase Go 迁移脚本（版本化管理 11 个 Collection）
│   ├── internal/
│   │   ├── i18n/                  # 10 语言白名单、REVIEWED 裁剪与回退逻辑
│   │   ├── publicapi/             # 公开读聚合端点（产品/筛选/系列/案例/新闻/健康检查）
│   │   ├── adminapi/              # 后台增强端点（复制产品/CSV 导出/仪表盘聚合/发布触发）
│   │   ├── auth/                  # HttpOnly Cookie 包装、登出刷新 tokenKey、最后管理员保护
│   │   ├── translate/             # OpenAI 兼容机翻、SSRF 防护、重试策略、配置热更新
│   │   ├── workflow/              # 注册审核 Hook、email_outbox 队列消费 Cron
│   │   ├── media/                 # 文件头魔数校验、WebP 预处理、OSS 孤儿清理 Cron
│   │   └── audit/                 # 全局 CRUD 审计 Hook、旧日志归档至 OSS
│   └── pb_public/                 # 嵌入二进制的轻量管理扩展页（10 语言翻译工作台 + 一键发布）
├── web/                           # Astro 静态前台（10 语言 SSG + 轻量 Preact Islands）
│   ├── astro.config.mjs
│   ├── src/
│   │   ├── i18n/                  # 10 语言 UI 静态词典（复用现网 klearvoy-web/i18n/locales）
│   │   ├── lib/                   # PocketBase 客户端、构建期取数、RTL/SEO 工具
│   │   ├── layouts/               # BaseLayout（动态 dir="rtl"/hreflang/JSON-LD）
│   │   ├── pages/[lang]/          # 10 语言静态路由（首页/产品/系列/案例/新闻/关于/联系/下载/登录/注册/隐私）
│   │   └── components/            # 静态 Astro 组件 + 交互 Islands（产品筛选/询盘/下载/登录）
│   └── package.json
├── migration-tool/                # 一次性迁移程序：现网 MySQL 8 → PocketBase SQLite
│   └── main.go
├── ops/                           # 部署与运维模板（极简）
│   ├── nginx/klearvoy.conf
│   ├── systemd/klearvoy-server.service
│   └── deploy.sh
└── .github/workflows/
    ├── ci.yml                     # Go test + Astro build + 核心不变量测试
    └── publish-web.yml            # 后台触发：拉取 PocketBase 数据构建静态页并同步 VPS
```

---

## 3. 数据模型设计（29 表 → 11 Collections）

### 3.1 统一多语言 `i18n` JSON 规范

现网的 10 个 2 字母语言代码保持完全一致，顺序与前端 Tab 一致：

```text
ORDERED_LANGS = ["en", "zh", "ru", "es", "pt", "ar", "he", "pl", "sr", "uk"]
RTL_LANGS     = ["ar", "he"]
DEFAULT_LANG  = "en"
```

所有带多语言内容的 Collection 统一包含一个 `i18n` JSON 字段，**不再建独立译文表**。写入时由 Hook 强校验：只允许上述 10 个键，`review_status` 只能是 `"DRAFT"` 或 `"REVIEWED"`。

```json
{
  "en": {
    "name": "Soft-Close Wardrobe Pull-Out Basket",
    "description": "Heavy-duty aluminum frame with concealed slides.",
    "review_status": "REVIEWED"
  },
  "zh": {
    "name": "阻尼缓冲衣柜拉篮",
    "description": "高承重铝合金框架搭配隐藏式静音滑轨。",
    "review_status": "REVIEWED"
  },
  "ar": {
    "name": "سلة سحب لخزانة الملابس بإغلاق ناعم",
    "description": "...",
    "review_status": "DRAFT"
  }
}
```

> **公开读裁剪不变量**：`internal/i18n.ResolvePublic(rawI18n, lang)` 仅在 `i18n[lang].review_status == "REVIEWED"` 时返回该语种；否则回退至 `en` 的 `REVIEWED`；若整条记录连 `en` 都未 `REVIEWED`，公开列表直接过滤不返回。

### 3.2 11 个 Collection 详细定义

#### 1. `dictionaries`（合并原 5 张字典表 + 5 张字典译文表）

| 字段 | PocketBase 类型 | 约束与说明 |
|---|---|---|
| `type` | Select（必填） | `category`, `style`, `finish`, `material`, `install_method` |
| `code` | Text（必填） | 唯一索引：`UNIQUE(type, code)` |
| `sort_order` | Number | 默认 `0` |
| `i18n` | JSON（必填） | 10 语言：`name`, `review_status`；`style` 类型额外含 `description`, `style_keywords`, `target_customers`, `price_positioning`, `design_features` |

#### 2. `series`（合并 `series` + `series_translations`）

| 字段 | PocketBase 类型 | 约束与说明 |
|---|---|---|
| `slug` | Text（必填） | 唯一索引：`UNIQUE(slug)`，用于 `/[lang]/series/[slug]` |
| `sort_order` | Number | 默认 `0` |
| `i18n` | JSON（必填） | 10 语言：`name`, `description`, `review_status` |

#### 3. `products`（合并 `products` + 译文 + 材质/表面关联表 + 图片表）

| 字段 | PocketBase 类型 | 约束与说明 |
|---|---|---|
| `company_code` | Text（必填） | 部分唯一索引：`UNIQUE(company_code) WHERE deleted_at = ''` |
| `sht_model` | Text | 工厂内部型号 |
| `series` | Relation → `series` | 单选 |
| `category` | Relation → `dictionaries` | 单选（Hook 校验 `type == "category"`） |
| `style` | Relation → `dictionaries` | 单选（Hook 校验 `type == "style"`） |
| `install_method` | Relation → `dictionaries` | 单选（Hook 校验 `type == "install_method"`） |
| `materials` | Relation → `dictionaries` | 多选（取代 `product_materials` 中间表） |
| `finishes` | Relation → `dictionaries` | 多选（取代 `product_finishes` 中间表） |
| `subtype` | Text | 二级细分类型 |
| `status` | Select（必填） | `ACTIVE`, `INACTIVE`, `DRAFT` |
| `needs_review` | Bool | 默认 `false` |
| `remark` | Text | 内部备注（**公开 API 禁止返回**） |
| `images` | File（多文件） | 存阿里云 OSS；单文件上限 20 MB，魔数白名单 |
| `legacy_images` | JSON | 迁移期兼容旧 OSS 绝对 URL 列表及 `alt / is_cover / variant_id / sort_order` 元数据 |
| `creator` | Relation → `users` | 创建人 |
| `deleted_at` | Date | 空字符串表示未删除，非空表示软删除时间 |
| `i18n` | JSON（必填） | 10 语言：`name`, `description`, `review_status` |

#### 4. `product_variants`（保留独立表，支撑多尺寸规格）

| 字段 | PocketBase 类型 | 约束与说明 |
|---|---|---|
| `product` | Relation → `products` | 必填，级联删除 |
| `variant_code` | Text | 规格编码 |
| `size_text` | Text | 展示尺寸文案（如 `564×475×150mm`） |
| `length_mm` / `width_mm` / `height_mm` / `thickness_mm` | Number | 物理尺寸数值 |
| `install_method_code` | Text | 规格级安装方式覆盖 |
| `is_default` | Bool | 默认规格标记 |
| `needs_review` | Bool | 默认 `false` |
| `sort_order` | Number | 默认 `0` |

#### 5. `cases`（合并 `case_projects` + `case_translations`）

| 字段 | PocketBase 类型 | 约束与说明 |
|---|---|---|
| `sector` | Text | 行业分类（如酒店、住宅、商业） |
| `image` | File / `legacy_image` (Text) | 封面图 |
| `status` | Select | `PUBLISHED`, `DRAFT` |
| `sort_order` | Number | 默认 `0` |
| `deleted_at` | Date | 软删除时间 |
| `i18n` | JSON（必填） | 10 语言：`title`, `description`, `review_status` |

#### 6. `news`（合并 `news_articles` + `news_translations`）

| 字段 | PocketBase 类型 | 约束与说明 |
|---|---|---|
| `category` | Text | 新闻分类 |
| `image` | File / `legacy_image` (Text) | 封面图 |
| `status` | Select | `PUBLISHED`, `DRAFT` |
| `featured` | Bool | 首页推荐标记 |
| `sort_order` | Number | 默认 `0` |
| `published_at` | Date | 发布时间 |
| `deleted_at` | Date | 软删除时间 |
| `i18n` | JSON（必填） | 10 语言：`title`, `summary`, `content`, `review_status` |

#### 7. `contacts`（询盘线索）

| 字段 | PocketBase 类型 | 约束与说明 |
|---|---|---|
| `name` / `email` / `phone` / `company` / `subject` / `message` | Text / Email | `name`, `email`, `message` 必填 |
| `status` | Select | `NEW`, `PROCESSING`, `REPLIED`, `CLOSED` |
| `admin_reply` | Text | 管理员回复内容 |
| `replied_by` | Text | 回复人标识 |
| `replied_at` | Date | 回复时间 |

> 并发控制：管理员更新询盘时前端传 `expected_updated`，Hook 比对记录当前 `updated` 时间戳，不一致直接返回 `409 Conflict`（等价于原 `V25` 乐观锁 `version`）。

#### 8. `users`（PocketBase 内置 Auth Collection 扩展）

| 字段 | PocketBase 类型 | 约束与说明 |
|---|---|---|
| `email` / `password` / `tokenKey` / `verified` | 内置字段 | 邮箱唯一，密码走 bcrypt；登出刷新 `tokenKey` 立即作废所有旧 Token |
| `name` / `phone` / `company` / `country` / `position` / `source_channel` | Text | 采购商资料 |
| `role` | Select | `USER`, `ADMIN`（默认 `USER`） |
| `enabled` | Bool | 是否允许登录（受 `registration_approval` 开关控制） |

#### 9. `media_files`（资料下载中心与大文件管理）

| 字段 | PocketBase 类型 | 约束与说明 |
|---|---|---|
| `original_name` / `file_type` / `suffix` / `file_size` | Text / Number | 文件元信息 |
| `file` | File（单文件） | 上限 500 MB，直传 OSS；保留 `legacy_url` / `legacy_path` 兼容旧数据 |
| `business_type` / `business_id` | Text | 关联业务（如 `CATALOG`, `MANUAL`） |
| `sensitive` | Bool | 敏感文件仅登录用户或管理员可获取预签名下载链接 |
| `uploader_id` / `uploader_name` | Text | 上传者 |

#### 10. `system_settings`（运行时配置）

| 字段 | PocketBase 类型 | 约束与说明 |
|---|---|---|
| `key` | Text（唯一） | 如 `registration_approval`, `contact_email`, `contact_phone`, `TRANSLATION_ENABLED`, `TRANSLATION_BASE_URL`, `TRANSLATION_MODEL`, `TRANSLATION_API_KEY`, `MAIL_ENABLED`, `MAIL_ADMIN_RECIPIENTS` 等 |
| `value` | Text | 配置值（敏感键如 API Key 仅后端读取，前端脱敏返回 `***`） |
| `group` | Select | `SITE`, `SECURITY`, `TRANSLATION`, `MAIL` |
| `label` / `description` | Text | 后台展示说明 |

> 说明：SMTP 主机/端口/账号/密码直接复用 PocketBase 内置 `settings.smtp`（原生支持后台热更与发送测试邮件），`system_settings` 只需额外存 `MAIL_ENABLED` 开关和 `MAIL_ADMIN_RECIPIENTS`。

#### 11. `operation_logs` 与 `email_outbox`

- **`operation_logs`**：`operator_id`, `operator_name`, `action` (`CREATE \| UPDATE \| DELETE \| RESTORE \| PURGE \| LOGIN \| TRANSLATE \| EXPORT`), `target_type`, `target_id`, `target_name`, `detail`, `ip`。
- **`email_outbox`**：`dedupe_key` (唯一索引), `kind` (`ADMIN_NEW_USER \| USER_APPROVED \| USER_DISABLED`), `recipient`, `subject`, `body`, `status` (`PENDING \| SENT \| FAILED`), `attempts`, `last_error`, `next_attempt_at`, `sent_at`。

---

## 4. 核心不变量与安全红线（编码时必须守住）

在把代码砍掉 90% 的同时，以下 8 条现网已经验证过的安全与业务不变量**一条都不能丢**：

1. **公开接口严禁泄露 `DRAFT` 译文与软删除记录**：所有 `/api/klearvoy/public/*` 强制过滤 `deleted_at = ''` 且只返回 `REVIEWED` 译文；`products` 的 `remark`、`creator` 等内部字段绝不下发。
2. **所有原生 Collection API 默认锁死**：在 PocketBase Collection API Rules 中，11 张表的 List/View/Create/Update/Delete 规则默认设为仅允许 `_superusers`（或仅开放必要读权限），前台访客统一走我们受控的 `/api/klearvoy/public/*` 自定义路由，防止绕过脱敏逻辑直接查库。
3. **认证与 Cookie 安全**：
   - 生产环境登录成功只写 `HttpOnly; Secure; SameSite=Lax; Path=/` Cookie，响应体**不回传 `accessToken`**。
   - `POST /api/klearvoy/auth/logout` 保持幂等（无 Cookie 或过期也返回 200 并清 Cookie）；若携带有效用户，刷新其 `tokenKey` 使全部设备旧 Token 立即失效。
4. **最后可用管理员保护**：修改用户 `role` 或 `enabled=false` 时，必须在 SQLite 写事务内查询剩余 `role='ADMIN' AND enabled=true` 数量，若 `<= 1` 直接拒绝返回 `400`。
5. **审核通知与审计幂等**：更新用户 `enabled` 前比对旧值与目标值，相同则直接返回，不重复写审计日志、不重复入队 `email_outbox`；邮件入队在业务提交后执行，失败只记日志不回滚主业务。
6. **AI 机翻 SSRF 防护与重试策略**：
   - `TRANSLATION_BASE_URL` 强制 `https://`、DNS 全量解析拒绝私网/回环/链路本地网段（`10.0.0.0/8`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`, `::1`, `fc00::/7`）、HTTP Client 禁止跟随重定向（`CheckRedirect` 报错）。
   - 仅对 `5xx` 与网络超时重试（最多 2 次指数退避）；`401` / `403` / `429` 立即失败不重试。
   - 落库前强校验目标语言非 `REVIEWED`，绝不覆盖人工已审核译文。
7. **文件上传魔数校验**：上传 Hook 读取文件前 512 字节用 `http.DetectContentType` + 自定义魔数表校验（图片仅允许 JPEG/PNG/WebP；文档仅允许 PDF/ZIP/Office），拒绝伪造后缀上传；上传图片同时生成 ≤1600px 主图和 600px 缩略图 WebP。
8. **CSV 导出防公式注入**：导出的产品与询盘 CSV，凡以 `=`, `+`, `-`, `@`, `\t`, `\r` 开头的单元格统一前置单引号 `'` 转义。

---

## 5. 后端 API 路由与 Go 模块实现规范

### 5.1 统一响应信封

保留简洁统一的 JSON 结构（兼容前端习惯）：

```json
{
  "success": true,
  "data": {},
  "error": null
}
```

失败时返回对应 HTTP 状态码（`400 / 401 / 403 / 404 / 409 / 429 / 500`）与机器可读 `code`（如 `UNAUTHORIZED`, `VALIDATION_ERROR`, `CONFLICT`, `LAST_ADMIN_PROTECTED`）。

### 5.2 路由映射清单

| 分类 | 端点 | 说明 |
|---|---|---|
| **公开读** | `GET /api/klearvoy/public/products` | 分页 + 多维筛选（`series`, `category`, `style`, `material`, `finish`, `install_method`, `q`, `lang`） |
| | `GET /api/klearvoy/public/products/{id}` | 产品详情 + 变体列表 + 关联字典（按 `lang` 裁剪 `REVIEWED`） |
| | `GET /api/klearvoy/public/dictionaries` | 一次性返回全部 5 套字典 + `series`（带内存 TTL 缓存，写时自动失效） |
| | `GET /api/klearvoy/public/cases` / `/{id}` | 案例列表（支持 `sector`）与详情 |
| | `GET /api/klearvoy/public/news` / `/{id}` | 新闻列表（支持 `category`, `featured`）与详情 |
| | `GET /api/klearvoy/public/settings` | 公开站点配置（`contact_email`, `contact_phone`） |
| | `POST /api/klearvoy/public/contacts` | 提交联系询盘（Nginx 限流保护） |
| | `GET /api/klearvoy/public/health` & `/readiness` | 存活与聚合就绪状态（不暴露内部明细） |
| **认证** | `POST /api/klearvoy/auth/register` | 采购商注册（读 `registration_approval` 开关 + 入队邮件） |
| | `POST /api/klearvoy/auth/login` | 登录签发 HttpOnly Cookie |
| | `POST /api/klearvoy/auth/logout` | 幂等登出 + 刷新 `tokenKey` |
| | `GET /api/klearvoy/auth/me` | 当前登录用户信息 |
| | `GET /api/klearvoy/files/{id}/download-url` | 资料下载预签名 URL（`sensitive=true` 校验登录态） |
| **后台增强** | `GET /api/klearvoy/admin/dashboard/summary` | SQLite 聚合统计（产品/待审用户/未处理询盘/各语种审核进度） |
| | `POST /api/klearvoy/admin/products/{id}/copy` | 深拷贝产品及所有 `product_variants` |
| | `POST /api/klearvoy/admin/products/batch-delete` | 批量软删除 |
| | `POST /api/klearvoy/admin/{type}/{id}/restore` | 恢复软删除（`products / cases / news`） |
| | `DELETE /api/klearvoy/admin/products/{id}/purge` | 物理清理产品及关联 OSS 图片 |
| | `GET /api/klearvoy/admin/export/{products\|contacts}` | 流式导出 CSV（防公式注入） |
| | `POST /api/klearvoy/admin/translations/{type}/{id}/generate` | 触发 AI 机翻（支持 `products / series / cases / news / dictionaries`） |
| | `POST /api/klearvoy/admin/translations/{type}/{id}/{lang}/review` | 标记单个语种为 `REVIEWED` 或退回 `DRAFT` |
| | `POST /api/klearvoy/admin/translations/test` | 测试机翻连通性 |
| | `POST /api/klearvoy/admin/publish` | 触发 GitHub Actions 重建 Astro 静态站 |
| | `GET /api/klearvoy/admin/health/readiness` | 详细健康状态（SQLite WAL 大小、OSS 配置、待发邮件数） |

> 其余所有常规单表增删改查（产品/变体/字典/系列/案例/新闻/询盘/用户/文件/系统设置/日志/邮件队列）直接通过 PocketBase 内置 Admin UI（`/_/`）操作，零手写 CRUD 接口与前端页面。

### 5.3 Go 入口与核心 Hook 骨架

```go
// server/main.go 最小骨架示意
package main

import (
    "log"
    "github.com/pocketbase/pocketbase"
    "github.com/pocketbase/pocketbase/core"
    "klearvoy-server/internal/adminapi"
    "klearvoy-server/internal/audit"
    "klearvoy-server/internal/auth"
    "klearvoy-server/internal/media"
    "klearvoy-server/internal/publicapi"
    "klearvoy-server/internal/workflow"
    _ "klearvoy-server/migrations"
)

func main() {
    app := pocketbase.New()

    // 1. 注册全局 Hook（魔数校验 / 审计日志 / 注册审核 / 字典缓存失效 / 最后管理员保护）
    media.RegisterHooks(app)
    audit.RegisterHooks(app)
    workflow.RegisterHooks(app)
    auth.RegisterHooks(app)

    // 2. 注册定时任务（SQLite WAL 单进程天然无多实例抢锁问题）
    app.Cron().MustAdd("email_outbox_dispatch", "*/1 * * * *", func() {
        workflow.DispatchPendingEmails(app)
    })
    app.Cron().MustAdd("oss_orphan_cleanup", "0 3 * * 0", func() {
        media.CleanupOrphanFiles(app)
    })
    app.Cron().MustAdd("audit_log_archive", "0 4 1 * *", func() {
        audit.ArchiveOldLogsToOSS(app)
    })

    // 3. 注册自定义路由（公开读 + 认证 + 后台增强）
    app.OnServe().BindFunc(func(se *core.ServeEvent) error {
        publicapi.RegisterRoutes(app, se)
        auth.RegisterRoutes(app, se)
        adminapi.RegisterRoutes(app, se)
        return se.Next()
    })

    if err := app.Start(); err != nil {
        log.Fatal(err)
    }
}
```

---

## 6. 前台 Astro 静态化与 10 语言 SEO 方案

### 6.1 路由与 SEO 结构

将现有 `klearvoy-web/i18n/locales/*.ts`（10 语言 UI 词典）和青瓷/青砚设计变量（`DESIGN_SYSTEM.md`）直接迁入 Astro 项目：

| 页面 | 新 URL 路由 | 渲染方式 | 说明 |
|---|---|---|---|
| 根路径重定向 | `/` | Nginx 302/301 | 按 `Accept-Language` 或默认跳 `/en/`（爬虫不带 Cookie 固定落 `/en/`） |
| 首页 / 关于 / 隐私 | `/[lang]/`, `/[lang]/about`, `/[lang]/privacy` | 纯静态 HTML | 0 KB JS，全量 `hreflang` + Organization JSON-LD |
| 系列页 | `/[lang]/series/[slug]` | 纯静态 HTML | 构建期按 `series × 10 lang` 生成 |
| 产品详情 | `/[lang]/products/[id]` | 纯静态 HTML + 轻量画廊 Island | 含 Product JSON-LD、多规格表、一键带参跳询盘 |
| 产品中心 | `/[lang]/products` | 静态外壳 + Preact 筛选 Island | 首屏 SSR/静态 HTML 渲染第一页产品，多维筛选与搜索直连 PocketBase 公开 API |
| 案例 / 新闻列表与详情 | `/[lang]/cases`, `/[lang]/news` 及 `[id]` | 纯静态 HTML | 支持静态分类页或前端轻量过滤 |
| 联系询盘 / 资料下载 / 认证 | `/[lang]/contact`, `/[lang]/download`, `/[lang]/login`, `/[lang]/register` | 静态外壳 + 表单 Island | 表单提交与下载鉴权直连 PocketBase API |

### 6.2 远程构建与零停服发布流（不占用 1 GB VPS 内存）

1. 管理员在后台完成产品编辑与译文审核后，点击扩展页的「发布前台」。
2. `klearvoy-server` 调用 GitHub API 触发 `.github/workflows/publish-web.yml`（携带防抖锁，1 分钟内重复点击合并）。
3. GitHub Actions Runner（免费 7 GB RAM）执行 `astro build`：向 `https://www.klearvoy.com/api/klearvoy/public/*` 拉取最新 `REVIEWED` 数据，约 30–60 秒生成完整 10 语言静态目录 `dist/`。
4. Actions 通过 SSH/rsync 将 `dist/` 传到 VPS `/var/www/klearvoy/releases/<timestamp>`，原子切换软链 `ln -sfn /var/www/klearvoy/releases/<timestamp> /var/www/klearvoy/current`，保留最近 3 份历史目录用于秒级回滚。
5. 调用 Cloudflare API（或按 tag/URL）清理边缘缓存。

---

## 7. 1 GB VPS 部署与运维配置

### 7.1 `systemd` 服务单元（`/etc/systemd/system/klearvoy-server.service`）

```ini
[Unit]
Description=Klearvoy PocketBase Server
After=network.target

[Service]
Type=simple
User=klearvoy
Group=klearvoy
WorkingDirectory=/opt/klearvoy
EnvironmentFile=/etc/klearvoy/env
ExecStart=/opt/klearvoy/klearvoy-server serve --http=127.0.0.1:8090 --dir=/opt/klearvoy/pb_data
Restart=always
RestartSec=2
LimitNOFILE=65535
MemoryMax=256M

[Install]
WantedBy=multi-user.target
```

### 7.2 Nginx 核心配置（`/etc/nginx/sites-available/klearvoy.conf`）

```nginx
limit_req_zone $binary_remote_addr zone=auth_limit:10m rate=10r/m;
limit_req_zone $binary_remote_addr zone=contact_limit:10m rate=5r/m;
limit_req_zone $binary_remote_addr zone=api_limit:10m rate=60r/m;

server {
    listen 443 ssl http2;
    server_name www.klearvoy.com klearvoy.com;
    root /var/www/klearvoy/current;

    # 静态资源长缓存
    location /_astro/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # 10 语言静态页（命中静态 HTML，零后端消耗）
    location ~ ^/(en|zh|ru|es|pt|ar|he|pl|sr|uk)(/|$) {
        try_files $uri $uri/index.html =404;
        add_header Cache-Control "public, max-age=300, stale-while-revalidate=3600";
    }

    # 公开与认证 API（按接口分级限流）
    location = /api/klearvoy/auth/login {
        limit_req zone=auth_limit burst=5 nodelay;
        proxy_pass http://127.0.0.1:8090;
        include proxy_params;
    }
    location = /api/klearvoy/public/contacts {
        limit_req zone=contact_limit burst=3 nodelay;
        proxy_pass http://127.0.0.1:8090;
        include proxy_params;
    }
    location /api/ {
        limit_req zone=api_limit burst=30 nodelay;
        client_max_body_size 512M;
        proxy_pass http://127.0.0.1:8090;
        include proxy_params;
    }

    # PocketBase 管理台（建议叠加 Cloudflare Access 或 Basic Auth）
    location /_/ {
        proxy_pass http://127.0.0.1:8090;
        include proxy_params;
    }
}
```

### 7.3 备份与磁盘预算（25 GB SSD）

- **自动备份**：在 PocketBase 管理台启用每日凌晨 02:00 自动备份，开启 S3 备份目标直传阿里云 OSS 私有前缀 `backups/pb/`，本地保留 3 份、OSS 保留 30 份。
- **SQLite 调优**：PocketBase 默认已开启 `WAL` 模式、`busy_timeout` 与合理的同步策略，单机读写无需额外调参。

---

## 8. 现网 MySQL 8 → PocketBase 平滑迁移步骤

1. **只读导出与脚本转换（`migration-tool/`）**
   - 通过 SSH 隧道连接现网 MySQL 8（只读账号），按以下顺序写入本地 PocketBase SQLite：
     `system_settings` → `dictionaries`（5 类合并）→ `series` → `users` → `products`（合并 10 语译文、材质/表面 ID 数组、旧图 URL 元数据）→ `product_variants` → `cases` → `news` → `contacts` → `media_files` → `email_outbox`。
   - **密码无缝迁移**：将 MySQL `users.password`（Spring Security `bcrypt` `$2a$` 哈希）直接写入 PocketBase `users.password` 字段（PocketBase Go 层支持直接写已哈希密码），并抽取 1 个测试账号本地实测登录通过。
   - **OSS 图片零搬迁**：旧图片保留原绝对 URL 写入 `legacy_images`，新上传图片走 PocketBase 原生 OSS 字段；前端统一通过 `resolveImageUrl(item)` 兼容两类地址。
2. **数据一致性自动核对**
   - 编写校验脚本逐项比对：有效产品数、变体数、各语种 `REVIEWED` 译文条数、待审核用户数、询盘数、案例/新闻条数，误差必须为 `0`。
3. **同机灰度双跑**
   - 将编译好的 `klearvoy-server`（约 20 MB）和迁移后的 `pb_data` 传到现网 VPS，监听 `127.0.0.1:8090`，绑定测试域名 `v2.klearvoy.com`（仅额外占用 ~40 MB 内存，不影响现网）。
   - 完整验收：10 语言页面渲染与 RTL 排版、多维产品筛选、询盘提交、注册审核与邮件入队、AI 机翻、OSS 上传与魔数拦截、CSV 导出。
4. **切流与旧服务下线**
   - 低峰期做一次增量数据同步（补齐灰度期间新增询盘/用户）→ 切换 Nginx 正式域名指向新静态目录与 `8090` → 观察 48 小时无报错后停掉 `klearvoy-backend`、PM2 与 `mysql`，冷备留存 7 天后清理磁盘。

---

## 9. 本地编码分阶段路线图

建议按以下 5 个里程碑推进，每个阶段都能独立运行并验证：

| 阶段 | 核心产出 | 验收标准 |
|---|---|---|
| **Phase 1：后端骨架与数据模型** | 初始化 `server/`，写完 `migrations/` 11 个 Collection、`internal/i18n` 与 `internal/publicapi` | 本地跑起 `./klearvoy-server serve`，能通过 `/_/` 管理全部数据，公开接口严格不泄露 `DRAFT` 与软删数据 |
| **Phase 2：迁移工具与真实数据验证** | 完成 `migration-tool/`，导入现网 MySQL 备份，补齐 `auth`、`workflow`（审核+邮件）、`audit`、`media` | 现网数据 100% 无损导入；旧账号密码直接可登录；注册/审核幂等入队 `email_outbox` |
| **Phase 3：机翻与后台增强** | 实现 `internal/translate`（含 SSRF 守卫与重试）、`adminapi`（复制/CSV 导出/仪表盘）及 `pb_public/` 轻量翻译校对页 | 机翻 5xx 重试、401/429 不重试、不覆盖 `REVIEWED` 单测全绿；CSV 导出无公式注入 |
| **Phase 4：Astro 10 语言静态前台** | 迁移设计系统、10 语言词典与 15 个前台页；完成产品筛选/询盘/下载/登录 Islands | 10 语言全部静态构建成功，RTL 页面排版正常，`hreflang` 与 `sitemap.xml` 校验通过 |
| **Phase 5：CI/CD 与同机灰度切换** | 配置 `publish-web.yml`、Nginx 限流、OSS 自动备份，在 VPS `v2.klearvoy.com` 灰度验证并切流 | 整机常驻内存 < 250 MB，全链路冒烟通过，旧服务安全下线 |
