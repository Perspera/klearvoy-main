# Klearvoy Web — Next.js 官网前端

<div align="center">

![Next.js](https://img.shields.io/badge/Next.js-16.2.4-000000?style=flat-square&logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React-19.2.4-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4.x-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)
![i18next](https://img.shields.io/badge/i18next-26.0.7-1999DB?style=flat-square&logo=i18next&logoColor=white)
![Framer Motion](https://img.shields.io/badge/Framer%20Motion-12.38-FF3CAC?style=flat-square)

</div>

> Klearvoy 官方网站前端 — 基于 Next.js 16 (Turbopack) + React 19 + TypeScript + Tailwind CSS 4 构建。包含前台展示 + 后台管理双主题，10 语言国际化，SSR / SSG 混合渲染，SEO 全优化。

---

## 📦 技术栈

| 技术 | 版本 | 用途 |
|------|------|------|
| **Next.js** | 16.2.4 | 前端框架 + Turbopack + App Router |
| **React** | 19.2.4 | UI 组件库 |
| **TypeScript** | 5.x | 类型安全 |
| **Tailwind CSS** | 4.x | CSS 框架（零配置 + @theme） |
| **@tailwindcss/postcss** | 4 | PostCSS 集成 |
| **Framer Motion** | 12.38 | 页面过渡动效、滚动动画 |
| **i18next** | 26.0.7 | 国际化核心 |
| **react-i18next** | 17.0.4 | React 国际化 Hook |
| **React Hook Form** | 7.73.1 | 表单提交与校验（登录/注册/联系） |
| **@phosphor-icons/react** | 2.1.10 | 轻量矢量图标库 |
| **Critters** | 0.0.23 | 关键 CSS 内联优化（Next experimental.optimizeCss） |
| **ESLint** | 9.x | 代码规范检查（eslint-config-next） |

---

## 🧩 环境要求

| 工具 | 最低版本 | 推荐 |
|------|---------|------|
| **Node.js** | 20.x (LTS) | 22.x LTS |
| **npm** | 9.x | 最新 LTS |
| **内存** | 4GB | 8GB+（Turbopack 更快） |

> 项目使用 Next.js 16，建议使用对应的 Node.js LTS 版本。

---

## ⚙️ 环境变量配置

### .env.local 示例

在项目根目录创建 `.env.local`（已加入 `.gitignore`，不会提交）：

```env
# ============================================
# 后端 API 地址
# ============================================
# 开发环境默认 http://localhost:8080
# 生产环境填写实际域名，如 https://api.klearvoy.com
NEXT_PUBLIC_API_URL=http://localhost:8080

# ============================================
# 其他可选变量（根据需要添加）
# ============================================
# 站点公开 URL（用于 sitemap / metadata canonical）
NEXT_PUBLIC_SITE_URL=https://www.klearvoy.com

# Google Analytics 4 测量 ID（留空则不启用）
NEXT_PUBLIC_GA_ID=G-XXXXXXXXXX

# 邮件服务（联系表单提交后自动发信）
# EMAIL_HOST=smtp.qq.com
# EMAIL_PORT=587
# EMAIL_USER=your-email@qq.com
# EMAIL_PASS=your-app-password
```

**关键说明：**
- `NEXT_PUBLIC_` 前缀变量会被内联到浏览器端 bundle，**不要放密钥**
- 不带前缀的变量仅服务端 Node.js 环境可访问
- 默认值：`NEXT_PUBLIC_API_URL` 未设置时回落到 `http://localhost:8080`（见 `lib/api.ts`）

---

## 🚀 启动方式

### 1. 安装依赖

```bash
cd klearvoy-web

# 使用 npm（项目已包含 package-lock.json）
npm install

# 或使用 pnpm（更快）
# pnpm install
```

### 2. 启动开发服务器（Turbopack）

```bash
npm run dev
```

启动成功：

```
  ▲ Next.js 16.2.4 (Turbopack)
  - Local:        http://localhost:3000
```

访问：<http://localhost:3000>

### 3. 生产构建 + 运行

```bash
# 构建（输出 .next/ 产物）
npm run build

# 启动生产服务器（端口 3000）
npm start
```

### 4. 代码质量检查

```bash
# ESLint 检查
npm run lint

# 带自动修复
npm run lint -- --fix
```

---

## 🗺️ 页面路由表

### 前台页面（公开，浅色主题）

| 路径 | 页面 | 说明 |
|------|------|------|
| `/` | 首页 | Hero Banner + 产品精选 + 公司介绍 + 案例预览 |
| `/products` | 产品中心 | 系列 / 材质筛选（客户端，状态同步到地址栏 `?series=` / `?category=`，可分享可后退）；无搜索、无排序 |
| `/products/[id]` | 产品详情 | 多图画廊（含缩放）、参数表、系列/材质/安装方式、同系列相关推荐 |
| `/cases` | 案例展示 | 服务端取数；按行业 sector 筛选（客户端）、弹窗看详情 |
| `/news` | 新闻动态 | 服务端取数；按分类筛选（客户端）、弹窗读全文（日期按当前语言本地化） |
| `/about` | 关于我们 | 公司介绍、团队、设备、视频 |
| `/contact` | 联系我们 | 公司地图、电话、邮箱、在线留言表单 |
| `/download` | 资料下载 | PDF 产品目录等文件下载 |
| `/login` | 登录 | 邮箱 + 密码 |
| `/register` | 注册 | 采购商注册（姓名/公司/邮箱/密码） |

### 后台管理（需 ADMIN 登录）

> 所有 `/admin/*` 页面均由 `AdminRoute.tsx` 守卫，未登录自动跳转 `/login`，非 ADMIN 显示 403。

| 路径 | 页面 | 功能 |
|------|------|------|
| `/admin` | 仪表盘 | 统计卡片 + 柱状图 + 最近活动列表 |
| `/admin/products` | 产品管理 | 桌面分页表格，窄屏卡片列表 + 搜索/筛选 + 批量删除 + CSV 导出 |
| `/admin/products/new` | 新建产品 | 完整表单（公司编码/中英文名/系列/材质/安装方式/多图上传） |
| `/admin/products/[id]/edit` | 编辑产品 | 同新建表单，预回填数据 |
| `/admin/cases` | 案例管理 | 发布状态切换 + CRUD；窄屏卡片列表 |
| `/admin/news` | 新闻管理 | 发布状态切换 + CRUD；窄屏卡片列表 |
| `/admin/contacts` | 联系表单 | 查看留言 + 回复 + 状态管理 + CSV 导出；窄屏卡片列表 |
| `/admin/dict` | 字典管理 | 系列 / 材质 / 安装方式三合一管理页；窄屏卡片列表 |
| `/admin/files` | 文件管理 | 上传文件网格 / 列表；窄屏下列表改为卡片，网格操作不靠悬停 |
| `/admin/users` | 用户管理 | 启用/禁用账号、切换 USER/ADMIN 角色；窄屏卡片列表 |
| `/admin/settings` | 系统设置 | 网站信息分组配置（key-value） |

---

## 🌍 国际化 (i18n)

### 支持的 10 种语言

| 语言 | 代码 | 文件 |
|------|------|------|
| 简体中文 | `zh` | `i18n/locales/zh.ts` |
| English | `en` | `i18n/locales/en.ts` |
| Русский | `ru` | `i18n/locales/ru.ts` |
| Español | `es` | `i18n/locales/es.ts` |
| Português | `pt` | `i18n/locales/pt.ts` |
| العربية | `ar` | `i18n/locales/ar.ts` |
| Polski | `pl` | `i18n/locales/pl.ts` |
| Українська | `uk` | `i18n/locales/uk.ts` |
| Српски | `sr` | `i18n/locales/sr.ts` |
| עברית | `he` | `i18n/locales/he.ts` |

### 架构流程

```
用户访问
  │
  ▼
Providers.tsx (根布局挂载)
  ├── i18n/index.ts 初始化 i18next
  │     ├── 读取 Cookie: i18next
  │     ├── 或读取 localStorage: lang
  │     ├── 或浏览器 Accept-Language 检测
  │     └── 回落到 zh (中文)
  │
  └── <LanguageSwitcher /> 组件（Navbar 中）
           └── 切换 → 写 Cookie + localStorage + i18next.changeLanguage()
                  → 整站立即重渲染
```

### 添加新语言

1. 复制 `i18n/locales/en.ts` → `i18n/locales/xx.ts`
2. 翻译所有 key 的值
3. 在 `i18n/index.ts` 的 `resources` 中注册新语言
4. 在 `LanguageSwitcher.tsx` 的下拉选项中加入新语言条目

### 开发使用

```tsx
import { useTranslation } from 'react-i18next';

export default function Example() {
  const { t } = useTranslation();
  return <h1>{t('nav.products')}</h1>;  // 中文 → "产品中心" / English → "Products"
}
```

---

## 🎨 UI / 设计系统

### Tailwind CSS 4（零 JS 配置）

项目使用 Tailwind 4 新特性：
- **无需 `tailwind.config.js`**：所有 Token 通过 CSS `@theme` 定义
- **前台与后台统一为浅色 Bento 2.0 调色板**：后台容器类名 `.admin-dark` / `.admin-glow-cyan` **沿用旧的暗色语义**，但 CSS 变量早已是浅色（改名代价大于收益，**有意保留**——见 `CODE_WIKI.md` §10.1）
- 前台：`globals.css` 中 `:root` 定义中性色 + 品牌青紫渐变
- 后台：`.admin-dark` 作用域令牌 + 卡片栅格布局

### 动效与图标

| 技术 | 用途 |
|------|------|
| **Framer Motion** | 页面挂载过渡、列表 stagger、滚动 reveal、Hover / Focus 微交互 |
| **Phosphor Icons** | 所有 UI 图标（统一粗细 Regular 24px） |

### 性能优化（next.config.ts）

```ts
// 图片
images: {
  formats: ['image/avif', 'image/webp'],    // 浏览器支持时自动转 AVIF/WebP
  remotePatterns: [{ protocol: 'https', hostname: '**' }],  // 允许 OSS 任意远程域名
}

// 生产环境删 console.log
compiler: { removeConsole: process.env.NODE_ENV === 'production' }
```

> ⚠️ `experimental.optimizeCss`（Critters 内联关键 CSS）**已于 OP-42 移除**（连同 `critters` 依赖）。
> 旧稿仍写着它——照抄会扑空。

---

## 🏗️ 项目结构

```
klearvoy-web/
├── app/                                       # Next.js App Router（约定式路由）
│   ├── layout.tsx                             # 根布局：<html> + Providers + <body> 全局样式
│   ├── template.tsx                           # 页面模板（Framer Motion 进出动画挂这里）
│   ├── globals.css                            # Tailwind 引入 + @theme 设计 Token + 双主题 CSS 变量
│   ├── page.tsx                               # 首页 /
│   ├── not-found.tsx                          # 404 页面
│   ├── error.tsx                              # 错误边界
│   ├── manifest.ts                            # PWA manifest
│   ├── sitemap.ts                             # 生成 sitemap.xml（SEO）
│   ├── robots.ts                              # 生成 robots.txt（SEO）
│   ├── favicon.ico                            # 网站图标
│   │
│   ├── about/page.tsx                         # /about 关于我们
│   ├── cases/page.tsx                         # /cases 案例展示
│   ├── contact/page.tsx                       # /contact 联系我们
│   ├── download/page.tsx                      # /download 资料下载
│   ├── login/page.tsx                         # /login 登录
│   ├── news/page.tsx                          # /news 新闻动态
│   ├── register/page.tsx                      # /register 注册
│   │
│   ├── products/
│   │   ├── page.tsx                           # /products 列表页（客户端组件 ProductsClient.tsx）
│   │   ├── ProductsClient.tsx                 # 搜索/筛选/排序（客户端状态）
│   │   ├── data.ts                            # 静态兜底数据
│   │   └── [id]/
│   │       ├── page.tsx                       # /products/[id] 详情页（SSR）
│   │       ├── ProductDetailClient.tsx        # 画廊/参数（客户端交互）
│   │       └── loading.tsx                    # 详情页加载骨架屏
│   │
│   └── admin/
│       ├── layout.tsx                         # 后台布局：分组侧栏 + 顶栏常显账号/退出 + AdminRoute
│       ├── page.tsx                           # /admin 仪表盘
│       ├── error.tsx                          # 后台错误边界
│       ├── products/page.tsx                  # /admin/products 产品列表
│       ├── products/new/page.tsx              # /admin/products/new 新建
│       ├── products/[id]/edit/page.tsx        # /admin/products/[id]/edit 编辑
│       ├── cases/page.tsx                     # /admin/cases 案例管理
│       ├── news/page.tsx                      # /admin/news 新闻管理
│       ├── contacts/page.tsx                  # /admin/contacts 联系表单管理
│       ├── dict/page.tsx                      # /admin/dict 字典管理
│       ├── files/page.tsx                     # /admin/files 文件管理
│       ├── users/page.tsx                     # /admin/users 用户管理
│       └── settings/page.tsx                  # /admin/settings 系统设置
│
├── components/
│   ├── Providers.tsx                          # i18next + AuthContext 全局 Provider
│   ├── ClientLayout.tsx                       # 客户端布局（包裹页面动效容器）
│   ├── AdminRoute.tsx                         # 后台路由守卫（JWT 登录 + ADMIN 角色校验）
│   ├── BackToTop.tsx                          # 回到顶部悬浮按钮
│   ├── EmailCaptureModal.tsx                  # 邮箱订阅弹窗
│   ├── FileUpload.tsx                         # 文件上传组件（OSS 预签名直传）
│   ├── JsonLd.tsx                             # JSON-LD 结构化数据（SEO）
│   ├── LanguageSwitcher.tsx                   # 10 语言切换器
│   ├── LazyLoad.tsx                           # 懒加载包装器
│   │
│   ├── layout/
│   │   ├── Navbar.tsx                         # 顶部导航（登录状态 + 语言切换 + 后台入口）
│   │   └── Footer.tsx                         # 页脚（版权、联系信息、导航链接）
│   │
│   └── admin/
│       ├── Sidebar.tsx                        # 后台侧栏（内容 / 系统分组 + 图标导航）
│       ├── AdminRecordList.tsx                # 后台列表：≥md 表格，<md 卡片
│       └── ProductForm.tsx                    # 产品新建/编辑通用表单
│
├── i18n/
│   ├── index.ts                               # i18next 初始化（语言检测/持久化/错误码翻译）
│   └── locales/                               # 10 种语言翻译文件
│       ├── zh.ts / en.ts / ru.ts / es.ts
│       ├── pt.ts / ar.ts / pl.ts / uk.ts
│       ├── sr.ts / he.ts
│
├── lib/
│   ├── api.ts                                 # 后端 API 客户端
│   │                                            # - fetch 封装
│   │                                            # - 统一 401 跳转登录
│   │                                            # - 后端错误码 → i18next 翻译
│   ├── auth.tsx                               # AuthContext + useAuth()
│   │                                            # - 登录/登出逻辑
│   │                                            # - Token 持久化（localStorage）
│   │                                            # - 当前用户状态
│   ├── analytics.ts                           # GA4 埋点（load/pageView/event）
│   ├── contact-form.ts                        # 联系表单提交辅助
│   └── admin-theme.ts                         # 后台主题配置常量
│
├── public/
│   ├── assets/
│   │   ├── images/                            # 本地图片资源
│   │   │   ├── hero/                          # 首页 Banner
│   │   │   ├── products/                      # 产品示例
│   │   │   ├── company/                       # 公司/设备
│   │   │   ├── team/                          # 团队
│   │   │   └── contact/                       # 联系页二维码
│   │   └── videos/                            # 工厂展示 MP4 视频
│   ├── file.svg / globe.svg / ...             # 通用 SVG 图标
│   ├── next.svg / vercel.svg
│   └── window.svg
│
├── next.config.ts                             # Next.js 配置（压缩/图片/CSS 优化/删 console）
├── postcss.config.mjs                         # Tailwind 4 PostCSS 插件
├── eslint.config.mjs                          # ESLint 9.x 配置（flat config）
├── tsconfig.json                              # TypeScript 配置（strict true）
├── package.json
├── env                                        # 环境变量参考模板（勿提交真实值）
├── CNAME                                      # 自定义域名绑定（GitHub Pages 遗留）
├── DESIGN_SYSTEM.md                           # 设计规范文档
├── CLAUDE.md / AGENTS.md                      # AI 编码辅助规则
└── README.md                                  # 👉 本文件
```

---

## 🔗 与后端对接

### API Base URL

```ts
// lib/api.ts
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
```

### 认证流程（前端视角）

```
┌─────────────────────────────────────────────────────────────┐
│  1. 登录 POST /api/auth/login                                │
│     ← 响应 { accessToken, tokenType, user }                  │
│       + Set-Cookie: klearvoy_token=<token>; HttpOnly;        │
│         SameSite=Lax; Secure(prod)                           │
│                                                              │
│  2. lib/auth.tsx 按认证通道判定（lib/authMode.ts）：          │
│     · 生产同域 → 以 HttpOnly Cookie 为主通道，               │
│       localStorage 只存 user（不存 token）                   │
│     · 本地跨端口（NEXT_PUBLIC_API_URL 为绝对地址）           │
│       → 回退 localStorage 存 accessToken 走 Bearer           │
│     触发 AuthContext 更新，全站订阅处刷新                     │
│                                                              │
│  3. 后续请求 lib/api.ts：                                    │
│     · Cookie 模式 → 浏览器自动带 Cookie（credentials）       │
│     · 本地回退模式 → 附加 Authorization: Bearer <token>      │
│                                                              │
│  4. 响应 401（结构化 JSON，X-Auth-Error 区分原因）           │
│     → 清本地状态 → 跳 /login → returnUrl 回跳                │
│                                                              │
│  5. 登出 POST /api/auth/logout                               │
│     → 后端清 Cookie + 前端清本地状态 + 回首页                │
└─────────────────────────────────────────────────────────────┘
```

### API 客户端特点 (`lib/api.ts`)

- **统一错误处理**：后端返回语义化错误码（如 `EMAIL_ALREADY_EXISTS`、`INVALID_CREDENTIALS`），前端自动 `i18n.t(errors.${code})` 翻译成用户当前语言的友好提示
- **401 自动跳转**：Token 过期或无效 → 自动清理并跳登录页
- **类型友好**：所有请求/响应均有 TypeScript interface（`LoginRequest`、`ProductResponse`、`ApiResponse<T>` 等）

---

## 🧪 质量检查

### ESLint

```bash
npm run lint
# Next.js 内置规则 + React + TypeScript 严格模式
```

### TypeScript 类型检查

```bash
# 通过构建隐式检查
npm run build

# 或单独运行 tsc（需要时）
npx tsc --noEmit
```

### 构建自检清单

- [ ] `npm run lint` 无 error / warning
- [ ] `npm run build` 成功（无 SSR 数据获取异常）
- [ ] 首页、产品列表、产品详情访问正常
- [ ] 登录 → 后台访问正常（AdminRoute 守卫生效）
- [ ] 10 语言切换无空白文本

---

## 🚀 部署

### 方式一：Next.js Standalone（推荐）

利用 Next.js 的 standalone 输出，体积更小：

```bash
# 1. 构建
npm run build
# 产物：.next/standalone/ + .next/static/ + public/

# 2. 启动（生产环境变量）
NEXT_PUBLIC_API_URL=https://api.klearvoy.com \
NODE_ENV=production \
node server.js
```

### 方式二：Node 进程守护 (PM2)

```bash
# 安装
npm install -g pm2

# 启动
pm2 start npm --name "klearvoy-web" -- start

# 开机自启
pm2 save
pm2 startup
```

### Nginx 反向代理（前端 + 后端协同）

```nginx
# 静态资源直出（加速）
location /_next/static/ {
    alias /var/www/klearvoy-web/.next/static/;
    expires 30d;
    add_header Cache-Control "public, immutable";
}

location /assets/ {
    alias /var/www/klearvoy-web/public/assets/;
    expires 7d;
}

# Next.js 页面 + API 路由
location / {
    proxy_pass         http://127.0.0.1:3000;
    proxy_set_header   Host              $host;
    proxy_set_header   X-Real-IP         $remote_addr;
    proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_set_header   X-Forwarded-Proto $scheme;
}

# 后端 API 转发到 Spring Boot 8080
location /api/ {
    proxy_pass         http://127.0.0.1:8080;
    proxy_set_header   Host              $host;
    proxy_set_header   X-Real-IP         $remote_addr;
    proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_read_timeout 300s;
    client_max_body_size 500m;
}
```

### 环境变量生产配置

```bash
# /etc/klearvoy-web.env
NEXT_PUBLIC_API_URL=https://api.klearvoy.com
NEXT_PUBLIC_SITE_URL=https://www.klearvoy.com
NEXT_PUBLIC_GA_ID=G-XXXXXXXXXX
```

---

## 🤝 开发规范

> 详细版本见 [根目录 README](../README.md)

**分支：** `main` ← `feature/*` / `fix/*` / `docs/*` / `chore/*`

**提交 (Conventional Commits)：**
```
feat:    新增功能（页面/组件/交互）
fix:     Bug 修复
docs:    仅文档变更
refactor:重构（不改功能 / 接口）
perf:    性能优化
chore:   依赖升级 / 配置调整
style:   格式化 / CSS 微调（不含逻辑）
```

---

## 📖 相关文档

- 项目总览：[根目录 README](../README.md)
- 后端 API 文档：[klearvoy-backend README](../klearvoy-backend/README.md)
- 设计规范：[DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)
- 中文深度文档（`docs/handbook/`）：
  - [本地启动与测试手顺](../docs/handbook/本地启动与测试手顺.md)
  - [部署手顺](../docs/handbook/部署手顺.md)（唯一部署手册：Ubuntu 26.04 · 含前端构建与 PM2 部署）
- 架构与技术栈现状：[CODE_WIKI.md](../CODE_WIKI.md)（原《技术选型方案》《项目架构与启停手顺》已并入并删除）
- 评审报告：[优化审核报告](../deliverables/gstack/Klearvoy-项目优化审核报告-2026-09-08.md) · [架构评审总报告](../deliverables/gstack/Klearvoy-架构评审总报告-2026-09-23.md) · [优化点跟踪表](../docs/handbook/优化点.md)（唯一跟踪表；原《优化执行记录-第二轮》与五份分页清单已归档收拢为其中 §11）
