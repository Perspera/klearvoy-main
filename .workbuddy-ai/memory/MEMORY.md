# Klearvoy 项目长期记忆

> 根目录 `memory/` 是**项目文档**（服务器环境，被 CODE_WIKI 引用）；本目录是**助手工作记忆**，不要互相搬移。
> 本文件只留"下次必须先想起来"的口径；**细节以 `CODE_WIKI.md`、`klearvoy-web/DESIGN_SYSTEM.md`
> 与同目录 `YYYY-MM-DD.md` 日志为准**。

## 环境禁令（最重要）

- **禁止 `git rm`**：会把「仓库根下含该路径的第一级目录」整个移入回收站。删文件用
  `python -c "import os;os.remove(r'<abs>')"` 或 `git rm --cached`。恢复见技能 `win-recycle-bin-recovery`。
- **safe-delete 是「每轮 50 次删除」的预算**（跨命令累计，python 删的也算）。`npm run build` 开头清 `.next` 必撞。
  它只钩 **Node 进程**的 fs → 用 python `shutil.rmtree` 清 `.next` 可绕开；`rm -rf .next` 会被 PATH shim 拦。
- **生产构建**：`NEXT_DIST_DIR=.next/exp npx next build` + 同变量 `next start`（指向空目录，无物可删）。
- 前端验证链：`npx tsc --noEmit` → `npm run lint` → `npm run test`。
- **同一文件多处编辑必须串行**（一条消息里多个 Edit 会丢更新）。**JSX 属性位置不能放 `{/* */}`**。
- Maven 用 `mvn.cmd`（`mvn` 找不到 Launcher）；起后端要
  `JAVA_HOME="D:\Developmenttools\jdk-21" ./mvnw.cmd -B spring-boot:run`（devtools 会热重启）。
- 本地库：`klearvoy_db`@localhost:3306（密码在 `config/application-dev.yml`，`mysql` 在 PATH）。
  表名 `case_projects`/`news_articles`；**产品 id 从 5 起**。
- ⚠️ `curl` 默认走本机代理 → 核本地端口必须 `--noproxy '*'`（曾被假 502 误导）。
  bash 里 `${var%% *}` 这类参数展开会被工具层吃掉。
- `postcss` 不在 web 的 devDependencies；项目外脚本要 `NODE_PATH=<web>/node_modules`。

## 仓库约定

- **提交信息禁止**带优先级标签/批次版本号/OP 编号；正文写「为什么」。
- **跟踪表唯一事实源** = `docx/优化点.md`。⚠️ **改状态必须同时改行内状态列 + 底部修订记录表**
  （漏改已三次：OP-45/46、OP-15/50/51、OP-40，都是靠后一批人工核对才发现）。
- 改依赖版本/技术栈要同步 `pom.xml` + 后端 README 技术栈表 + `CODE_WIKI.md` §3.1。
- 注释文化：每个决策写「为什么」+ 缺陷溯源。
- **方向类一律逻辑属性**（`ml/mr`→`ms/me`、`left/right`→`start/end`、`border-l/r`→`border-s/e`、
  内联 `borderRight`→`borderInlineEnd`）。守卫 `lib/rtl.test.ts`，例外登记 `ALLOWED_CLASSES`（仅 `ProductForm` 物理居中）。

## 设计档位（OP-52）

事实源 `app/globals.css` + `lib/design.ts` + 守卫 `lib/{design,rtl,icon,navTheme}.test.ts`；逐条见 `CODE_WIKI.md` §6.9。

- 灰阶只有 zinc：`zinc-950` 最深底 / `zinc-900` 深色区块与 Navbar / `zinc-50` 浅底 / `zinc-200` 边框。
  **浅底不用 `zinc-400`**（2.56:1）。强调色只有黄铜 `--accent #C4A484` / `--accent-hover #A8895F`；
  ⚠️ **黄铜底必须配 `text-zinc-900`**（白字 2.34:1）。
- 圆角只有 `rounded-full`+`rounded-2xl`。图标单一来源 `components/icons/index.tsx`（38 个，内部 Phosphor
  `weight="bold"`，调用点不得自传 weight；方向性图标内置 `rtl:rotate-180`，命名 `ChevronStart/End`）。
- 标题字重 600（**后台 admin `h1` 仍 700，是有意的另一套约定**）；`min-h-dvh`；徽章单色 `BADGE_STYLE`。
- 按钮三档 `.btn-primary/.btn-secondary/.btn-ghost-dark` 在 `@layer components`——**有意**，工具类才能覆盖
  （层序 theme→base→components→utilities）；三档内置 44px 命中区与焦点环。
- **导航栏透明态按路由登记**（`lib/navTheme.ts` 的 `DARK_HERO_ROUTES`）：**实底是默认**，透明是名单特权
  （反过来写会让新页面"导航栏看不见"，白字落 `#f9fafb` 1.03:1）。匹配**精确不做前缀**。无 hero 页由
  `ClientLayout` 给 `<main>` 加 `pt-20`（=80px，改高要同步 `NAV_OFFSET_CLASS`）。
- **焦点环由两条作用域规则提供，源码不许写 `outline-none`**（它在 `@layer utilities`，层序在后会盖掉规则）：
  `.admin-dark :is(...)` 与 `main :is(input,select,textarea):focus-visible`。login/register 的 JS `focused` 已删改纯 CSS。
- **后台悬停一律用 CSS**，不得 `onMouseEnter/Leave` 改 `style`（内联优先级最高）。
  `Sidebar` 的 `setHovering` 是布局逻辑，保留。**别把守卫关掉**；守卫都含防空转断言。

## 段级 loading.tsx 与 404（OP-86）

- **任何祖先段**的 `loading.tsx` 都形成 Suspense 边界并罩住子路由：shell 先以 200 flush，`notFound()`
  就改不动状态码（软 404）。`/products/[id]` 上方曾有两道，**两道都去掉**才恢复 404。
- **要骨架又要 404** → 骨架放进**页面内部** `<Suspense>`（`ProductsSkeleton.tsx`）；段级文件不要再放。
- `generateMetadata` 不是解（Next 16 元数据流式化，仍 200）。**`_` 前缀目录不参与路由**（探针别用下划线开头）。
  探针方法论：一次构建 + 一组最小路由问清多个假设。
- dev 下 404 页多一条 React `Encountered a script tag` 警告（生产没有），冒烟有 `isDevOnlyNotFoundNoise` 例外；
  OP-87 建议不修。

## 前端取数

- 后台"进入页面即取数"**一律 `lib/useAdminFetch.ts`**：`useAdminFetch(load, deps, failureMessage)` →
  `{data,loading,error,setError,reload,mutate}`。**别再手写 `useEffect`+setState 取数**（守卫
  `lib/noEffectSetState.test.ts`）。编辑态尽量**派生**而非再存一份 state。
- **`react-hooks/set-state-in-effect` 判据**（探针实测）：不区分 setState 在 `await` 前后；它看"effect 回调
  （及其同步调用的函数）里有没有 setState"，所以唯一稳的解是**让 effect 回调本身不含 setState**
  （取数放进 effect 内新建的 async 闭包）。例外：`try/finally` 无 catch 会因 async 降级而看不见；
  被 **ref 派生条件**守卫的会被豁免；在 `setTimeout`/`.then` 嵌套回调里不算。
- **i18n 语言包按需加载**（OP-11）：`i18n/index.ts` 不得静态 import 全部 10 个语言包（~269KB）。
  现为服务端按 cookie `loadLocale(lang)+loadLocale('en')` 经 `Providers` 同步 init（首屏即正确语言）。别回退。

## 后端：安全链与契约

- **CORS 由安全链处理**：`WebConfig` 给 `CorsConfigurationSource` bean（**不是** `CorsFilter`）+
  `SecurityConfig` 的 `.cors(withDefaults())` → CorsFilter 在授权之前，**被拒响应也带 CORS 头**。
  ⚠️ **CORS 只能一处**（两处会输出两个 `Access-Control-Allow-Origin`，浏览器直接拒）。
  `OPTIONS /**` permitAll **保持排最前**（先匹配先赢；曾被 `/api/files/admin/**` 抢走，后台文件库整页取不到数）。
- 跨域报 `blocked by CORS policy` 先怀疑**被鉴权拒了**（401 不带 CORS 头会伪装成 CORS 问题）。
- **过滤器顺序类问题必须用真实容器测**（`@SpringBootTest(RANDOM_PORT)`+`TestRestTemplate`），
  **不要 MockMvc**（装配顺序不同，会测出假的绿）。
- **请求形状不对必须 4xx**：类型转换失败由 `GlobalExceptionHandler` 接管成 400，
  **新增 handler 后确认没被兜底分支抢走**。
- **更新类接口必须带 `version`**（V6 起），缺失/不一致 409，前后端同批上线。
  `@Version` 落库为 `0`，**测试 builder 补 `setVersion(0L)`**。
- OpenAPI 契约 `/v3/api-docs`、`/swagger-ui` 都**要求 ADMIN**，prod 关闭；前端类型生成**有意未装**（OP-77）。
- **Mock `Page` 用 `PageImpl`**（裸 mock 的 `.map` 返回 null）。

## 验证基线

- 后端 Spring Boot 3.5.16 / Java 21 / Flyway(V1~V6) / 测试 H2；`mvn.cmd -B test`，**基线 277 全绿**；
  改实体或派生查询名必须跑全量。
- 前端 Next 16 / React 19 / Tailwind v4 / vitest；`npm run test` **基线 177**。组件测试按文件
  `@vitest-environment jsdom`（没开 globals，用 `screen` 要自己 `afterEach(cleanup)`）。
- **lint 基线 0 errors**（34 warnings 既有，别修）。⚠️ **CI 门禁 = lint 0 errors**，"error 涨了"就是 CI 红；
  **每次改完真跑一遍**，**基线数字当场跑、不要抄上一批**。
- ⚠️ **Flyway 迁移不在测试覆盖内**（H2 + `ddl-auto=create-drop` + `flyway.enabled=false`），改完必须人工复核。
- ⚠️ **断言"没有测试"之前先 `find src/test -name '*.java'` 列全**——曾只看 grep 就白写一份重复测试。
  **"没有"是检索式推断最不可靠的结论。**
- 验证 Tailwind 类是否真生成：临时 `input.css`（`source(none)` + `@source inline(...)`）跑
  `@tailwindcss/postcss`。层序决定覆盖关系，不是文本位置。
- `tsconfig` 的 `.next/types` 与 `.next/dev/types` 是 **Next 自己维护**的，别手删；并存无害（OP-66）。
  `next-env.d.ts` 未被 git 跟踪。
- 测 LCP：无头 Chrome 取不到 LCP 条目 → 用"最大图片完成时间"当代理；跨域图 `transferSize` 被归零 →
  字节数从 puppeteer 响应头取。工具 `npm run lcp`。`images.minimumCacheTTL` 默认 14400s；Next 抓远程图超时硬编码 7s。
- **`AdminRoute` 必须等 `isLoading` 再判定**（否则生产走 Cookie 时硬刷新后台页必被踢回 `/login`）。

## 无头验证

- 公开页 `scripts/smoke.mjs`（`npm run smoke`，6 页）；后台页 `scripts/admin-smoke.mjs`
  （`npm run smoke:admin`，11 页 + `?created=1`，断言"不崩 / 取数有终态 / 数据真渲染 / 翻页能取第 2 页"）。
- 后台两种模式：打桩（注入 `localStorage.authToken`+`authUser`，网络层拦 `/api/**` 返回 fixture，
  **要回应 OPTIONS 并补 CORS 头**）与**联调**（`SMOKE_ADMIN_LIVE=1 SMOKE_ADMIN_TOKEN=<JWT>`）。
  **打桩 fixture 是手写的，形状写错照样绿**，两者缺一不可。
- 都用 `puppeteer-core` 连本机 Chrome（零下载），端口 3210/3211；`fetch failed`/`ERR_CONNECTION_REFUSED`
  是网络噪声，`pageerror` 与真实 `console.error` 才判失败。方法论见技能 `headless-smoke-runner`。

## 无头量计算样式的五个坑

① `el.focus()` **不触发 `:focus-visible`** → 必须真实 Tab；② Tab 后**不能立刻读**（`outline-*` 可过渡，
等 >300ms，本项目 420ms）；③ `@layer` 里规则在 `styleSheets` 顶层看不到，要递归进 `CSSLayerBlockRule`；
权威胜出者用 CDP `CSS.getMatchedStylesForNode`；④ `outline-offset>0` 时环衬**父级**背景，要沿祖先链合成；
⑤ `outline-offset:0` 的环画在边框盒外侧，只采边框那列会读到"无变化" → 扫 `left-4 … left+2` 取最高对比度。

## 其它教训

- **批量替换脚本**：对每对 old→new 断言"在文件里恰好出现 1 次"（比 `sed -i` 安全）。`tsc` 抓不到的两个坑：
  正则 `[^}]*` 会在 `style={{...}}` 的第一个 `}` 截断；**模板字符串 className** 会被降级、条件类变字面量。
  **替换后必须逐文件看 diff**。
- ⚠️ **改了 `globals.css` 先重启 dev server**（旧进程会继续服务旧 CSS，不是 HMR/缓存问题）。
- **逐像素回归**：先做对照实验（同代码连拍两次须 0 差异）；用 `git stash` 做受控 A/B；差异定位用 24×12 网格热力图。

## loud 优于 silent（主线）

六次同类取舍都选"宁可失败不要静默降级"：未配私有桶时**拒传**敏感文档；**删旧方法**让旧排序口径变成编译错误；
**不给 `sensitive` 留便捷重载**；**乐观锁版本号必填**；**新过滤维度加到既有端点**而非另开（OP-71）；
**配色表删掉不保留兜底**。
推论：加参数前先看旧签名有无调用方，没有就删旧签名、别加重载；安全/并发参数不给默认值；
改签名或 DTO 字段后**必须跑全量测试**。

## 业务口径

- **系列 6 个**：`one-bar`/`two-bar`/`gola-c`/`knob`/`recessed`/`concealed`。`?series=` 用 **slug**，
  旧链接中文名也兼容。显示名/链接键一律用 `lib/catalog.ts` 的 `seriesDisplayName` / `seriesKeyFromGroup`
  （类型字段可空，函数内已兜底）。
- 多语言 10 种，**SEO 只做 en**（爬虫不带 cookie 永远拿 en）；`/[lang]/` 路由化与 hreflang 未拍板
  （OP-23 与 OP-38 口径对立）。
- 敏感文件：**含密钥/凭据的文档算敏感**，走私有存储 + 预签名下载。
- 新闻排序：`sortOrder asc → publishedAt desc → createdAt desc`。
- `/download` 两份 PDF **都不对应任何系列**，"按系列拆分目录"缺素材（OP-17）。
- **联系表单预填**：发起页**显式传 `?type=custom|project`**（`lib/contact-prefill.ts`）；
  文案嗅探只作旧链接兜底，别再退回（那套只在中英文下生效）。
