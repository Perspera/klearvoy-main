# Klearvoy Backend — Spring Boot REST API

<div align="center">

![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.5.16-6DB33F?style=flat-square&logo=spring-boot&logoColor=white)
![Java](https://img.shields.io/badge/Java-21-ED8B00?style=flat-square&logo=openjdk&logoColor=white)
![Spring Security](https://img.shields.io/badge/Spring%20Security-6.x-6DB33F?style=flat-square&logo=spring&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8.x-4479A1?style=flat-square&logo=mysql&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-JJWT%200.12.6-000000?style=flat-square)
![Maven](https://img.shields.io/badge/Maven-C71A36?style=flat-square&logo=apache-maven&logoColor=white)

</div>

> Klearvoy 官网后端服务 — 基于 Spring Boot 3.5.16 / Java 21 的 REST API，提供 JWT 认证、产品 CRUD、字典管理、文件上传（阿里云 OSS）、联系表单、新闻、案例、用户管理、操作日志、系统设置等完整功能。

---

## 📦 技术栈

| 技术 | 版本 | 说明 |
|------|------|------|
| **Spring Boot** | 3.5.16 | 后端 REST 框架 (Parent POM)；构建统一走 `./mvnw`（Boot 3.3+ 要求 Maven ≥3.6.3） |
| **Java** | 21 (LTS) | 运行环境 |
| **Spring Web** | — | REST 控制器 |
| **Spring Data JPA** | — | ORM 持久层 + Hibernate 6 |
| **Spring Security** | 6.x | RBAC 认证授权 + Method Security |
| **JJWT** | 0.12.6 | JWT HMAC-SHA256 签发 / 验证 |
| **Spring Validation** | — | `@Valid` 参数校验 |
| **MySQL Connector/J** | 8.x | JDBC 驱动 |
| **Flyway** | — | 数据库结构迁移（`db/migration`，当前 V1~V26。V25 只给 contacts 加 version，不删列。V26 建 email_outbox。删 products.material / image_path / image_paths 的草稿未入库，不要执行。V24 含 DROP INDEX / DROP FOREIGN KEY，不删列） |
| **springdoc-openapi** | 2.8.17 | OpenAPI 契约（`/v3/api-docs`，ADMIN + prod 关闭） |
| **Lombok** | — | `@Data @Builder @RequiredArgsConstructor` 减少样板 |
| **阿里云 OSS SDK** | 3.17.4 | 对象存储 / 预签名下载（私有桶） |
| **Spring Boot DevTools** | — | 开发时热重载 |
| **Logback** | — | 日志框架 (logback-spring.xml) |
| **Spring Boot Test** | — | JUnit 5 单元测试 + MockMvc |

---

## 🧩 环境要求

| 工具 | 最低版本 |
|------|---------|
| **JDK** | 21 (LTS) |
| **Maven** | 3.8+ |
| **MySQL** | 8.0+ |

---

## ⚙️ 配置说明

### 配置文件层级

项目使用 Spring Profile 分环境配置：

```
src/main/resources/
├── application.yml              # 公共配置（默认 profile = dev）
├── application-dev.example.yml  # 开发环境模板（复制后填写）
├── application-prod.yml         # 生产环境配置（可由环境变量覆盖）
├── data.sql                     # 可选：字典/演示数据（不含账号；默认需手动导入）
└── logback-spring.xml           # 日志配置
```

> ⚠️ `application-dev.yml` 已在 `.gitignore` 中，**不会提交到 Git**。首次开发请从模板复制。

### 公共配置 (application.yml)

```yaml
server:
  port: 8080

spring:
  profiles:
    active: dev          # 默认启用 dev profile
  jpa:
    hibernate:
      ddl-auto: ${JPA_DDL_AUTO:update}   # 过渡期兜底；建表唯一真相是 Flyway（见「数据库初始化」）
    show-sql: false
    properties:
      hibernate:
        dialect: org.hibernate.dialect.MySQLDialect
        format_sql: true
    defer-datasource-initialization: true   # 等 Hibernate 建表后再跑 schema/data.sql
  servlet:
    multipart:
      enabled: true
      max-file-size: 500MB      # 单文件最大 500MB
      max-request-size: 500MB   # 单次请求最大 500MB

logging:
  file:
    path: logs        # 日志文件输出到 logs/ 目录
```

### 开发环境配置步骤

1. **复制模板**：
   ```bash
   # ⚠️ 目标是 klearvoy-backend/config/application-dev.yml，**不是** src/main/resources/ 下。
   #    application.yml 用 `spring.config.import: optional:file:./config/application-dev.yml` 导入；
   #    放进 resources/ 既不生效、又会被打进 jar（OP-27：jar 里曾含明文凭据）。
   mkdir -p config
   cp src/main/resources/application-dev.example.yml config/application-dev.yml
   ```

2. **编辑 `config/application-dev.yml`**，填入以下配置：

   | 配置项 | 示例值 | 说明 |
   |--------|--------|------|
   | `spring.datasource.url` | `jdbc:mysql://localhost:3306/klearvoy_db?...` | MySQL 连接地址 |
   | `spring.datasource.username` | `root` | 数据库用户名 |
   | `spring.datasource.password` | `xxx` | 数据库密码 |
   | `aliyun.oss.endpoint` | `oss-cn-guangzhou.aliyuncs.com` | OSS 区域节点 |
   | `aliyun.oss.bucket-name` | `your-bucket` | OSS 存储桶名称（公共读，存产品图/视频/普通文档） |
  | `aliyun.oss.private-bucket-name` | `your-private-bucket-name` | **私有** bucket，存含密钥/凭据的敏感文档。必须是独立且 ACL=private 的桶——OSS 的 ACL 是桶级的，公共读桶里换前缀并不私有。留空则敏感文档上传被拒绝 |
   | `aliyun.oss.access-key-id` | `LTAI...` | 阿里云 AK |
   | `aliyun.oss.access-key-secret` | `xxx` | 阿里云 SK |
   | `jwt.secret` | 至少 32 字符随机串 | JWT HMAC-SHA256 签名密钥 |
   | `jwt.expiration` | `86400000` | 单枚 Token 有效期（毫秒，默认 24h）；剩余不足一半时滑动续期 |
   | `jwt.absolute-expiration` | `604800000` | 绝对会话寿命（毫秒，默认 7 天）。从首次签发的 `sia` 起算（存量 token 回落 `iat`）；超过后不再续期，需重新登录。环境变量 `JWT_ABSOLUTE_EXPIRATION` 可覆盖 |

### 数据库准备

```sql
-- 1. 创建数据库
CREATE DATABASE klearvoy_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 2. 表结构由 Flyway 自动建 / 迁移（db/migration/，当前 V1~V26；V25 只给 contacts 加 version，V26 建 email_outbox，不删产品遗留列。删列草稿未入库，不要执行），**不需要手工建表**：
--    全新空库首次启动依次执行 V1__baseline.sql（12 张表）+ V2 ~ V26（含 4 张翻译表 + 8 张产品字典/译文表 + 3 张关系表，另加 V22 的 operation_logs_archive 与 V26 的 email_outbox，最终 29 张业务表；V25 不新增表）；
--    已有库首次启动自动 baseline（写 flyway_schema_history）后再补齐尚未应用的版本。
--    ⚠️ V24 含 DROP INDEX / DROP FOREIGN KEY（不删列、不删行），release.sh 会要求 --allow-destructive。
--    Hibernate ddl-auto 默认已是 validate（2026-10-05 起），不要依赖它建表。
--    ⚠️ V8 ~ V11 是破坏性迁移（DROP COLUMN）；在**已有数据的库**上跑之前必须先备份，见《部署手顺》§5.2。
--    （字典 / 演示数据已并入 V4__seed_dict_data.sql；仓库根 data.sql 已删除）
-- 3. 创建默认管理员：启动前设置环境变量 ADMIN_EMAIL / ADMIN_PASSWORD，
--    启动器会幂等创建 role=ADMIN 账号，详见下方「数据库初始化」
```

---

## 🚀 启动方式

### 方式一：Maven 命令（推荐开发）

```bash
cd klearvoy-backend

# 首次运行会下载所有 Maven 依赖
mvn spring-boot:run
```

配合 DevTools，修改 `src/main/` 下 Java 文件会自动热重启。

### 方式二：打包后 JAR 运行（生产 / 测试）

```bash
# 1. 打包（会跳过测试，如要跑测试去掉 -DskipTests）
mvn clean package -DskipTests

# 2. 运行 JAR
java -jar target/klearvoy-backend-1.0.0.jar

# 3. 指定 profile 运行
java -jar target/klearvoy-backend-1.0.0.jar --spring.profiles.active=prod

# 4. 指定 JVM 参数（推荐生产）
java -Xms512m -Xmx2g -jar target/klearvoy-backend-1.0.0.jar
```

### 验证启动成功

```bash
curl http://localhost:8080/api/auth/me
```

预期响应（HTTP 401，说明服务正常——未认证访问受保护接口返回 401 JSON）：
```json
{"success":false,"message":"UNAUTHORIZED","description":"请先登录","timestamp":"...","path":"/api/auth/me"}
```

---

## 🗃️ 数据库初始化

- **建表方式（唯一真相）**：**Flyway 迁移**，脚本位于 `src/main/resources/db/migration/`（当前 **`V1 ~ V26`**；`V1__baseline.sql` 为 12 张表基线，`V7` 再加 4 张翻译表、`V13` 加 8 张产品字典/译文表、`V14` 加 3 张关系表，`V22` 再建 `operation_logs_archive`，`V26` 再建 `email_outbox` → **最终 29 张业务表**。已入库的 **`V25` 只给 `contacts` 加 `version`，不删列、不新增表**。删 `products.material` / `image_path` / `image_paths` 的草稿仍在 `deliverables/db-migration-V22-V25/`，**不要执行、不要移入 migration**）。全新空库首次启动依次执行 V1~V26 建表；已有库首次启动自动 baseline（写 `flyway_schema_history` 后跳过 V1）再补齐尚未应用的版本。**后续结构变更一律新增 `V{n}__*.sql`**。⚠️ **`V8 ~ V11` 是破坏性迁移（`DROP COLUMN`）**——在已有数据的库上跑之前必须先备份，见《部署手顺》§5.2 与《Flyway 现网核验与 ddl-auto 切换手顺》。**`V21` 会删数据**（非 DDL）。`V22`（软删除 / 联系人回复 / 归档表）与 `V23`（时间精度、排序规则、`creator_id`）脚本头声明不含 `DROP`/`DELETE`。**`V24` 删冗余索引并改外键**（`DROP INDEX` / `DROP FOREIGN KEY`，不删列、不删行），`release.sh` 仍会要求 `--allow-destructive`。
- **Hibernate 的角色**：`application.yml` 的 `ddl-auto` 默认已是 `validate`（2026-10-05 起），Hibernate 不再改表。手工快照 `schema.sql` 已移除。prod profile 下若有人把 `JPA_DDL_AUTO` 设回非 `validate`，启动自检 `DdlAutoProductionCheck` 会打一条 ERROR（见 P3 表该行）。
- **`data.sql`**（可选）：初始字典与演示数据（不含任何账号；MySQL 等非内嵌库默认不自动执行，需要时手动导入或设 `spring.sql.init.mode=always`）
  - 系列字典（Series）
  - 材质字典（Material）：ZA / SS / AL / BR 等
  - 安装方式字典（InstallationMethod）：LM / LQ 等
  - 10 条演示产品
- **默认管理员（推荐）**：启动前设置环境变量 `ADMIN_EMAIL` / `ADMIN_PASSWORD`，`AdminBootstrapInitializer` 会幂等创建 `role=ADMIN, enabled=true` 的账号（邮箱已存在则跳过；密码不写入代码与脚本）

---

## 🔐 认证流程

```
┌──────────┐   POST /api/auth/login (email+password)    ┌─────────────┐
│  前端     │ ─────────────────────────────────────────▶ │ Spring Boot  │
│          │ ◀───────────────────────────────────────── │             │
└──────────┘   200 OK { accessToken, tokenType, user }  └──────┬──────┘
     │                                                        │
     │  存储 Token:                                           │ JWT 签发
     │  1) localStorage accessToken                           │ HMAC-SHA256
     │  2) Set-Cookie: jwt=xxx; HttpOnly (防 XSS)            │ 含 userId/role/exp
     ▼                                                        ▼
后续请求:
  Header: Authorization: Bearer <accessToken>
  OR Cookie: jwt=<token>
                │
                ▼
        JwtAuthenticationFilter 解析校验 → SecurityContext
                │
                ▼
        @PreAuthorize("hasRole('ADMIN')") 接口放行 / 拒绝
```

- **Token 有效期**：单枚 token 默认 24 小时（`jwt.expiration`），剩余不足一半时滑动续期
- **绝对会话寿命**：默认 7 天（`jwt.absolute-expiration`）。续期不会把同一次登录无限延长；到期需重新登录
- **Cookie**：登录同时写入 HttpOnly Cookie `jwt`，防止 XSS 窃取
- **登出**：`POST /api/auth/logout` 清除 Cookie

---

## 📚 完整 API 接口列表

> 统一响应格式：`{ success, message, data, code }`（`ApiResponse<T>`）
> 认证：`Authorization: Bearer <token>` 或 HttpOnly Cookie `jwt`
> 权限：`ADMIN` = 管理员，`PUBLIC` = 无需认证，`USER` = 任意登录用户

### 0. 机器可读契约（OpenAPI，OP-59）

下面的表格是**给人看的**，会漂移；机器读的是 `springdoc` 生成的 OpenAPI 文档：

| 地址 | 说明 |
|------|------|
| `/v3/api-docs` | OpenAPI 3 JSON（契约本体） |
| `/swagger-ui/index.html` | 可交互的接口浏览器 |

**权限**：两者都要求 `ADMIN`（契约会列出全部端点与管理端字段结构，不是公开文档站）。

**prod 下整体关闭**（`application-prod.yml` 的 `springdoc.api-docs.enabled=false` /
`springdoc.swagger-ui.enabled=false`），生产环境访问会得到 404。需要临时排查时用
环境变量 `SPRINGDOC_API_DOCS_ENABLED=true` 单次打开，排查完撤销。

**为什么值得有**：前端 `lib/api.ts` 的请求/响应类型是手工跟随后端写的，后端加字段不会在
前端产生任何报错。OP-49 加乐观锁 `version` 时，同一份契约要在后端 DTO、本 README、
前端类型、跟踪表四处同步，漏一处无人察觉。契约可机读之后，"前端类型从契约生成"才成为可能
（尚未做，见跟踪表 OP-77）。

---

### 1. Auth 认证 `/api/auth/*`

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| POST | `/api/auth/register` | 用户注册（采购商） | PUBLIC |
| POST | `/api/auth/login` | 用户登录（返回 JWT + HttpOnly Cookie） | PUBLIC |
| POST | `/api/auth/logout` | 退出登录（清除 Cookie） | PUBLIC |
| GET | `/api/auth/me` | 获取当前登录用户信息 | USER |

**示例：登录请求**（请使用实际初始化或注册的账号）
```json
POST /api/auth/login
{
  "email": "you@example.com",
  "password": "your-password"
}
```
**响应**
```json
{
  "success": true,
  "message": "登录成功",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiJ9...",
    "tokenType": "Bearer",
    "user": { "id": 1, "email": "you@example.com", "name": "Admin", "role": "ADMIN" }
  }
}
```

---

### 2. Product 产品 `/api/products/*`

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| POST | `/api/products` | 创建产品 | ADMIN |
| GET | `/api/products` | 分页产品列表（支持 search 关键词 + category 材质筛选 + 排序） | PUBLIC |
| GET | `/api/products/{id}` | 根据 ID 获取产品详情 | PUBLIC |
| GET | `/api/products/code/{companyCode}` | 根据公司编码获取产品 | PUBLIC |
| GET | `/api/products/check-code/{companyCode}` | 检查公司编码是否已被未删除产品占用（含停产/测试中；创建查重） | ADMIN |
| PUT | `/api/products/{id}` | 更新产品（请求体必须带 `version`，为读取时响应里的版本号；缺失或不一致返回 **409**） | ADMIN |
| DELETE | `/api/products/{id}` | 删除单个产品 | ADMIN |
| POST | `/api/products/{id}/copy` | 复制产品（快速创建类似款） | ADMIN |
| DELETE | `/api/products/batch` | 批量删除产品 `{ ids: [...] }` | ADMIN |
| GET | `/api/products/search` | 关键词搜索分页 | PUBLIC |
| GET | `/api/products/material/{material}` | 按材质筛选分页 | PUBLIC |
| GET | `/api/products/export` | 导出所有产品 CSV（UTF-8 BOM） | PUBLIC |

**查询参数说明**（`GET /api/products`）：
- `page`：页码，默认 0
- `size`：每页条数，默认 10
- `sortBy`：排序字段（`createdAt` / `nameCn` / `companyCode`），默认 `createdAt`
- `sortDir`：`asc` / `desc`，默认 `desc`
- `search`：关键词（搜索公司编码、中英文名称）
- `category`：材质 code（ZA / SS / AL / BR 等，或 `all`）

---

### 3. Series 系列字典 `/api/series/*`

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| GET | `/api/series` | 获取所有系列（带缓存 `@Cacheable`） | PUBLIC |
| POST | `/api/series` | 新增系列 | ADMIN |
| PUT | `/api/series/{id}` | 更新系列（请求体必须带 `version`，为读取时响应里的版本号；缺失或不一致返回 **409**） | ADMIN |
| DELETE | `/api/series/{id}` | 删除系列 | ADMIN |

---

### 4. Material 材质字典 `/api/materials/*`

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| GET | `/api/materials` | 获取所有材质（带缓存） | PUBLIC |
| POST | `/api/materials` | 新增材质 | ADMIN |
| PUT | `/api/materials/{id}` | 更新材质（请求体必须带 `version`，为读取时响应里的版本号；缺失或不一致返回 **409**） | ADMIN |
| DELETE | `/api/materials/{id}` | 删除材质 | ADMIN |

---

### 5. Installation Method 安装方式字典 `/api/installation-methods/*`

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| GET | `/api/installation-methods` | 获取所有安装方式（带缓存） | PUBLIC |
| POST | `/api/installation-methods` | 新增安装方式 | ADMIN |
| PUT | `/api/installation-methods/{id}` | 更新安装方式（请求体必须带 `version`，为读取时响应里的版本号；缺失或不一致返回 **409**） | ADMIN |
| DELETE | `/api/installation-methods/{id}` | 删除安装方式 | ADMIN |

---

### 6. Case 案例

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| GET | `/api/public/cases` | 前台：获取已发布案例列表 | PUBLIC |
| GET | `/api/public/cases/{id}` | 前台：获取单条已发布案例（草稿 / 不存在一律 **404**） | PUBLIC |
| GET | `/api/admin/cases` | 管理端：分页案例列表 | ADMIN |
| GET | `/api/admin/cases/{id}` | 获取单条案例详情 | ADMIN |
| POST | `/api/admin/cases` | 创建案例 | ADMIN |
| PUT | `/api/admin/cases/{id}` | 更新案例（请求体必须带 `version`，为读取时响应里的版本号；缺失或不一致返回 **409**） | ADMIN |
| DELETE | `/api/admin/cases/{id}` | 删除案例 | ADMIN |

> 单条公开接口的"只看已发布"落在派生查询名里（`CaseRepository#findByIdAndStatus`），不是取回来再判。
> ⚠ 它的路径是列表路径的**子路径**，而 `SecurityConfig` 的公开读规则是精确路径、不覆盖子路径——
> 已单独登记 `"/api/public/cases/*"`。加同类端点时别忘了这一步，否则匿名访客 401。

---

### 7. News 新闻动态

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| GET | `/api/public/news` | 前台：获取已发布新闻列表 | PUBLIC |
| GET | `/api/public/news/{id}` | 前台：获取单条已发布新闻（草稿 / 不存在一律 **404**） | PUBLIC |
| GET | `/api/admin/news` | 管理端：分页新闻列表 | ADMIN |
| GET | `/api/admin/news/{id}` | 获取单条新闻详情 | ADMIN |
| POST | `/api/admin/news` | 创建新闻 | ADMIN |
| PUT | `/api/admin/news/{id}` | 更新新闻（请求体必须带 `version`，为读取时响应里的版本号；缺失或不一致返回 **409**） | ADMIN |
| DELETE | `/api/admin/news/{id}` | 删除新闻 | ADMIN |

> 单条公开接口已落地（OP-09）：`GET /api/public/news/{id}` 只返回 `PUBLISHED`，草稿与不存在的 id
> **故意不可区分**（都 404；回 403 等于告诉对方"这条稿子存在，只是没发布"，未发布清单可被枚举）。
> 它同时是前台 `Article` 结构化数据与 `/news/<id>` 详情页的前置（前端尚未做，见 §后续计划 P1）。

---

### 8. Contact 联系表单 `/api/contacts/*`

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| POST | `/api/contacts` | 前台用户提交联系表单 | PUBLIC |
| GET | `/api/contacts` | 分页联系表单列表 | ADMIN |
| GET | `/api/contacts/{id}` | 获取单条联系详情 | ADMIN |
| PUT | `/api/contacts/{id}` | 更新状态 + 回复（reply / status） | ADMIN |
| DELETE | `/api/contacts/{id}` | 删除联系记录 | ADMIN |
| GET | `/api/contacts/status/{status}` | 按状态筛选：NEW / REPLIED / CLOSED | ADMIN |
| GET | `/api/contacts/export` | 导出全部联系表单 CSV | ADMIN |

---

### 9. File 文件 `/api/files/*`

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| POST | `/api/files/upload` | 单文件上传到后端再转存 OSS | ADMIN |
| POST | `/api/files/batch-upload` | 多文件批量上传 | ADMIN |
| GET | `/api/files` | 按业务类型/业务 ID 查询文件列表 | PUBLIC |
| GET | `/api/files/{id}` | 按 ID 获取文件记录 | PUBLIC |
| DELETE | `/api/files/{id}` | 删除文件 | ADMIN |
| GET | `/api/files/admin/list` | 管理端：所有文件分页 + 搜索 + 类型筛选 | ADMIN |

**上传流程（统一走服务端中转）：**
```
1) 前端 → POST /api/files/upload（multipart：file / businessType / businessId / sensitive）

2) 后端 → AliOssUtil.upload 转存 OSS（敏感文档写入私有 bucket 且不返回 URL）

3) 后端 → 落库 files 记录，返回 FileResponse
```
> 说明：早期的 OSS 直传链路（`GET /api/files/presigned-url` + `POST /api/files/confirm`）已删除——
> 该链路长期零前端调用方，且"客户端直传 + 事后确认"使服务端拿不到文件字节、无法做魔数校验。

**上传配置限制**：
- 最大单文件：`500MB`（`spring.servlet.multipart.max-file-size`）
- 最大请求：`500MB`

---

### 10. User 用户管理 `/api/admin/users/*` （全部 ADMIN）

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| GET | `/api/admin/users` | 用户列表分页 `?page=&size=&search=`（search 按姓名/邮箱/公司模糊匹配，在 DB 层过滤） | ADMIN |
| GET | `/api/admin/users/{id}` | 获取单个用户详情 | ADMIN |
| PUT | `/api/admin/users/{id}/status` | 启用 / 禁用用户 `{ enabled: true/false }` | ADMIN |
| PUT | `/api/admin/users/{id}/role` | 切换用户角色 `{ role: USER / ADMIN }` | ADMIN |

---

### 11. Operation Log 操作日志 `/api/admin/logs/*`

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| GET | `/api/admin/logs` | 分页日志列表，支持 `action` + `targetType` 筛选 | ADMIN |

---

### 12. System Setting 系统设置

| 方法 | 路径 | 描述 | 权限 |
|------|------|------|------|
| GET | `/api/public/settings` | 前台：获取 SITE 分组（网站标题 / 联系信息等） | PUBLIC |
| GET | `/api/admin/settings` | 管理端：按 group 获取所有设置 | ADMIN |
| PUT | `/api/admin/settings` | 批量更新设置 `{ settings: [{ key, value, group }] }` | ADMIN |

---

## 🏗️ 项目结构

```
src/main/java/com/klearvoy/
├── KlearvoyBackendApplication.java       # Spring Boot 启动类
│
├── config/                                # 配置类
│   ├── SecurityConfig.java               # Spring Security：无状态 JWT、禁用 CSRF、接口权限、Method Security
│   ├── JwtAuthenticationFilter.java      # JWT 过滤器：解析 Header/Cookie → SecurityContext
│   ├── OpenApiConfig.java                # OpenAPI 契约（ADMIN 可见，prod 关闭）
│   └── WebConfig.java                    # Web MVC：CORS 跨域、静态资源
│
├── security/
│   └── LoginRateLimiter.java             # 登录限流（防暴力破解）
│
├── controller/                            # REST 控制器 (17 个)
│   ├── AuthController.java               # 认证 register/login/logout/me
│   ├── ProductController.java            # 产品 CRUD + 搜索 + CSV 导出
│   ├── SeriesController.java             # 系列字典 CRUD（带缓存）
│   ├── MaterialController.java           # 材质字典 CRUD（带缓存）
│   ├── InstallationMethodController.java # 安装方式字典 CRUD（带缓存）
│   ├── ProductCategoryController.java    # 产品类目字典 CRUD（带缓存）
│   ├── ProductStyleController.java       # 风格系列字典 CRUD（带缓存）
│   ├── SurfaceFinishController.java      # 表面处理字典 CRUD（带缓存）
│   ├── TranslationAdminController.java   # 多语言译文管理（翻译表 CRUD）
│   ├── CaseController.java               # 案例（public list + admin CRUD）
│   ├── NewsController.java               # 新闻（public list + admin CRUD）
│   ├── ContactController.java            # 联系表单（提交 + 回复 + CSV）
│   ├── FileController.java               # 文件上传 / OSS 预签名 / 列表
│   ├── PublicHealthController.java       # 公开探活端点 /api/public/health
│   ├── UserAdminController.java          # 用户管理（状态 + 角色）
│   ├── OperationLogController.java       # 操作日志分页查询
│   └── SystemSettingController.java      # 系统设置（public + admin）
│
├── service/                               # 业务逻辑层 (17 个)
│   ├── AuthService.java
│   ├── ProductService.java
│   ├── SeriesService.java
│   ├── MaterialService.java
│   ├── InstallationMethodService.java
│   ├── ProductCategoryService.java       # 产品类目字典
│   ├── ProductStyleService.java          # 风格系列字典
│   ├── SurfaceFinishService.java         # 表面处理字典
│   ├── DictLookupService.java            # 字典批量装载（供产品列表 / 详情复用）
│   ├── OssCleanupService.java            # OSS 对象清理（删文件 / 回滚）
│   ├── CaseService.java
│   ├── NewsService.java
│   ├── ContactService.java
│   ├── FileService.java
│   ├── OperationLogService.java
│   ├── SystemSettingService.java
│   └── CustomUserDetailsService.java     # Spring Security loadUserByUsername
│
├── repository/                            # JPA Repository (27 个)
│   ├── CaseRepository.java
│   ├── CaseTranslationRepository.java
│   ├── ContactRepository.java
│   ├── FileRepository.java
│   ├── InstallationMethodRepository.java
│   ├── InstallationMethodTranslationRepository.java
│   ├── MaterialRepository.java
│   ├── MaterialTranslationRepository.java
│   ├── NewsRepository.java
│   ├── NewsTranslationRepository.java
│   ├── OperationLogRepository.java
│   ├── ProductCategoryRepository.java
│   ├── ProductCategoryTranslationRepository.java
│   ├── ProductFinishRepository.java
│   ├── ProductImageRepository.java
│   ├── ProductMaterialRepository.java
│   ├── ProductRepository.java
│   ├── ProductStyleRepository.java
│   ├── ProductStyleTranslationRepository.java
│   ├── ProductTranslationRepository.java
│   ├── ProductVariantRepository.java
│   ├── SeriesRepository.java
│   ├── SeriesTranslationRepository.java
│   ├── SurfaceFinishRepository.java
│   ├── SurfaceFinishTranslationRepository.java
│   ├── SystemSettingRepository.java
│   └── UserRepository.java
│
├── entity/                                # JPA 实体（28 个实体类；全量空库 29 张业务表，多出的 operation_logs_archive 无实体）
│   ├── User.java                         # 用户（email/password/name/phone/company/role/enabled）
│   ├── Product.java                      # 产品（companyCode/shtModel/material/series/category/style/status/needsReview/images）
│   ├── ProductTranslation.java           # 产品多语言译文（product_translations）
│   ├── Series.java                       # 系列字典
│   ├── SeriesTranslation.java            # 系列多语言译文（series_translations）
│   ├── Material.java                     # 材质字典（code/name）
│   ├── MaterialTranslation.java          # 材质多语言译文（material_translations）
│   ├── InstallationMethod.java           # 安装方式字典（code/name）
│   ├── InstallationMethodTranslation.java # 安装方式多语言译文（installation_method_translations）
│   ├── ProductCategory.java              # 产品类目字典（product_categories）
│   ├── ProductCategoryTranslation.java   # 类目多语言译文（product_category_translations）
│   ├── ProductStyle.java                 # 风格系列字典（product_styles）
│   ├── ProductStyleTranslation.java      # 风格系列多语言译文（product_styles_translations）
│   ├── SurfaceFinish.java                # 表面处理 / 颜色字典（surface_finishes）
│   ├── SurfaceFinishTranslation.java     # 表面处理多语言译文（surface_finish_translations）
│   ├── ProductVariant.java               # 产品规格变体（product_variants）
│   ├── ProductImage.java                 # 产品图片（product_images，V14 复活）
│   ├── ProductMaterial.java              # 产品 ↔ 材质 M2M（product_materials）
│   ├── ProductFinish.java                # 产品 ↔ 表面处理 M2M（product_finishes）
│   ├── CaseEntity.java                   # 案例
│   ├── CaseTranslation.java              # 案例多语言译文（case_translations）
│   ├── NewsEntity.java                   # 新闻
│   ├── NewsTranslation.java              # 新闻多语言译文（news_translations）
│   ├── Contact.java                      # 联系表单留言
│   ├── FileRecord.java                   # 文件上传记录
│   ├── OperationLog.java                 # 操作日志
│   └── SystemSetting.java                # 键值对设置
│
├── dto/
│   ├── request/                          # 请求 DTO（带 @Valid 校验）
│   │   ├── LoginRequest.java
│   │   ├── RegisterRequest.java
│   │   ├── ProductCreateRequest.java
│   │   ├── ProductUpdateRequest.java
│   │   ├── DictCreateRequest.java        # 系列/材质/安装方式通用
│   │   ├── DictUpdateRequest.java
│   │   ├── NewsRequest.java
│   │   ├── CaseRequest.java
│   │   ├── ContactCreateRequest.java
│   │   ├── ContactReplyRequest.java
│   │   ├── UserRoleRequest.java
│   │   ├── UserStatusRequest.java
│   │   └── SettingsUpdateRequest.java
│   └── response/                         # 响应 DTO
│       ├── ApiResponse.java              # 统一响应包装 success/message/data/code
│       ├── UserResponse.java
│       ├── LoginResponse.java            # accessToken + user
│       ├── ProductResponse.java
│       ├── DictResponse.java
│       ├── NewsResponse.java
│       ├── CaseResponse.java
│       ├── ContactResponse.java
│       ├── FileResponse.java
│       ├── BatchUploadResponse.java
│       ├── OperationLogResponse.java
│       └── SettingsResponse.java
│
├── exception/                             # 全局异常处理
│   ├── BusinessException.java            # 业务异常（带错误码 EMAIL_ALREADY_EXISTS...）
│   ├── ResourceNotFoundException.java    # 资源 404
│   ├── RateLimitException.java           # 登录限流
│   └── GlobalExceptionHandler.java       # @RestControllerAdvice → 统一 ApiResponse
│
└── util/
    ├── JwtUtils.java                     # JJWT 签发 / 解析 / 校验
    └── AliOssUtil.java                   # 阿里云 OSS 客户端封装
```

---

## 🧪 测试

项目已包含 JUnit 5 + MockMvc 单元测试。

> ⚠️ **当前规模：67 个测试类 / 526 个用例**（2026-10-04 实测，`./mvnw -B test` 全绿；见文末「后续计划」§P3 表的测试覆盖行）。
> 下面列出的是早期几个典型类，**不是完整清单**——完整清单请用 `find src/test -name '*Test.java'` 或看 `docs/handbook/后端模块详解.md` §5.11。

```bash
# 运行所有测试（构建统一走 Maven Wrapper）
./mvnw test

# 仅跑 Controller 测试
./mvnw test -Dtest=*ControllerTest

# 仅跑 Service 测试
./mvnw test -Dtest=*ServiceTest
```

**早期典型测试类（举例，非全部）：**
- `FileControllerTest`
- `InstallationMethodControllerTest`
- `MaterialControllerTest`
- `SeriesControllerTest`
- `FileServiceTest`

---

## 📝 日志

- **配置文件**：`src/main/resources/logback-spring.xml`
- **文件输出**：`logs/` 目录（相对项目根）
- **日志级别**：默认 INFO，可在 `application.yml` 中 `logging.level.*` 精确调整

---

## 🚀 部署

### 打包

```bash
mvn clean package -DskipTests
# 输出：target/klearvoy-backend-1.0.0.jar
```

### 生产环境建议

1. **JWT Secret**：必须使用 `openssl rand -hex 32` 之类生成强随机密钥，至少 32 字符
2. **Spring Profile**：`--spring.profiles.active=prod`
3. **HTTPS**：由 Nginx 提供 TLS 终止，后端服务内网 HTTP 即可
4. **CORS**：`WebConfig.java` 中限制允许的 Origin（不要 `*`）
5. **MySQL**：生产账号只授予必要权限（非 root），开启慢查询日志
6. **OSS**：使用 RAM 子账号 AK，仅授予 OSS Put/Get/Delete 指定 Bucket
7. **JVM 参数**：
   ```bash
   java -Xms512m -Xmx2g \
        -XX:+UseG1GC \
        -XX:+HeapDumpOnOutOfMemoryError \
        -jar target/klearvoy-backend-1.0.0.jar \
        --spring.profiles.active=prod
   ```
8. **Systemd 守护**：配置为 Linux 服务，`Restart=on-failure`

### Nginx 反代片段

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

---

## 🗺️ 后续计划（后端待办）

> 与 `docs/handbook/优化点.md`（前端跟踪表）互为索引：这里只记录**需要动后端**的事项，
> 每项都带"为什么现在没做"与"验收标准"，便于直接开工。

### P1 — 公开单条接口（CMS 详情页的前置）✅ 已完成（2026-09-18）

| 项 | 内容 |
|---|---|
| 端点 | `GET /api/public/news/{id}`、`GET /api/public/cases/{id}` |
| 契约 | 返回 `ApiResponse<NewsResponse>` / `ApiResponse<CaseResponse>`；**只返回 `status = PUBLISHED`**，草稿与不存在一律 404（不能借单条接口泄漏未发布内容）；`SecurityConfig` 里与列表接口同批 `permitAll` |
| 落地方式 | 「只看已发布」写进**派生查询名**（`NewsRepository#findByIdAndStatus` / `CaseRepository#findByIdAndStatus`），而不是 `findById` 取回来再由 service 判一次——后者会多出一条"忘了判"的路径，详情接口一旦漏判草稿正文就直接公开，而列表接口的过滤写在另一个查询里、**兜不住**详情 |
| ⚠️ 接线陷阱 | `SecurityConfig` 的公开读规则是**精确路径**（`"/api/public/news"`），**不覆盖**子路径，详情路径必须单独列出。漏登记的症状很隐蔽：匿名访客 401，而本地带 token 自测（或已登录的浏览器）完全正常，只在无痕窗口/线上暴露。这里用**单段通配 `*`** 而非 `**`：只放行 `/{id}` 这一层，将来若在该路径下加子资源会**默认拒绝**、要求显式登记 |
| 验收 | ① 已发布 id → 200 且字段与列表一致 ✅；② 草稿 id → 404 ✅；③ 未认证可访问（`permitAll`）✅；④ 单测覆盖"草稿不可见" ✅ |
| 验收怎么做的 | `PublicContentIntegrationTest`（真实容器 `RANDOM_PORT` + `TestRestTemplate`，**全程不带凭证**）新增 5 条：详情字段集合与列表**逐键比对**（换 DTO 导致少字段/多字段会红，只查 title 的断言看不出来）、草稿 → 404、不存在 → 404、非数字 id → 400（不是 500）、草稿与不存在**响应同形**（否则可用来枚举未发布清单）。`NewsServiceTest` / `CaseServiceTest` 各 +2 条，含 `verify(repository, never()).findById(anyLong())` 的反证——把"改成 findById 再手工判状态"这种写法直接判红 |
| 仍未做（前端） | `/news/<id>` 与 `/cases/<id>` 详情页（可分享、可收录）、`Article` JSON-LD、sitemap 增加动态条目；届时再决定"弹窗保留为快速预览"还是"列表直接跳详情页" |

### P2 — 需要业务决策后才好动

| 项 | 内容 | 卡在哪 |
|---|---|---|
| 限流的多实例语义 | `PublicRateLimitFilter` / `LoginRateLimiter` 是**进程内**计数，多实例部署时每个实例各算一份；且 `AuthService` 直接取 `X-Forwarded-For` 首值 | 取决于部署拓扑（单实例 vs 多实例）；多实例需换 Redis 计数 + Nginx 强制覆盖 XFF |
| 监控与版本 | `pom.xml` 无 actuator（无 health/metrics 指标面）；路由无 `/api/v1` 前缀 | 需确认是否有外部监控平台；`/api/public/health` 已是自建探活端点，可先接 Nginx 探活 |

> 本表此前有两行已随其他批次落地、**描述的是旧现状**，已移除（留一句以免有人照着旧描述再改一遍）：
> - **新闻/案例标题非空约束**：OP-15 已给 `NewsRequest` / `CaseRequest` 的 `title` 加上
>   `@NotBlank` + `@Size(max = 200)`，并有 `ContentRequestValidationTest` 守着（含 null / 纯空白 / 201 字三条）。
> - **新闻排序口径**：OP-14 已把 `NewsService.getPublished()` 改成
>   `sortOrder asc → publishedAt desc → createdAt desc`，与前台**显示**的字段对齐；旧的
>   `createdAt` 版派生方法已从 `NewsRepository` 删除，"退回旧口径"现在直接编译不过。

### P3 — 纯工程债

| 项 | 内容 |
|---|---|
| `ddl-auto` 切 `validate` | ✅ **已于 2026-10-05 实际切换完成**（现网 `JPA_DDL_AUTO=validate`，启动日志 `Successfully validated 22 migrations`）——执行记录与操作包合并见 `deliverables/gstack/Klearvoy-A5发版-现网V13V21与ddl-auto切换-2026-10-05.md`。**以下为原方案描述，保留作背景**：仓库侧默认值仍有意保持保守 `${JPA_DDL_AUTO:update}`（新 clone、CI、任何没配环境变量的环境都要能起来），代价是"忘了在服务器上设环境变量"会**静默**退回"Hibernate 可以改生产表结构"。为堵这个静默口加了启动自检 `DdlAutoProductionCheck`：**prod profile 下若 `spring.jpa.hibernate.ddl-auto` 不是 `validate` 就打一条 ERROR**（prod 下会同时进 `logs/klearvoy-backend-error.log`），把"忘了切"从静默变成可见；**只报错、不中断启动**（漏设一个环境变量不该把线上服务拒之门外，而"实体与库不一致"这种真正该 fail-fast 的错由 `validate` 自己负责）。该自检在切完之后**仍保留**，成为"有人把 `JPA_DDL_AUTO` 设回 `update`/`none`"的常驻守卫。⚠️ 切完之后**迁移脚本与实体必须严格对应**——每次新增 `V{n}__*.sql` 都应重跑一遍空库建全 + `validate`，否则漂移会在**下次部署启动时**才暴露；另注意 **`V8 ~ V11` 是破坏性迁移（`DROP COLUMN`）**，在已有数据的库上必须先备份（《部署手顺》§5.2）。⚠️ **2026-10-04 现状**（时点，不是当前天花板）：迁移当时到 **`V1 ~ V21`**（21 条）、业务表 **27 张**（`SHOW TABLES` 28 行）；文中"11 条 / 16 张 / v11"是 2026-09-22 那次 R5 的实测值，保留不改。**2026-10-31：仓库脚本已到 `V1 ~ V24`**（`V22` 增 `operation_logs_archive`，全量空库 **28** 张业务表 + 1 记账 = `SHOW TABLES` 29 行；`V24` 删索引并改外键，不新增表。**V25 未纳入**——这是 2026-10-31 当天的说法）。**2026-11-04：** 已入库的 `V25__add_contact_version.sql` 只给 `contacts` 加 `version`，不删列、不新增表。删 `products.material` / `image_path` / `image_paths` 的草稿仍在 `deliverables/db-migration-V22-V25/`，**不要执行、不要复制进 migration**（文件名里的 V25 已撞号）。`Product` 三个字段仍在。后续每次新增 `V{n}` 都应重跑一遍（用 `scripts/verify-migrations.sh` 一条命令）。 |
| 测试覆盖 | `test/java` 现为 **67 个类 / 526 用例**（2026-10-04 实测，`mvn -B test` 全绿），各 service 已有针对性用例（`ProductServiceTest` / `CaseServiceTest` / `NewsServiceTest` / `ContactServiceTest` / `MaterialServiceTest` / `SeriesServiceTest` 等），并有真实容器的接线测试（`PublicContentIntegrationTest` / `CorsPreflightIntegrationTest` / `RequestShapeIntegrationTest`）。（`SystemSettingService` 的针对性用例已补：`SystemSettingServiceTest`） |

---

## 📖 相关文档

- 项目总览：[根目录 README](../README.md)
- 前端文档：[klearvoy-web README](../klearvoy-web/README.md)
- 中文深度文档（`docs/handbook/`）：
  - [本地启动与测试手顺](../docs/handbook/本地启动与测试手顺.md)
  - [Flyway 现网核验与 ddl-auto 切换手顺](../docs/handbook/Flyway现网核验与ddl-auto切换手顺.md)（含接入前基线演练结论）
  - [Flyway 迁移脚本模板与规范](../docs/handbook/Flyway迁移脚本模板与规范.md)
  - [优化点跟踪表（OP-nn）](../docs/handbook/优化点.md)
  - [部署手顺](../docs/handbook/部署手顺.md)（唯一部署手册：Ubuntu 26.04 · 含表结构/防火墙/域名与 HTTPS）
- 架构与技术栈现状：[CODE_WIKI.md](../CODE_WIKI.md)（原《技术选型方案》《项目架构与启停手顺》已并入并删除）
- 评审报告：[优化审核报告](../deliverables/gstack/Klearvoy-项目优化审核报告-2026-09-08.md) · [架构评审总报告](../deliverables/gstack/Klearvoy-架构评审总报告-2026-09-23.md) · [优化点跟踪表](../docs/handbook/优化点.md)（唯一跟踪表；原《优化执行记录-第二轮》与五份分页清单已归档收拢为其中 §11）
