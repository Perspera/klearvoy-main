# Klearvoy — 高端五金家具官网

<div align="center">

![Next.js](https://img.shields.io/badge/Next.js-16.4.5-000000?style=flat-square&logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React-19.3.1-61DAFB?style=flat-square&logo=react&logoColor=black)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.1.2-6DB33F?style=flat-square&logo=spring-boot&logoColor=white)
![Java](https://img.shields.io/badge/Java-21-ED8B00?style=flat-square&logo=openjdk&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8.x-4479A1?style=flat-square&logo=mysql&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4.x-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)
![License](https://img.shields.io/badge/License-All%20Rights%20Reserved-blue?style=flat-square)

</div>

> Klearvoy 官方网站项目 — 前后端分离架构，集产品展示、采购商注册、后台管理于一体的高端五金家具解决方案门户。

---

## ✨ 项目特性

- **前后端分离**：Next.js 16 (SSR/SSG) + Spring Boot 4 REST API
- **10 语言国际化**：中文 / English / Русский / Español / Português / العربية / Polski / Українська / Српски / עברית，Cookie + localStorage 持久化
- **SEO 友好**：App Router SSR 渲染、动态 Metadata、JSON-LD 结构化数据、sitemap.xml、robots.txt
- **产品中心**：系列 / 材质 / 安装方式多维筛选、关键词搜索、产品详情画廊
- **认证与权限**：JWT 无状态认证 + RBAC（USER / ADMIN 两级角色）
- **管理后台**：浅色 Bento 2.0 仪表盘（类名沿用 `admin-dark` 旧语义）、产品 CRUD、字典管理、用户管理、联系表单、操作日志
- **文件存储**：阿里云 OSS（服务端中转上传，类型/大小白名单 + 真实文件头魔数校验），支持 500MB 大文件
- **动效交互**：Framer Motion 页面过渡、滚动动画、毛玻璃卡片
- **响应式设计**：移动端 / 平板 / 桌面端全适配
- **性能优化**：Turbopack、Image 组件 AVIF/WebP 转换

---

## 🏗️ 系统架构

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
          │  Spring Boot 4 后端  │  端口 8080
          └──────────┬──────────┘
                     │
        ┌────────────▼────────────┐
        │   MySQL 8.x    │  阿里云 OSS  │
        │   业务数据     │  图片/文件    │
        └───────────────────────────┘
```

---

## 📦 技术栈

### 前端 (klearvoy-web)

| 技术 | 版本 | 用途 |
|------|------|------|
| **Next.js** | 16.4.5 (Turbopack) | 前端框架，App Router + SSR/SSG |
| **React** | 19.3.1 | UI 组件库 |
| **TypeScript** | 5+ | 类型安全 |
| **Tailwind CSS** | 4+ | CSS 框架，零配置 @theme |
| **Framer Motion** | 12.38 | 页面动效与过渡动画 |
| **i18next** | 26.0.7 | 10 语言国际化 |
| **react-i18next** | 17.0.4 | React 国际化绑定 |
| **Phosphor Icons** | 2.1.10 | 矢量图标库 |

### 后端 (klearvoy-backend)

| 技术 | 版本 | 用途 |
|------|------|------|
| **Spring Boot** | 4.1.2 | 后端 REST 框架 |
| **Java** | 21 | 运行环境 (LTS) |
| **Spring Data JPA** | — | ORM 持久层 |
| **Hibernate** | 6.x | JPA 实现 |
| **Spring Security** | 6.x | 认证与授权 |
| **JJWT** | 0.13.0 | JWT Token 签发 / 验证 |
| **MySQL** | 8.x | 关系型数据库 |
| **Bean Validation** | — | 参数校验 (@Valid) |
| **Lombok** | — | 减少样板代码 |
| **阿里云 OSS SDK** | 3.17.4 | 对象存储 / 预签名 URL |
| **Logback** | — | 日志框架 |

---

## 🚀 快速开始

### 环境要求

| 工具 | 最低版本 | 说明 |
|------|---------|------|
| **JDK** | 21+ | 后端运行环境 (LTS) |
| **Node.js** | 20+ | 前端运行环境 (LTS) |
| **npm** / **pnpm** | 最新版 | 前端包管理 |
| **MySQL** | 8.0+ | 数据库服务 |
| **Maven** | 3.8+ | 后端构建（或用项目 wrapper） |

### 1. 数据库准备

```sql
-- 登录 MySQL
mysql -u root -p

-- 创建数据库
CREATE DATABASE klearvoy_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### 2. 启动后端

```bash
cd klearvoy-backend

# 1) 复制并配置开发环境配置文件（该文件已 gitignore，不会入仓）
cp src/main/resources/application-dev.example.yml src/main/resources/application-dev.yml
# 编辑 application-dev.yml，填入数据库账号、OSS AK/SK 与 JWT Secret
# 也可改用环境变量注入：DB_URL / DB_USERNAME / DB_PASSWORD / OSS_* / JWT_SECRET

# 2) 编译并运行 (首次运行需要下载依赖)
mvn spring-boot:run
```

**建表与迁移**：表结构由 **Flyway** 管理（`klearvoy-backend/src/main/resources/db/migration/`，当前 **V1 ~ V26**，共 26 个脚本；`V1__baseline.sql` 为 12 张表基线，`V7` 再加 4 张翻译表、`V13` 加 8 张产品字典/译文表、`V14` 加 3 张关系表，`V22` 再加审计归档表 `operation_logs_archive`，`V26` 再建 `email_outbox` → **全量空库 29 张业务表**。已入库的 **`V25__add_contact_version.sql` 只给 `contacts` 加 `version`，不删列、不新增表**；`V26__create_email_outbox.sql` 只建审核邮件队列表）。全新空库首次启动依次执行 V1~V26；已有库首次启动自动 baseline（写 `flyway_schema_history`）后跳过 V1、再补齐尚未应用的版本。后续结构变更一律新增 `V{n}__*.sql`，不要依赖 Hibernate `ddl-auto`（`application.yml` 默认已是 `validate`，2026-10-05 起）。⚠️ **`V8 ~ V11` 是破坏性迁移（`DROP COLUMN`）**，在已有数据的库上跑之前必须先备份，见《部署手顺》§5.2。另外 **`V21` 不含 DDL 但会删数据**（清除 15 条历史测试产品），同样先备份。`V22` 是软删除 / 联系人回复 / 归档表（纯扩，脚本头声明不含 `DROP`/`DELETE`），`V23` 统一时间精度、排序规则与 `products.creator_id`（同样不含 `DROP`/`DELETE`）。**`V24` 删冗余索引并改外键**（`DROP INDEX` / `DROP FOREIGN KEY`，不删列、不删行，不新增表），发版仍需 `--allow-destructive`。2026-10-05 的现网读数停在 `V21`，那是当天的库，不是仓库天花板。删 `products.material` / `image_path` / `image_paths`（及 `users.password` 改名）的草稿仍在 `deliverables/db-migration-V22-V25/V25__drop_legacy_product_columns.sql`，**未进 `db/migration/`，不要执行、不要复制进去**——文件名里的 V25 已与已入库的联系人脚本撞号，`Product` 的三个字段仍在。下一个新脚本从 **V27** 起。`migration-verify` 在 `.github/workflows/migration-verify.yml`：push 到 main 每次跑，改了迁移目录、`verify-migrations.sh` 或该工作流的 PR 也会跑。

**默认管理员**：首次启动时若设置了环境变量 `ADMIN_EMAIL` / `ADMIN_PASSWORD`，且该邮箱尚未注册，则幂等创建一个 `ADMIN` 账号（见 `AdminBootstrapInitializer`）。未设置则跳过，后台将无账号可登录。

后端启动后验证：`curl http://localhost:8080/api/auth/me` → HTTP 401，返回 `{"success":false,"message":"UNAUTHORIZED","description":"请先登录",...}` 即服务正常（未认证访问受保护接口返回 401 JSON）。

### 3. 启动前端

```bash
cd klearvoy-web

# 1) 安装依赖
npm install

# 2) 配置环境变量（模板只含占位符，填入真实值后即为本地配置）
cp .env.example .env.local
# 编辑 .env.local：NEXT_PUBLIC_API_URL 等前端变量
# 后端变量（DB_*/OSS_*/JWT_SECRET）写入 klearvoy-backend/src/main/resources/application-dev.yml
# 或直接用环境变量注入，两者都已 gitignore / 不入仓

# 3) 启动开发服务器
npm run dev
```

前端访问：<http://localhost:3000>
后台管理：<http://localhost:3000/admin>

### 访问地址总表

| 服务 | 地址 | 说明 |
|------|------|------|
| **前端官网** | <http://localhost:3000> | Next.js 开发服务器 |
| **后台管理** | <http://localhost:3000/admin> | 需 ADMIN 账号登录 |
| **后端 API** | <http://localhost:8080> | Spring Boot 服务 |
| **API 健康检查** | <http://localhost:8080/api/auth/me> | 无需认证 |

---

## 📁 项目结构

```
klearvoy-main/
├── klearvoy-backend/          # Spring Boot 后端服务
│   ├── src/main/java/com/klearvoy/
│   │   ├── config/            # 配置类 (Security / JWT Filter / CORS)
│   │   ├── controller/        # REST 控制器 (17 个模块)
│   │   ├── service/           # 业务逻辑层
│   │   ├── repository/        # JPA 数据访问层
│   │   ├── entity/            # JPA 实体（27 个实体类 / 27 张业务表）
│   │   ├── dto/               # 请求 / 响应 DTO
│   │   ├── exception/         # 全局异常处理
│   │   ├── security/          # 登录限流
│   │   ├── util/              # 工具类 (JWT, OSS, CSV)
│   │   └── KlearvoyBackendApplication.java
│   ├── src/main/resources/
│   │   ├── application.yml
│   │   ├── application-dev.example.yml
│   │   ├── application-prod.yml
│   │   ├── db/migration/      # Flyway 迁移 V1 ~ V26（V25 只给 contacts 加 version，不删列；V26 建 email_outbox。删 material/image_path/image_paths 的草稿未入库，不要执行。V22 软删除/归档表，V23 类型与排序规则，V24 删索引/改外键 → 全量空库 29 张业务表；V8~V11 破坏性删列，V21 删数据）
│   │   └── logback-spring.xml
│   ├── pom.xml
│   └── README.md              # 👉 后端详细文档
│
├── klearvoy-web/              # Next.js 前端应用
│   ├── app/                   # App Router 页面与布局
│   │   ├── page.tsx           # 首页
│   │   ├── layout.tsx         # 根布局
│   │   ├── products/          # 产品中心
│   │   ├── cases/             # 案例展示
│   │   ├── news/              # 新闻动态
│   │   ├── about/             # 关于我们
│   │   ├── contact/           # 联系我们
│   │   ├── download/          # 资料下载
│   │   ├── login/ register/   # 认证页
│   │   └── admin/             # 后台管理（浅色 Bento 2.0，类名沿用 admin-dark）
│   ├── components/            # React 组件（公共组件共 24 个）
│   │   ├── layout/            # Navbar / Footer
│   │   ├── admin/             # Sidebar / ProductForm 等
│   │   └── ...                # 通用组件
│   ├── i18n/
│   │   ├── index.ts           # i18next 初始化
│   │   └── locales/           # 10 种语言翻译文件
│   ├── lib/                   # api.ts / auth.tsx / analytics 等 25 个文件
│   ├── public/assets/         # 本地静态资源 (images / videos)
│   ├── next.config.ts
│   ├── package.json
│   ├── .env.example            # 环境变量模板（只含占位符）
│   └── README.md              # 👉 前端详细文档
│
├── docs/                       # 项目文档
│   ├── 项目骨架速览.md          # 新会话开场读物（三条架构约束 / 前后端契约位置 / 六个认知坑）
│   ├── 文档治理-盘点与整理结论.md # 文档承载区地图 / 重复冗余过时清单 / 合并方案（结论面）
│   ├── admin-ui/               # 后台产品管理样卡 v3.9（青砚；壳与主列表已接入 /admin）
│   ├── design/                 # 产品表重规划设计集（PRD / system_design / 导入报告 / 映射表 / mermaid / 设计稿）
│   └── handbook/               # 中文手顺与跟踪表（原 docx/，2026-09-18 改名）
│       ├── 技术栈-依赖.md        # 由 CODE_WIKI §3 拆分（OP-141）
│       ├── 后端模块详解.md       # 由 CODE_WIKI §5 拆分（OP-141）
│       ├── 前端模块详解.md       # 由 CODE_WIKI §6 拆分（OP-141）
│       ├── 前后端协作-数据契约.md # 由 CODE_WIKI §7 拆分（OP-141）
│       ├── 部署-生产.md          # 由 CODE_WIKI §9 拆分（OP-141）
│       ├── 优化点.md             # 唯一跟踪表（OP-nn，只列未完成）
│       ├── 优化点-已完成归档.md    # 历史冻结：已完成条目 + 历史修订记录
│       ├── 未完成任务清单-2026-09-18.md        # 未完成面视图（还剩什么）
│       ├── 未完成任务清单-2026-09-18-历史归档.md # 历史冻结（已解除项的证据）
│       ├── 待准备材料清单-2026-10-05.md        # 行动版视图（需要你准备什么）
│       ├── 本地启动与测试手顺.md
│       ├── 部署手顺.md                        # 唯一部署手册（Ubuntu 26.04）
│       ├── 上线脚本使用手顺.md                # deploy/release.{ps1,sh}
│       ├── Flyway现网核验与ddl-auto切换手顺.md
│       ├── Flyway迁移脚本模板与规范.md
│       ├── 迁移半途失败恢复手顺.md
│       ├── DBX连接线上数据库手顺.md
│       ├── Git提交推送手顺.md
│       ├── 图片存储迁移方案.md                # 运行时上传对象迁对象存储
│       └── 静态媒体出仓方案.md                # 仓内静态素材出仓（videos/catalogs/images）
│
├── .gitleaks.toml              # 凭据扫描规则（防密钥入仓）
├── .pre-commit-config.yaml     # 提交前钩子
├── .gitignore
└── README.md                  # 👈 本文件（项目总览）
```

---

## 📖 子项目文档

- **[后端详细文档](./klearvoy-backend/README.md)** — 完整 API 接口列表、配置说明、数据库设计、项目结构树、测试与部署
- **[前端详细文档](./klearvoy-web/README.md)** — 页面路由表、国际化、环境变量、UI 设计系统、项目结构树
- **[评审报告](./deliverables/gstack/Klearvoy-项目优化审核报告-2026-09-08.md)** — 26 项代码级审核（P0/P1/P2）与证据定位。⚠️ **历史快照**，不是未决项清单
- **[深度审查报告](./deliverables/gstack/Klearvoy-项目深度审查报告-2026-09-14.md)** — 34 项审查（P0–P3），已登记为 OP-27 ~ OP-60。⚠️ **历史快照**
- **[架构评审总报告](./deliverables/gstack/Klearvoy-架构评审总报告-2026-09-23.md)** — 48 条问题清单、六维评估、P0/P1/P2 方案与开放项（O1–O7）拍板记录
- **[上线前收口总报告](./deliverables/gstack/Klearvoy-上线前收口总报告-2026-09-23.md)** — 上线结论面唯一入口；含「文档/口径与实物不符」9 行汇总表与验证基线
- **[上线前人工动作手顺](./deliverables/gstack/Klearvoy-上线前人工动作手顺-2026-09-23.md)** — ⭐ **唯一动作入口 runbook**（命令 / 判据 / 回滚）。冲突时以手顺原文为准
- **[报告类文档缺陷待拍板清单](./deliverables/gstack/Klearvoy-报告类文档缺陷待拍板清单-2026-09-28.md)** — 文档层面 9 条已知缺陷（2 已修 / 7 待拍板）
- **[文档治理-盘点与整理结论](./docs/文档治理-盘点与整理结论.md)** — 文档承载区地图、重复/冗余/过时清单与合并方案
- **[本地启动与测试手顺](./docs/handbook/本地启动与测试手顺.md)** — 本机启动、验收矩阵与排障
- **[Flyway 现网核验与 ddl-auto 切换手顺](./docs/handbook/Flyway现网核验与ddl-auto切换手顺.md)** — 迁移核验、切换与回滚（含接入前基线演练结论）

> **口径分工**：结构化代码口径看 [CODE_WIKI.md](./CODE_WIKI.md)；操作手顺看 `docs/handbook/`；还剩什么没做**一律**以 [优化点.md](./docs/handbook/优化点.md) 为准（`OP-nn` 唯一事实源）；评审报告是**带日期的快照**，不是未决项清单。

---

## 🤝 贡献指南

### 分支规范

| 分支 | 用途 |
|------|------|
| `main` | 生产发布主干，必须稳定可部署 |
| `feature/<topic>` | 新功能开发 |
| `fix/<topic>` | 缺陷修复 |
| `chore/<topic>` | 依赖升级、配置调整、脚本维护等杂项 |
| `docs/<topic>` | 纯文档变更 |

### 提交规范 (Conventional Commits)

```
<type>: <subject>

类型：
  feat:     新功能
  fix:      缺陷修复
  docs:     文档变更（不影响功能代码）
  chore:    构建/依赖/脚本/配置等维护性改动
  refactor: 重构（不新增功能、不修复 Bug）
  perf:     性能优化
  style:    代码格式（CSS/格式化，不含逻辑）
  test:     增加或调整测试用例
```

示例：
```
feat: add product series filter dropdown
fix: resolve JWT token expiration redirect loop
docs: update backend API endpoint descriptions
```

### PR 流程

1. 从 `main` 创建功能分支：`git checkout -b feature/your-topic`
2. 本地开发，提交符合 Conventional Commits 规范
3. 确保：
   - 后端：`./mvnw test` 通过（构建统一走 Maven Wrapper，不用系统 `mvn`）
   - 前端：`npm run lint` + `npm run build` 通过
4. 推送分支，创建 Pull Request → `main`
5. 代码评审通过后合并

---

## 📄 许可证

© 2026 Klearvoy. All rights reserved.

本项目为 Klearvoy 私有代码仓库，未经授权不得转载、分发或用于商业用途。

---

## 📞 联系

- 官网：<https://www.klearvoy.com>
- 项目文档：先看 [docs/项目骨架速览.md](./docs/项目骨架速览.md)（新会话开场读物），再按需查 [docs/design/](./docs/design/)（产品表重规划设计集）与 [docs/handbook/](./docs/handbook/)（中文手顺 + [唯一跟踪表](./docs/handbook/优化点.md)）；评审类报告在 [deliverables/gstack/](./deliverables/gstack/)
