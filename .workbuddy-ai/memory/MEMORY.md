# Klearvoy 项目长期记忆

> 与根目录 `memory/` 的区别：根目录 `memory/` 是**项目文档**（服务器环境等参考资料，被 CODE_WIKI 引用）；
> 本目录 `.workbuddy-ai/memory/` 是**助手工作记忆**（日志 + 约定）。两者不要互相搬移。

## ⚠️ 环境禁令（最重要）

**禁止使用 `git rm`。** 本环境下 `git rm <path>` 会把「仓库根下、包含该路径的第一级目录」整个移入回收站
（例：`git rm klearvoy-web/components/JsonLd.tsx` 会同时搬走 `components/` 与 `klearvoy-web/`）。
已用最小复现确认；普通 `rm <单个文件>` 不级联。

删文件用：① `python -c "import os; os.remove(r'<abs>')"`；② `git rm --cached` 只动索引。
恢复流程见技能 `win-recycle-bin-recovery`。

**其它环境坑**：
- `npm run build` 跑不通（Next 清理 `.next` 时撞 safe-delete 批量删除配额，报 `SAFE_DELETE_BULK_CONFIRM_REQUIRED`）。
  前端验证用 `npx tsc --noEmit` → `npm run lint` → `npm run test`。
- `backup/*` 分支引用会被环境清除（reflog 仍在，可 `git update-ref` 恢复）。
- Maven：`mvn`（bash 脚本）会找不到 Launcher，**用 `mvn.cmd`**：
  `/c/Users/Praspera/.m2/wrapper/dists/apache-maven-3.9.9-bin/33b4b2b4/apache-maven-3.9.9/bin/mvn.cmd -B test`。

## 仓库约定

- **提交信息禁止**带优先级标签（P0/P1/P2）、批次/版本号（"第三批"、v2.4）、条目编号（OP-nn）。
  正文用「为什么」而不是「改了什么」。
- 跟踪表是唯一事实源：`docx/优化点.md`（条目编号 OP-nn + 状态 + 证据）。
  `docx/未完成任务清单-2026-09-15.md` 是它的只读快照视图，**状态变更只改跟踪表**，快照同步跟进。
- ⚠️ **改条目状态时必须同时改两处**：`docx/优化点.md` 里的**行内状态列**与**底部修订记录表**。
  这个漏改已发生两次（v2.4 记了 OP-45/46 落地但行内仍是"待做"；v2.6 记了 OP-15/50/51 但行内未改），
  两次都是靠后一批人工核对才发现的。写完修订记录后，回滚一眼对应行的状态列。
- 同理，**改了依赖版本/技术栈要同步三处**：`pom.xml`、`klearvoy-backend/README.md` 技术栈表、
  `CODE_WIKI.md` §3.1。OP-41 升级 Boot 3.2.0→3.5.16 时漏了后两处，留了两版漂移。
- 代码注释文化：几乎每个决策都写「为什么」+ 缺陷溯源（含已修缺陷编号）。改动时保持这个习惯。
- 前端设计语言：zinc 单色 + 黄铜（brass）刻线 eyebrow；刻意避开 AI 三栏卡片。**设计类改动（配色/圆角/字重/
  徽章配色）属于需用户拍板的范畴**（跟踪表 §10-9），不要自行决定审美。
- **方向类一律用逻辑属性**（不是审美，是正确性，可直接改）：`ml/mr`→`ms/me`、`pl/pr`→`ps/pe`、
  `left/right`→`start/end`、`text-left/right`→`text-start/end`、`border-l/r`→`border-s/e`，
  内联样式 `borderRight`→`borderInlineEnd`。`ar`/`he` 是真 RTL 且翻译已就绪，**物理类只在 RTL 下
  错位、LTR 下看不出来**。守卫在 `klearvoy-web/lib/rtl.test.ts`，例外要在 `ALLOWED_CLASSES` 登记，
  别关测试。例外只有 `ProductForm` 的 `left-1/2 -translate-x-1/2` 物理居中。

## loud 优于 silent（本项目反复出现的一条主线）

同一个取舍在本项目出现过四次，四次都选了"宁可失败也不要静默降级"：

1. **未配置私有桶时拒绝上传**敏感文档，不降级到公共桶（OP-48 后半）。
2. **删掉旧方法而不是保留**（`NewsRepository` 退回旧排序口径从此是编译错误，D10）。
3. **不给带 `sensitive` 的方法留"便捷重载"**：少参重载只能把安全属性默认成 false，而且会让
   Mockito 桩在加参数时**既不匹配也不报编译错**。只留单一签名 → 同类漂移直接编译不过。
4. **乐观锁版本号取"必填"**：可选会让"忘了传"静默退化成"没有并发保护"。
5. **新过滤维度加到既有端点而非另开端点**（OP-71）：`/api/products?seriesId=` 走的是 `queryProducts`
   里已有的 `SORTABLE_FIELDS` 白名单 + `QueryGuard` + `stripInternal`——另开端点等于把这套约束
   再抄一遍，抄一遍就会漂移（改了白名单忘了同步另一个端点）。**凡是能复用既有收敛路径的，一律复用**。

**推论（改代码时按这个来）**：
- 给方法加参数时，**先看旧签名还有没有调用方**；没有就删掉旧签名，别加重载。
- 安全/并发类参数**不给默认值**；缺失就报错。
- 改了方法签名或 DTO 字段后**必须跑全量测试**——Mockito 桩失配与必填字段缺失都只在运行期暴露。


## 技术栈与验证

- 后端：Spring Boot 3.5.16 / Java 21 / Flyway（`db/migration/V1~V6`，当前 6 个迁移）/ H2 用于测试。
- 前端：Next 16 App Router / React 19 / Tailwind v4 / vitest（`lib/` 层单测）。
- 后端测试：`java -classpath ... Launcher -B test`（命令见当日日志）；改实体或派生查询名后**必须跑全量**
  （`@SpringBootTest` 会校验派生查询能否解析）。当前基线 **244 用例全绿**。
- 前端测试：`npm run test`（vitest），基线 **119 用例**。组件测试用 jsdom 环境（按文件 `@vitest-environment jsdom`）。
- **验证 Tailwind 类是否真的生成**：不要凭印象。临时目录里放 `input.css`
  （`@import "tailwindcss" source(none);` + 若干 `@source inline("类名");`），用
  `@tailwindcss/postcss` + postcss 跑一遍看输出 CSS。用它确认过：`-start-4`/`-ms-1`/
  `-start-[9999px]` 会生成；`rounded-l/r`、`border-l/r`、`text-left` **仍是物理属性**。
- ⚠️ **Flyway 迁移不在测试覆盖范围内**：测试是 H2 + `ddl-auto=create-drop` + `flyway.enabled=false`，
  迁移 SQL 只经过人工审查（`AFTER` 等 MySQL 语法 H2 也不支持，无法干跑）。**改迁移后必须人工复核**，
  并在快照的部署注意事项里标出来。
- **前端无头冒烟 runner（D4 / OP-13）**：`klearvoy-web/scripts/smoke.mjs`（`npm run smoke`），
  用 `puppeteer-core` 连本机已装 Chrome（**不打包浏览器、零下载**，devDependency）。
  覆盖 6 个关键页的"渲染不崩"断言：手动连已有 server（`SMOKE_BASE_URL`，默认 localhost:3000）或
  `SMOKE_START_DEV=1` 自动起 `next dev -p 3210` 闭环、`SMOKE_CHROME` 指定浏览器。
  **错误分级口径**：后端未起造成的 `fetch failed`/`ERR_CONNECTION_REFUSED` 是网络噪声（⚠ 警告不判失败），
  `pageerror` 与真实 `console.error` 才判失败（!）——后端缺席也能验证页面不崩。与后端 244 用例（数据层）互补，不进 vitest。
- **i18n 语言包按需加载（D7 / OP-11）**：`i18n/index.ts` **不得**静态 import 全部 10 个语言包（会让 ~269KB 全打进首屏、且非 en 用户首屏闪英文）。
  现改为服务端（`app/layout.tsx`）按 cookie `loadLocale(lang)+loadLocale('en')` 取「当前语言+en」，经 `Providers` 的 `resources` props 交给 `ensureI18n(resources, lng)` **同步初始化**——首屏即正确语言、无闪烁。
  切换语言时 `LanguageSwitcher` 才 `loadLocale`+`addResourceBundle`；`i18n/loadLocale.ts` 用动态 import（每包独立 lazy chunk）。
  **别回退成静态全量 import**。改了 i18n 初始化路径后必须跑 `npm run smoke` + 一次 `language=zh` cookie 的 SSR 渲染验证（确认 `html.lang` 与目标语言一致、首屏见目标语言文案）。

## 接口契约（易踩）

- **更新类接口要求请求体带 `version`**（产品/新闻/案例/系列/材质/安装方式，V6 起）：值为读取时响应里的
  版本号，缺失或不一致一律 **409**。前后端必须同批上线。
- `@Version` 是 `Long`：Hibernate 落库后为 `0`，测试里手搓的实体是 `null` —— **测试 builder 要补
  `setVersion(0L)`**，否则会与客户端的 `0` 判成不一致。
- **OpenAPI 契约**（OP-59）：`/v3/api-docs`（JSON）+ `/swagger-ui/index.html`（UI），
  两者都**要求 ADMIN**；prod profile 下由 `application-prod.yml` **整体关闭**（访问得 404）。
  两层独立，别只靠一层。要临时打开用 `SPRINGDOC_API_DOCS_ENABLED=true`。
  前端类型生成（`openapi-typescript`）**有意未装**，见 OP-77。
- **Mock `Page` 用 `PageImpl`，别用裸 `Mockito.mock(Page.class)`**：service 经常 `.map(...)` 链式调用，
  裸 mock 的 `.map` 默认返回 null，断言拿到 null 而非 stubbed 的 Page。
  `new PageImpl<>(emptyList(), pageable, 0)` 的 map 会返回新空 Page，链路完整。


## 业务口径

- 多语言：10 种语言，**SEO 只做 en**（爬虫不带 cookie 永远拿到 en）；`/[lang]/` 路由化与 hreflang 未拍板（OP-38）。
- 敏感文件口径：**含密钥/凭据的文档算敏感**，走私有存储 + 预签名下载（用户 2026-09-15 确认）。
- 新闻前台排序：`sortOrder asc → publishedAt desc → createdAt desc`（页面显示 publishedAt，不要退回 createdAt）。
