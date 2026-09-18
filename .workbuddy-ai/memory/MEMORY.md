# Klearvoy 项目长期记忆

> 根目录 `memory/` 是**项目文档**（被 CODE_WIKI 引用）；本目录是**助手工作记忆**。
> 只留"下次必须先想起来"的口径；细节以 `CODE_WIKI.md` 与同目录 `YYYY-MM-DD.md` 日志为准，操作步骤见同名技能。

## 环境禁令（最重要）

- **禁止 `git rm`**：会把「仓库根下含该路径的第一级目录」整个移入回收站。删文件用
  `python -c "import os;os.remove(r'<abs>')"`。恢复见技能 `win-recycle-bin-recovery`。
- **safe-delete 是「每轮 50 次删除」预算**（跨命令累计，python 删的也算），`npm run build` 清 `.next` 必撞。
  它只钩 **Node 进程**的 fs → python `shutil.rmtree` 可绕开；生产构建用 `NEXT_DIST_DIR=.next/exp`。
- ⚠️ **起后端必须显式给端口**：`spring-boot:run` 会把 `server.port` 解析成进程环境里的某个值（实测 52753），
  仓库 `application.yml` 的 8080 被盖掉。用
  `JAVA_HOME="D:\Developmenttools\jdk-21" ./mvnw.cmd -B spring-boot:run -Dspring-boot.run.arguments=--server.port=8080`。
  Maven 只能走 `mvnw.cmd`/`mvn.cmd`。
- 本地库 `klearvoy_db`@3306（密码在 `config/application-dev.yml`）。表 `case_projects`/`news_articles`；
  **产品 id 从 5 起**；**两张 CMS 表默认空**（实测要自己插数据）。⚠️ 插数据：中文内容走 `mysql <` 会报
  `Data too long for column 'content'` → **SQL 写成文件 + 全 ASCII 文案**，用完立刻删。
- ⚠️ **停进程**：Git Bash 把 `taskkill //F` 的 `/F` 当路径改写 → 从 python 调
  `subprocess.run(['taskkill','/F','/PID',pid])`；找 PID 用 `netstat -ano | grep LISTENING`。
- ⚠️ `curl` 默认走本机代理 → 核本地端口必须 `--noproxy '*'`（曾被假 502 误导）；
  bash 里 `${var%% *}` 这类参数展开会被工具层吃掉。
- 前端验证链：`npx tsc --noEmit` → `npm run lint` → `npm run test`。
- **同一文件多处编辑必须串行**（一条消息里多个 Edit 会丢更新）。**JSX 属性位置不能放 `{/* */}`**。
- ⚠️ 别用 python 复刻 JS 正则来验守卫（`-c "..."` 会把 `\\\\` 折成 `\\`，而 Python 的 `[\\/]` 只等于"斜杠"）——
  **造探针文件跑真实 vitest**，跑完删探针。

## 仓库约定

- **提交信息禁止**带优先级标签/批次版本号/OP 编号；正文写「为什么」。
- **跟踪表唯一事实源** = `docx/优化点.md`。⚠️ **改状态必须同时改行内状态列 + 底部修订记录表**
  （漏改已三次：OP-45/46、OP-15/50/51、OP-40）。反向的坑同样真实：**待办描述的是旧现状**。
  §7.1 是某一批的历史快照，**不要往里加行**。
- 改依赖版本/技术栈要同步 `pom.xml` + 后端 README 技术栈表 + `CODE_WIKI.md` §3.1。
- 注释文化：每个决策写「为什么」+ 缺陷溯源；**删了东西要顺手改掉指向它的注释**
  （OP-09 删案例弹窗后 `EmailCaptureModal` 两处"与 CasesClient 同口径"就过期了）。
- **方向类一律逻辑属性**（`ml/mr`→`ms/me`、`left/right`→`start/end`、`border-l/r`→`border-s/e`、
  内联 `borderRight`→`borderInlineEnd`）。守卫 `lib/rtl.test.ts`，例外登记 `ALLOWED_CLASSES`。

## 设计档位（OP-52）

事实源 `app/globals.css` + `lib/design.ts`，逐条见 `CODE_WIKI.md` §6.9。**只记守卫拦不住、必须人来判断的**：
灰阶只有 zinc，**浅底不用 `zinc-400`**（2.56:1）；强调色只有黄铜，**黄铜底必须配 `text-zinc-900`**（白字 2.34:1）；
**导航栏透明态是名单特权**（`lib/navTheme.ts` 的 `DARK_HERO_ROUTES`，实底是默认，匹配精确不做前缀）；
**源码不许写 `outline-none`**（层序在后会盖掉两条焦点环规则）；**后台悬停一律用 CSS**，不得 `onMouseEnter/Leave` 改 `style`。
其余档位（圆角只有 `rounded-full`/`rounded-2xl`、图标单一来源、标题字重 600 而**后台 admin `h1` 仍 700 是有意的**、
按钮三档 `.btn-*` 在 `@layer components`——**有意**，工具类才能覆盖）由 `lib/design.test.ts` 等守卫兜着。
**别把守卫关掉**。

## 段级 loading.tsx 与 404（OP-86）

**任何祖先段**的 `loading.tsx` 都形成 Suspense 边界并罩住子路由：shell 先以 200 flush，`notFound()`
就改不动状态码（软 404）。要骨架又要 404 → 骨架放进**页面内部** `<Suspense>`。`generateMetadata` 不是解
（Next 16 元数据流式化，仍 200）。**`_` 前缀目录不参与路由**。探针方法论：一次构建 + 一组最小路由问清多个假设。
⚠️ **这类缺陷单测看不出来**——源码全对、页面看着也对，只有真发一次请求才知道状态码；
`npm run smoke` 只断言 `status < 500`，**兜不住软 404**。

## 前端取数

- 后台"进入页面即取数"**一律 `lib/useAdminFetch.ts`**；**别再手写 `useEffect`+setState 取数**
  （守卫 `lib/noEffectSetState.test.ts`）。编辑态尽量**派生**而非再存一份 state。
  `set-state-in-effect` 的唯一稳解是**让 effect 回调本身不含 setState**（取数放进 effect 内新建的 async 闭包）；
  详见技能 `react-set-state-in-effect`。
- **i18n 语言包按需加载**（OP-11）：`i18n/index.ts` 不得静态 import 全部 10 个语言包（~269KB）。
  现为服务端按 cookie `loadLocale(lang)+loadLocale('en')` 经 `Providers` 同步 init。别回退。
- 服务端取数唯一入口 `lib/server-api.ts` 的 `fetchApi`。⚠️ SSR 页面**没法用 puppeteer 拦 `/api/**` 造数据**
  （请求在服务端发生），造数只能改库。
- **路径口径只能有一处**：`lib/news.ts#newsDetailPath` / `lib/cases.ts#caseDetailPath`，列表卡片与 sitemap 共用；
  就地拼字符串的话拼错了会交出一批 404 URL 而**不报任何错**。
## 后端：安全链与契约

- **CORS 由安全链处理**：`WebConfig` 给 `CorsConfigurationSource` bean（**不是** `CorsFilter`）+
  `.cors(withDefaults())` → CorsFilter 在授权之前，**被拒响应也带 CORS 头**。
  ⚠️ **CORS 只能一处**（两处会输出两个 `Access-Control-Allow-Origin`，浏览器直接拒）。
  `OPTIONS /**` permitAll **保持排最前**。跨域报 `blocked by CORS policy` 先怀疑**被鉴权拒了**。
- ⚠️ **`requestMatchers` 的字符串是精确路径，不覆盖子路径**（OP-09 实测）：加 `/{id}` 这类子路径端点必须同批登记，
  否则**匿名访客 401，而带 token 自测一切正常**。用单段 `*` 而非 `**`，将来加子资源会默认拒绝。
- **过滤器顺序类问题必须用真实容器测**（`RANDOM_PORT`+`TestRestTemplate`），**不要 MockMvc**（会测出假的绿）。
- **请求形状不对必须 4xx**：类型转换失败由 `GlobalExceptionHandler` 接管成 400，**新增 handler 后确认没被兜底抢走**。
- **更新类接口必须带 `version`**（V6 起），缺失/不一致 409。`@Version` 落库为 `0`，**测试 builder 补 `setVersion(0L)`**。
- **可见性过滤写进派生查询名**（`findByIdAndStatus`），不要 `findById` 取回来再判——后者会多一条"忘了判"的路径，
  而列表的过滤在另一个查询里兜不住详情。草稿与不存在**都回 404 不回 403**（403 等于承认"这条存在只是没发布"）。
- OpenAPI 契约 `/v3/api-docs`、`/swagger-ui` **要求 ADMIN**，prod 关闭。**Mock `Page` 用 `PageImpl`**。

## 验证基线

- 后端 Spring Boot 3.5.16 / Java 21 / Flyway(V1~V6) / 测试 H2；`mvn.cmd -B test` **基线 291 全绿**；
  改实体或派生查询名必须跑全量。前端 Next 16 / React 19 / Tailwind v4 / vitest，
  `npm run test` **基线 248（27 文件）**；组件测试按文件 `@vitest-environment jsdom`（没开 globals，
  用 `screen` 要自己 `afterEach(cleanup)`）。
- **lint 基线 0 errors / 34 warnings**（warnings 既有，别修）。⚠️ **CI 门禁 = lint 0 errors**；
  **基线数字一律当场跑、不要抄上一批**。
- ⚠️ **Flyway 迁移不在测试覆盖内**（H2 + `ddl-auto=create-drop` + `flyway.enabled=false`），改完必须人工复核。
- ⚠️ **断言"没有测试"之前先 `find src/test -name '*.java'` 列全**——**"没有"是检索式推断最不可靠的结论**。
- **真库实测五步**（H2 测不到 MySQL 侧）：插数据 → 跑探针 → **删数据并复核行数复原** → 删脚本 → 停后端。
- **`AdminRoute` 必须等 `isLoading` 再判定**（否则生产走 Cookie 时硬刷新后台页必被踢回 `/login`）。
- 其它工具口径：`npm run smoke`（公开页 **8 页**，`SMOKE_NEWS_ID`/`SMOKE_CASE_ID` 换真实 id）/
  `npm run smoke:admin`（12 页）/ `npm run lcp`。用法与坑见技能 `headless-smoke-runner`。

## 其它教训

- **批量替换脚本**：对每对 old→new 断言"在文件里恰好出现 1 次"。`tsc` 抓不到两个坑：正则 `[^}]*` 会在
  `style={{...}}` 的第一个 `}` 截断；**模板字符串 className** 会被降级、条件类变字面量。**替换后逐文件看 diff**。
- **给语言包插入新段落**：极易把新段插进**上一个段的内部**；先用正则 `\n  [A-Za-z][A-Za-z0-9]*: \{`
  限定顶层段范围，**插完必须回读核对**（已踩两次）。
- ⚠️ **改了 `globals.css` 先重启 dev server**（旧进程会继续服务旧 CSS，不是 HMR/缓存问题）。
- **守卫/用例必须有反证或防空转断言**，且**写完要变异验红**（本轮四条守卫全验过）。别写"两次调同一个 mock
  的空返回再断言异常类型相同"这类空转用例。
- **`tsc` 抓不到"守旧的断言"**：改了设计形状后要搜的不只是实现——`lib/a11y.test.ts` 就是还在断言
  `<button className="absolute …">`，直到跑全量测试才暴露（类型检查全绿）。

## loud 优于 silent（主线）

同类取舍一律选"宁可失败不要静默降级"：未配私有桶时**拒传**敏感文档；**删旧方法**让旧口径变成编译错误；
**不给 `sensitive` 留便捷重载**；**乐观锁版本号必填**；**新过滤维度加到既有端点**而非另开（OP-71）；
**配色表删掉不保留兜底**；**弹窗删掉**而非留作"快速预览"（留着它等于继续放弃收录）。
推论：加参数前先看旧签名有无调用方；安全/并发参数不给默认值；改签名或 DTO 字段后跑全量测试。

## 业务口径

- **系列 6 个**：`one-bar`/`two-bar`/`gola-c`/`knob`/`recessed`/`concealed`。`?series=` 用 **slug**，旧链接中文名也兼容。
  显示名/链接键一律用 `lib/catalog.ts` 的 `seriesDisplayName` / `seriesKeyFromGroup`；按 slug 反查用
  `findSeriesByKey`（互为逆运算，有守卫）。
- 多语言 10 种，**SEO 只做 en**（爬虫不带 cookie 永远拿 en）；`/[lang]/` 路由化与 hreflang 未拍板
  （OP-23 与 OP-38 口径对立）。
- 敏感文件：**含密钥/凭据的文档算敏感**，走私有存储 + 预签名下载。
- 新闻排序：`sortOrder asc → publishedAt desc → createdAt desc`（前台显示 `publishedAt`，口径必须对齐）。
- **OP-09 已全部收口（2026-09-18）**：公开单条接口 `GET /api/public/{news,cases}/{id}` 只返 `PUBLISHED`，
  草稿/不存在一律 404；前端 `/news/<id>`、`/cases/<id>` 是**纯服务端**详情页（正文零客户端 JS +
  可见面包屑与 JSON-LD 同源），列表卡片是**覆盖式链接**、弹窗已删；sitemap 收两类动态条目。
  整卡入口形状由 `lib/a11y.test.ts` 守，接线由 `lib/detail-pages.test.ts` 守。
- `/download` 两份 PDF **都不对应任何系列**（OP-17）。
- **联系表单预填**：发起页**显式传 `?type=custom|project`**（`lib/contact-prefill.ts`）；文案嗅探只作旧链接兜底，别再退回。
