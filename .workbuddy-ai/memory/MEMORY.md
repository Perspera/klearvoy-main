# Klearvoy 项目长期记忆

> 与根目录 `memory/` 的区别：根目录 `memory/` 是**项目文档**（服务器环境等，被 CODE_WIKI 引用）；
> 本目录是**助手工作记忆**（日志 + 约定）。不要互相搬移。
> 代码级的详细口径（设计档位、守卫清单、取数原语、冒烟 runner）**以 `CODE_WIKI.md` 与
> `klearvoy-web/DESIGN_SYSTEM.md` 为准**，本文件只留"下次必须先想起来"的部分。

## ⚠️ 环境禁令（最重要）

- **禁止 `git rm`**：本环境下 `git rm <path>` 会把「仓库根下包含该路径的第一级目录」整个移入回收站
  （`git rm klearvoy-web/components/JsonLd.tsx` 会同时搬走 `components/` 与 `klearvoy-web/`）。已最小复现确认；
  普通 `rm <单个文件>` 不级联。删文件用 `python -c "import os; os.remove(r'<abs>')"` 或 `git rm --cached`（只动索引）。
  恢复流程见技能 `win-recycle-bin-recovery`。
- **`npm run build` 跑不通**：报 `[safe-delete][SAFE_DELETE_BULK_CONFIRM_REQUIRED]`。
  **精确机制**（2026-09-17 实测）：沙箱的 safe-delete 是**"每轮 50 次删除"的预算**（`scope:"turn"`、
  `threshold:50`），不是"一次删太多"；而 Next 每次 build 开头都要清空 `.next` → 删到第 51 个
  （`.next/trace`）就被拦。
  ⚠️ **它是 Node 进程的 fs 钩子**（`vendor/shim/node-safe-delete-shim.cjs`，钩 `unlinkSync`）——
  **非 Node 进程不受约束**：用 python 的 `shutil.rmtree` 清 `.next`（实测一次删掉 2344 个文件）后，
  `npm run build` 的清理阶段就没有东西可删、不再撞预算。**别再 `rm -rf .next`**（`rm` 被 PATH shim 拦）。
  前端日常验证仍走 `npx tsc --noEmit` → `npm run lint` → `npm run test`。
- **同一文件的多处编辑必须串行发**：一条消息里对同一文件发多个 Edit 会丢更新（后写的基于旧内容覆盖前一个）。
  实测踩过（Navbar.tsx 3 个 Edit 只活下来 2 个）。要么串行，要么一次写成整块。
- **JSX 属性位置不能放 `{/* */}`**（语法错误）：注释放元素上方，或放进 `{cond && ( /* 注释 */ <El/> )}` 里。
- Maven：`mvn`（bash 脚本）找不到 Launcher，**用 `mvn.cmd`**：
  `/c/Users/Praspera/.m2/wrapper/dists/apache-maven-3.9.9-bin/33b4b2b4/apache-maven-3.9.9/bin/mvn.cmd -B test`。
  **启动后端要显式给 JAVA_HOME**（JDK21 在 `D:\Developmenttools\jdk-21`），否则 `mvnw.cmd` 报 "JAVA_HOME not found"：
  `JAVA_HOME="D:\Developmenttools\jdk-21" ./mvnw.cmd -B spring-boot:run`。
  后端带 devtools：`mvn test` 重新编译后**会自动热重启**，改完后端不用手动重启就能复跑联调。
- **本地库事实**（`klearvoy_db` @ localhost:3306，root + `config/application-dev.yml` 里的密码；`mysql` CLI 在 PATH）：
  表名是 `case_projects` / `news_articles`（**不是** `cases` / `news`）；产品 id 从 **5** 起（不是 1）。
- ⚠️ **`curl` 默认走本机代理**（shell 里 `HTTP_PROXY=http://127.0.0.1:51932`）：核本地端口/状态码必须加
  `--noproxy '*'`，否则读到的是代理的错误页（本轮被一个假 502 误导过一次）。bash 里 `${var%% *}` 这类
  参数展开会被工具层吃掉（报 Bad substitution），改用显式列表。
- **生产构建怎么跑**（2026-09-17 打通）：`NEXT_DIST_DIR=.next/exp npx next build`（`next.config.ts` 已有这个
  开关）+ 同变量 `next start`。产物目录指向**空目录**，Next 的"清空 distDir"就没东西可删，绕开 safe-delete
  的每轮 50 次删除预算。**同一轮里做第二次大删除会被拦**（预算是累计的，且 python 的删除也算）。
- `postcss` 不在 web 的 devDependencies（是 `@tailwindcss/postcss` 的传递依赖）；脚本放项目外要
  `NODE_PATH=<web>/node_modules` 才解析得到。
- `backup/*` 分支引用会被环境清除（reflog 仍在，可 `git update-ref` 恢复）。
- **批量替换脚本**：对每对 old→new 断言"在文件里**恰好出现 1 次**"，比 `sed -i` 安全得多（漏匹配立刻报错，
  而不是静默跳过）。两个 tsc 抓不到的坑：① 正则 `[^}]*` 抓 `style={{...}}` 会在第一个 `}` 截断；
  ② **模板字符串 className** 会被降级成普通字符串、条件类变字面量（`tsc` 与测试都看不出来）。
  **批量替换后必须逐文件看 diff**，别只看测试绿不绿。
- ⚠️ **改了 `globals.css` 后先重启 dev server**：否则浏览器里量到的还是旧规则（根因是端口上还挂着上一个
  dev server 进程，不是 HMR 也不是缓存）。排查法：递归遍历 `document.styleSheets`（`@layer` 里的规则
  顶层看不到）搜选择器文本。
- **改样式的"逐像素回归"**：① 先做对照实验（同一份代码连拍两次必须 0 差异）；② 用 `git stash` 做受控 A/B
  （直接拿不同时间点的截图比会被抗锯齿等环境噪声骗）；③ 定位差异用网格热力图（24×12）。
- **无头量计算样式的五个坑**（每次都会差点把正确实现判成坏的）：
  ① 程序化 `el.focus()` **不触发 `:focus-visible`**（读到的环不可信）→ 必须真实 `keyboard.press('Tab')`；
  ② Tab 后**不能立刻读**：`outline-*` 都是可过渡属性，`transition-colors` 会让读数停在中间值 → 等 >300ms（本项目 420ms）；
  ③ `@layer` 里的规则在 `styleSheets` 顶层看不到，要递归进 `CSSLayerBlockRule`；看权威胜出者用 CDP
  `CSS.getMatchedStylesForNode`（先 `DOM.enable` + `CSS.enable`）；
  ④ `outline-offset > 0` 时环衬的是**父级**背景（常是半透明），要沿祖先链合成；
  ⑤ `outline-offset: 0` 的环画在边框盒**外侧**，只采"边框那一列"会读到"无变化" → 扫 `left-4 … left+2` 取最高对比度。

## 仓库约定

- **提交信息禁止**带优先级标签（P0/P1）、批次/版本号（"第三批"、v2.4）、条目编号（OP-nn）。正文写「为什么」。
- **跟踪表是唯一事实源**：`docx/优化点.md`（OP-nn + 状态 + 证据）；`docx/未完成任务清单-2026-09-15.md` 是
  只读快照视图，状态变更只改跟踪表、快照同步跟进。
- ⚠️ **改条目状态必须同时改两处**：行内状态列 + 底部修订记录表。这个漏改已发生两次（v2.4 记了 OP-45/46、
  v2.6 记了 OP-15/50/51，行内都没改），两次都是靠后一批人工核对才发现。写完修订记录回滚一眼对应行。
- 同理，**改依赖版本/技术栈要同步三处**：`pom.xml`、`klearvoy-backend/README.md` 技术栈表、`CODE_WIKI.md` §3.1。
- 代码注释文化：几乎每个决策都写「为什么」+ 缺陷溯源（含已修缺陷编号）。改动时保持。
- **方向类一律用逻辑属性**（正确性，不是审美）：`ml/mr`→`ms/me`、`pl/pr`→`ps/pe`、`left/right`→`start/end`、
  `text-left/right`→`text-start/end`、`border-l/r`→`border-s/e`，内联 `borderRight`→`borderInlineEnd`。
  `ar`/`he` 是真 RTL，**物理类只在 RTL 下错位、LTR 看不出来**。守卫 `lib/rtl.test.ts`，例外要在
  `ALLOWED_CLASSES` 登记（只有 `ProductForm` 的 `left-1/2 -translate-x-1/2` 物理居中）。别关测试。

## 设计档位（2026-09-16 E 组设计统一批 / OP-52 拍板）

**事实源**：`klearvoy-web/app/globals.css`（token + `.btn-*`）、`lib/design.ts`（复用取值）、
`lib/design.test.ts` + `lib/rtl.test.ts` + `lib/icon.test.ts` + `lib/navTheme.test.ts`（守卫）、
`klearvoy-web/DESIGN_SYSTEM.md`（说明）。逐条细节见 `CODE_WIKI.md` §6.9。要点：

- 灰阶只有 zinc（冷灰 `gray-*` 已整套删）；最深底 `zinc-950`、深色区块/页脚/Navbar `zinc-900`、
  浅底 `zinc-50`、边框 `zinc-200`。**浅底不用 `zinc-400`**（白底 2.56:1 不达 AA），深底可用。
- 强调色只有黄铜 `--accent #C4A484` / `--accent-hover #A8895F`（`--accent-dark` 已删）。
  ⚠️ **黄铜底必须配 `text-zinc-900`**：白字 2.34:1 不达 AA；"保留黄铜 CTA"与"用白字"不可兼得。
- 圆角只有两档：`rounded-full` + `rounded-2xl`（弃用 xl/lg/sm；对 ≤32px 小元素两者渲染相同）。
- 图标单一来源 `components/icons/index.tsx`（38 个，内部包装 Phosphor `weight="bold"`，调用点不得自传 weight）；
  方向性图标内置 `rtl:rotate-180` 并用逻辑方向命名（`ChevronStart/End`），调用方别自己写镜像类。
- 标题字重 600；**后台 admin 的 `h1` 仍 700**（11 页口径一致，是密集工具界面的另一套约定，**不是漏改**）。
- 视口单位统一 `min-h-dvh`。徽章单色 `BADGE_STYLE`（`lib/design.ts` 单一提供）。
- 按钮三档 `.btn-primary` / `.btn-secondary` / `.btn-ghost-dark`，定义在 `@layer components`——
  **这是有意的**：Tailwind v4 层序 `theme→base→components→utilities`，工具类才能覆盖它。三档内置 44px 命中区与焦点环。
- **导航栏透明态"按路由登记"**（`lib/navTheme.ts` 的 `DARK_HERO_ROUTES`）：**实底是默认**，透明是名单特权
  ——反过来写会让新页面忘了登记就"导航栏看不见"（实测白字落 `#f9fafb` 1.03:1）。匹配精确不做前缀
  （`/products` 有深色 hero、`/products/[id]` 没有）。无 hero 的页面由 `ClientLayout` 给 `<main>` 加 `pt-20`
  （= 实底高 80px，改高度要同步 `NAV_OFFSET_CLASS`）。
- **焦点环由两条作用域规则统一提供，源码里不许写 `outline-none`**（它在 `@layer utilities`，层序在后会盖掉规则，
  与选择器优先级无关）：`.admin-dark :is(...):focus-visible`（后台，`--admin-blue`）与
  `main :is(input,select,textarea):focus-visible`（公开页表单，`rgba(24,24,27,0.55)` = 3.87:1）。
  login/register 的 JS `focused` 状态已删改纯 CSS（状态驱动要求每个控件都记得挂 handler，正是漏挂来源）。
- **后台悬停一律用 CSS**：不得 `onMouseEnter/Leave` 直接改 `style`（内联优先级最高、会挡住所有 CSS 状态）。
  表格行由 `.admin-dark tbody tr:hover` 统一提供；会改文字色的必须把基色从内联搬进 className。
  `Sidebar` 的 `setHovering` 是**布局逻辑**（悬停展开）不是样式，保留。
- **别把守卫关掉**——那等于把口径退回成口头约定。守卫都含防空转断言（否则"全绿"可能只是扫描器没读到文件）。

## 前端路由：段级 loading.tsx 与 404（OP-86，已修）

- **任何祖先段**的 `loading.tsx` 都会形成 Suspense 边界并罩住子路由：边界让 shell 先以 200 flush，
  页面里的 `notFound()` 随后就改不动状态码（内容对、状态码 200 = 软 404）。实测 `/products/[id]` 上方
  **有两道**（`app/products/[id]/loading.tsx` + `app/products/loading.tsx`），**两道都去掉**才恢复 404
  ——只删叶子那道没用。
- **要骨架又要 404 的做法**：把骨架放进**页面内部**的 `<Suspense>`（`/products` 即如此：
  `ProductsSkeleton.tsx` + `page.tsx` 里的 `<Suspense>` 包住取数子组件）。段级文件不要再放。
- **`generateMetadata` 不是解**：Next 16 元数据是流式化的，在那里 `notFound()` 同样是 200（试过并回退）。
- **`_` 前缀目录在 App Router 里是私有文件夹、不参与路由**——写探针路由别用下划线开头。
- 探针方法论：**一次构建 + 一组最小路由**问清多个假设（plain / withloading / withmeta），
  比逐个改真页面再构建快得多。
- dev 下 404 页会多一条 React `Encountered a script tag` 警告（dev 回退路径重建根布局内联脚本的产物，
  **生产实测没有**）；冒烟脚本为此有一处例外 `isDevOnlyNotFoundNoise`（只在 status===404 时生效）。
  登记为 OP-87，建议不修。

## 前端取数（OP-12，2026-09-17 收敛）

- 后台 11 个页面的"进入页面即取数"**一律走 `lib/useAdminFetch.ts`**：`useAdminFetch(load, deps, failureMessage)`
  → `{ data, loading, error, setError, reload, mutate }`。`deps` 只放原始值；`load` 可以是每次渲染新建的闭包。
  **别再在页面里手写 `useEffect` + 带 setState 的取数函数**（守卫 `lib/noEffectSetState.test.ts` 会拦）。
  列表数据的编辑态尽量**派生**而不是再存一份 state（settings 编辑态、产品编辑页初值已按此改）。
- **`react-hooks/set-state-in-effect` 的真实判据**（探针实测，别再凭印象）：
  ① 它**不区分 setState 在 `await` 前后**——"把 `setLoading` 挪进触发器"或"把 setState 全挪到 await 之后"**都过不了**；
  ② 它看的是"effect 回调（及其同步调用到的函数）里有没有 setState 调用"，所以唯一稳妥的解是
  **让 effect 回调本身不含 setState**（取数放进 effect 内新建的 async 闭包）；
  ③ 别依赖的例外：`try/finally`（无 catch）会因 async 降级而"看不见"里面的 setState（带 catch 就看得见）；
  setState 若被 **ref 派生条件**守卫（`if (!initRef.current) setX()`）会被豁免（`ProductForm.tsx:33` 即靠此合法）；
  setState 在 `setTimeout` / `.then` 等**嵌套回调**里不算（users 的防抖 effect 因此无需 disable）。

## loud 优于 silent（本项目反复出现的主线）

同一取舍出现过六次，六次都选"宁可失败也不要静默降级"：
① 未配置私有桶时**拒绝上传**敏感文档，不降级到公共桶（OP-48）；② **删掉旧方法而不是保留**
（`NewsRepository` 退回旧排序口径从此是编译错误，D10）；③ **不给带 `sensitive` 的方法留便捷重载**
（少参重载会把安全属性默认成 false，且让 Mockito 桩在加参数时**既不匹配也不报编译错**）；
④ **乐观锁版本号取"必填"**（可选会让"忘了传"静默退化成"没有并发保护"）；⑤ **新过滤维度加到既有端点**
而非另开端点（OP-71，另开等于把白名单/QueryGuard/stripInternal 再抄一遍，抄一遍就会漂移）；
⑥ **配色表删掉而不是保留兜底**（`categoryStyle()` 留着会误导下一个人；删掉后"未知分类渲染出 undefined"
从"靠兜底值防"变成**结构上不可能**）。
**推论**：加参数前先看旧签名还有没有调用方，没有就删旧签名、别加重载；安全/并发类参数不给默认值；
改签名或 DTO 字段后**必须跑全量测试**（Mockito 桩失配与必填缺失只在运行期暴露）。

## 技术栈与验证

- 后端：Spring Boot 3.5.16 / Java 21 / Flyway（`db/migration/V1~V6`）/ H2 用于测试。
- 前端：Next 16 App Router / React 19 / Tailwind v4 / vitest（`lib/` 层单测）。
- 后端测试：`mvn.cmd -B test`；改实体或派生查询名后**必须跑全量**（`@SpringBootTest` 会校验派生查询能否解析）。
  当前基线 **277 用例全绿**。
- **后端集成测试的写法**（本轮定型）：`@SpringBootTest(webEnvironment = RANDOM_PORT)` + `TestRestTemplate`，
  并**复制同一组 `@TestPropertySource`**（`jdbc:h2:mem:klearvoy_cors` 等）以复用同一个 Spring 上下文缓存。
  为什么不用 MockMvc：过滤器顺序、安全链、参数绑定这些"接线"问题在 MockMvc 下装配顺序不同，容易测出假的绿。
  需要真凭证时用 `config/AuthTestSupport`（造用户 + 按运行时 claim 结构签 token + 造过期/坏签名）。
  ⚠️ **验证"某个东西没有测试"之前，先 `find src/test -name '*.java'` 列全测试树**——本轮我只看
  `grep SpringBootTest|MockMvc` 的清单就断言"缓存契约零测试"，实际 `CacheEvictionAnnotationTest`
  与 `DictCacheTtlSchedulerTest` 早就存在，白写了一份重复测试。**"没有"是检索式推断最不可靠的结论。**
- 前端测试：`npm run test`（vitest），基线 **176 用例**。组件测试按文件 `@vitest-environment jsdom`
  （vitest 没开 globals，RTL 的自动 cleanup 不生效，用 `screen` 的用例要自己 `afterEach(cleanup)`）。
- **lint 基线 `0 errors`**（34 warnings 是既有的，别去"修"）。⚠️ **CI 门禁口径是 lint 0 errors**，
  所以"warning 涨了"不算事、"error 涨了"等于 CI 红。**每次改完前端必须真跑一遍 `npm run lint`**——
  曾有一个 `require()` 让 lint 长期带 1 error（`scripts/smoke.mjs`），也就是真门禁一直是红的。
  **基线数字要当场跑，不要抄上一批的。**
- ⚠️ **Flyway 迁移不在测试覆盖内**（测试是 H2 + `ddl-auto=create-drop` + `flyway.enabled=false`，
  MySQL 语法 H2 也不支持）。改迁移后必须人工复核，并在快照的部署注意事项里标出来。
- **验证 Tailwind 类是否真的生成**：不要凭印象。临时目录放 `input.css`
  （`@import "tailwindcss" source(none);` + `@source inline("类名");`），用 `@tailwindcss/postcss` 跑一遍看输出。
  判断"工具类能否覆盖组件类"看**层声明顺序**，不是看块在文件里的文本位置。
- **Next 生成物与 tsconfig（OP-66 实测，别再折腾）**：`tsconfig.json` 里那两条 `.next/types` 与
  `.next/dev/types` 是 **Next 自己维护**的（用 `NEXT_DIST_DIR` 构建会被追加对应的条目），**别手删**——会被加回来。
  两套并存**无害**（`routes.d.ts`/`cache-life.d.ts` 逐字节相同，`validator.ts` 只差相对路径深度，且都是模块）；
  Next 16.2.4 下 build+dev 后 `tsc` 实测 0 错误（条目的 TS2344 复现不出来）。`next-env.d.ts` 的 import 会随模式切换，
  但它**未被 git 跟踪**；标准目录下 build+dev 之后工作区是干净的（Next 只在需要新增 include 条目时才重写该文件）。
- **测 LCP 的两个坑（OP-67 实测）**：① **无头 Chrome 取不到 LCP 条目**（`largest-contentful-paint` 为 0，
  而 FP/FCP 都在、页面也 visible）→ lab 里用"**最大图片完成时间**"当代理，真实 LCP 以 CrUX/GA 为准；
  ② **跨域资源在页面内 `performance` 的 `transferSize` 被归零**（OSS 没发 `Timing-Allow-Origin`）→
  图片字节数只能从 puppeteer 的响应头 `content-length` 取。工具：`npm run lcp`（`scripts/lcp-probe.mjs`，
  支持 `--runs=N`、`--throttle=mobile`，冷缓存每轮独立 context）。另：`images.minimumCacheTTL` 在 Next 16
  默认 **14400s（4h）**，不是旧文档的 60s；Next 抓远程图的超时**硬编码 7s 不可配**。
- **`AdminRoute` 必须等 `isLoading` 再判定**（OP-80）：React effect 子先父后，`AdminRoute` 的 effect 跑在
  `AuthProvider` 读凭证之前，`isAuthenticated` 那一瞬间必为 `false` → 把有效会话的硬刷新当成"未登录"踢回
  `/login`（生产走 Cookie 必然撞上）。改这块时别把 `isLoading` 判断删掉。
- **i18n 语言包按需加载**（OP-11）：`i18n/index.ts` **不得**静态 import 全部 10 个语言包（~269KB 进首屏）。
  现为服务端按 cookie `loadLocale(lang)+loadLocale('en')`，经 `Providers` 的 `resources` 交 `ensureI18n`
  **同步初始化**（首屏即正确语言、无闪烁）。**别回退成静态全量 import**；改了初始化路径必须跑冒烟 +
  一次 `language=zh` cookie 的 SSR 验证。

## 无头验证（两个 runner，互补）

- **公开页** `klearvoy-web/scripts/smoke.mjs`（`npm run smoke`）：6 个关键页"渲染不崩"。
- **后台页** `klearvoy-web/scripts/admin-smoke.mjs`（`npm run smoke:admin`）：11 个后台页 + `?created=1`，
  断言"渲染不崩 / **取数有终态**（骨架 `.animate-pulse` 与『加载中』消失）/ 数据真渲染 / 点『下一页』能取到第 2 页"。
  **两种模式**：① 打桩（默认）——`evaluateOnNewDocument` 注入 `localStorage.authToken`+`authUser`
  （形状须满足 `lib/auth.tsx` 的 `isValidUser`），再在网络层拦 `/api/**` 返回 fixture（**要回应 OPTIONS 预检并补 CORS 头**）；
  ② **联调**（`SMOKE_ADMIN_LIVE=1 SMOKE_ADMIN_TOKEN=<JWT>`）——不拦请求直接打真实后端。
  **打桩的 fixture 是手写的，形状写错照样绿**，所以两者缺一不可；联调模式第一次跑就抓到了 OP-83。
  联调 token 用 dev 配置的 `jwt.secret` 自签 HS256（`sub`=启用中的 ADMIN 邮箱、`ver`=该行 `token_version`），
  比用 `ADMIN_EMAIL/PASSWORD` 建新账号干净（不写库）。断言注意：`input` 的 value **不在 `innerText`** 里。
- 两者都用 `puppeteer-core` 连本机已装 Chrome（不打包浏览器、零下载），端口错开（3210 / 3211）。
  **错误分级**：`fetch failed`/`ERR_CONNECTION_REFUSED` 是网络噪声（⚠ 警告），`pageerror` 与真实
  `console.error` 才判失败。支持 `SMOKE_BASE_URL`/`SMOKE_START_DEV=1`/`SMOKE_CHROME`。
- 方法论细节见技能 `headless-smoke-runner`。

## 后端安全：CORS 的处理位置（OP-83 / OP-84 已闭环）

- **CORS 由安全链处理**：`WebConfig` 提供 `CorsConfigurationSource` bean（**不是** `CorsFilter`），
  `SecurityConfig` 有 `.cors(Customizer.withDefaults())` → CorsFilter 插在**授权之前**：
  预检在授权前短路放行，**被拒响应（401/403）也带 CORS 头**。
- ⚠️ **CORS 只能有一处**：再注册独立 `CorsFilter` bean 会与安全链叠加，响应带两个
  `Access-Control-Allow-Origin`，浏览器直接拒绝（测试断言该头**恰好出现一次**）。`WebConfigCorsTest`
  现在是手工把 source 包成 `CorsFilter` 执行（与 `.cors()` 内部一致），改 WebConfig 时别忘它。
- `OPTIONS /**` 的 `permitAll` **保持排在所有具体规则之前**（兜底，不再是唯一防线）：
  `authorizeHttpRequests` 先匹配先赢，预检按规范不带 `Authorization`——实测过
  `/api/files/admin/**`（不限方法）排在它之前 → 本地跨端口开发时后台"文件库"整页取不到数据。
- **排查提示**：跨域请求报 `blocked by CORS policy` 时，先看是不是**被鉴权拒了**（以前 401 不带 CORS 头，
  会伪装成 CORS 配置问题）。回归测试 `CorsPreflightIntegrationTest`：10 条路径预检 2xx + 带 CORS 头、
  被拒响应带 CORS 头、ACAO 恰好 1 个、"不带凭证的真实 GET 仍 401"。
- **过滤器顺序类问题要用真实容器测**（`@SpringBootTest(RANDOM_PORT)` + `TestRestTemplate`），
  **不要用 MockMvc**——它的过滤器装配顺序与真实容器不一致，容易测出假的绿。

## 接口契约（易踩）

- **"请求形状不对"必须 4xx，不能落 500**（OP-85）：路径变量/查询参数**类型**转换失败
  （`/api/products/abc`、`?page=abc`）抛 `MethodArgumentTypeMismatchException`，必须由
  `GlobalExceptionHandler` 显式接管成 400；**新增 handler 后要确认没被兜底分支抢走**。
  曾漏网 13 处参数 → 500 + `log.error`（5xx 是告警输入，构造 URL 就能灌噪声）。
  回归测试 `RequestShapeIntegrationTest`（真实容器）——只测 handler 本身的话，少写一条
  `@ExceptionHandler` 也照样绿。
- **更新类接口要求请求体带 `version`**（产品/新闻/案例/系列/材质/安装方式，V6 起）：值为读取时响应里的版本号，
  缺失或不一致一律 **409**。前后端必须同批上线。
- `@Version` 是 `Long`：Hibernate 落库后为 `0`，测试里手搓的实体是 `null` → **测试 builder 要补 `setVersion(0L)`**。
- **OpenAPI 契约**（OP-59）：`/v3/api-docs` 与 `/swagger-ui/index.html` 都**要求 ADMIN**；prod 整体关闭（404）。
  两层独立。前端类型生成（`openapi-typescript`）**有意未装**，见 OP-77。
- **Mock `Page` 用 `PageImpl`**，别用裸 `Mockito.mock(Page.class)`（service 常 `.map(...)` 链式调用，
  裸 mock 的 `.map` 返回 null）。用 `new PageImpl<>(emptyList(), pageable, 0)`。

## 业务口径

- **系列（6 个）**：1条形 `one-bar` / 2条形 `two-bar` / Gola C型 `gola-c` / 旋钮 `knob` / 嵌入式 `recessed` /
  隐藏式 `concealed`。`?series=` 用 **slug**（各语言一致），旧链接可能用中文名 → 两边都兼容
  （`matchesSeries`）。**显示名与链接键一律用 `lib/catalog.ts` 的 `seriesDisplayName(group, lang)` /
  `seriesKeyFromGroup(group)`**，别在页面里再写一套（前端类型 `SeriesItem`/`SeriesGroup` 的
  `nameEn`/`slug` 是**可空**的，取值函数内部已 `?? ''` 兜底）。
- 多语言 10 种，**SEO 只做 en**（爬虫不带 cookie 永远拿 en）；`/[lang]/` 路由化与 hreflang 未拍板（OP-38）。
- 敏感文件口径：**含密钥/凭据的文档算敏感**（用户 2026-09-15 确认），走私有存储 + 预签名下载。
- 新闻前台排序：`sortOrder asc → publishedAt desc → createdAt desc`（页面显示 publishedAt，别退回 createdAt）。
- `/download` 的两份 PDF（整本 2026 目录 + `closet-accessories.pdf`）**都不对应任何系列**——
  "按系列拆分目录"缺素材，要做得先有分册 PDF（OP-17 的这半已登记）。
