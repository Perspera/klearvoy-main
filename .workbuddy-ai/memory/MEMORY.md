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
- **同一文件的多处编辑必须串行发**：一条消息里对同一文件发多个 Edit 会**丢更新**（后写的基于旧内容，
  覆盖前一个）。已实测踩过（Navbar.tsx 3 个 Edit 只活下来 2 个）。要么串行，要么一次写成整块。
- **JSX 属性位置不能放 `{/* */}`**：`<Link href="x" {/* 注释 */} className="y">` 是语法错误。
  注释放元素上方，或放进 `{cond && ( /* 注释 */ <El/> )}` 的表达式括号里。
- `backup/*` 分支引用会被环境清除（reflog 仍在，可 `git update-ref` 恢复）。
- Maven：`mvn`（bash 脚本）会找不到 Launcher，**用 `mvn.cmd`**：
  `/c/Users/Praspera/.m2/wrapper/dists/apache-maven-3.9.9-bin/33b4b2b4/apache-maven-3.9.9/bin/mvn.cmd -B test`。
- `postcss` 不在 web 的 devDependencies 里（是 `@tailwindcss/postcss` 的传递依赖）。脚本放项目外时要
  `NODE_PATH=<web>/node_modules` 才解析得到。
- **批量替换脚本的写法**：对每对 old→new 断言"在文件里**恰好出现 1 次**"，比 `sed -i` 安全得多——
  漏匹配会立刻报错，而不是静默跳过（静默跳过正是这类改动最容易留的坑）。
- **批量替换有两个 tsc 抓不到的坑**（都踩过）：① 正则 `[^}]*` 抓 `style={{...}}` 会在第一个 `}`
  就截断 → 少一个大括号（这个 tsc 能抓）；② **模板字符串 className**（`` className={`... ${cond} ...`} ``）
  会被降级成普通字符串，条件类变成字面量——**tsc 抓不到，只有人工看 diff 才能发现**
  （LanguageSwitcher 的下拉箭头因此不再旋转）。**批量替换后必须逐文件看 diff，别只看测试绿不绿。**
- **改样式的"逐像素回归"验证法**（改图标/改 CSS 类之后值得跑）：改前改后各拍同一批页面，
  用浏览器 canvas 逐像素比对（PIL 没装，用 puppeteer 算）。
  ① **先做对照实验**：同一份代码连拍两次必须是 0 差异，否则说明渲染不确定、比对不可信；
  ② **再用 `git stash` 做受控 A/B**（临时还原改前状态拍一次、pop 后拍一次）——
  直接拿不同时间点/不同 dev 会话的截图比会被**环境噪声**骗（实测页脚曾出现 2% 差异，
  放大看是文字**抗锯齿模式**不同，不是代码改动）；③ 定位差异用**网格热力图**（24×12 单元），
  比只看总数有用得多（本次首页仅左下角 120×75 一处，是 Next.js 开发指示器徽章，dev-only）。
- ⚠️ **改了 `globals.css` 后，必须确认新规则真在"被服务的 CSS"里**——踩过两次：
  浏览器里量到的还是旧规则（`getComputedStyle` 给出的是 Chrome 的 UA 兜底环，不是自己写的那条）。
  **根因是端口上还挂着上一个 dev server 进程**（Next 会提示 `Run taskkill /PID xxxx /F to stop it`），
  不是 HMR 也不是 `.next` 缓存。排查方法：递归遍历 `document.styleSheets`（`@layer` 里的规则
  顶层看不到）搜选择器文本。**改了 globals.css 就先重启 dev server**。
- ⚠️ **别 `rm -rf .next`**：会撞 safe-delete 批量配额（`SAFE_DELETE_BULK_CONFIRM_REQUIRED`，
  动辄上千个文件）。要清缓存用别的方式，或直接不删（重启 server 就够）。
- **无头量计算样式时，读数本身有五个坑**（都实测踩过，每次都差点把正确实现判成坏的）：
  ① **程序化 `el.focus()` 不触发 `:focus-visible`** → 读到的焦点环是浏览器兜底环，**不可信**；
  必须用真实 `page.keyboard.press('Tab')` 走到目标。
  ② **Tab 之后不能立刻读**：控件普遍带 `transition-colors`/`transition-all`，而
  `outline-color`/`outline-width`/`outline-offset` **都是可过渡属性**，立刻读拿到的是中间值
  （看起来像"规则没生效"）。等 >300ms（本项目用 420ms）再读。
  ③ **`@layer` 里的规则在 `document.styleSheets` 顶层看不到**，必须递归进
  `CSSLayerBlockRule`；要看权威的级联胜出者用 CDP `CSS.getMatchedStylesForNode`
  （**先 `DOM.enable` + `CSS.enable`**，否则报 "CSS agent was not enabled"）。
  ④ **对比度要按层合成**：`outline-offset > 0` 时环画在元素**外面**，衬的是**父级**背景，
  而父级背景常是半透明 `rgba(...)`——要沿祖先链从外往里合成，不能拿元素自身背景算。
  ⑤ **要扫一段范围、别只采一个像素**：`outline-offset: 0` 的环画在边框盒**外侧**，
     只采"边框那一列"会读到"无变化"（以为没生效）。扫 `left-4 … left+2` 取对比度最高的那个。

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
- 前端设计语言：zinc 单色 + 黄铜（brass）刻线 eyebrow；刻意避开 AI 三栏卡片。
  **档位已于 2026-09-16 拍板并落地（E 组设计统一批 / OP-52），见下节"设计档位"**——
  档位内的事可以直接改（有守卫兜着）；**新增档位（换字体、加第三档圆角、加新强调色）仍属需用户拍板**。
- **方向类一律用逻辑属性**（不是审美，是正确性，可直接改）：`ml/mr`→`ms/me`、`pl/pr`→`ps/pe`、
  `left/right`→`start/end`、`text-left/right`→`text-start/end`、`border-l/r`→`border-s/e`，
  内联样式 `borderRight`→`borderInlineEnd`。`ar`/`he` 是真 RTL 且翻译已就绪，**物理类只在 RTL 下
  错位、LTR 下看不出来**。守卫在 `klearvoy-web/lib/rtl.test.ts`，例外要在 `ALLOWED_CLASSES` 登记，
  别关测试。例外只有 `ProductForm` 的 `left-1/2 -translate-x-1/2` 物理居中。

## 设计档位（2026-09-16 E 组设计统一批拍板，OP-52）

档位的**事实源**：`klearvoy-web/app/globals.css`（token + `.btn-*`）、`lib/design.ts`（复用取值）、
`lib/design.test.ts` + `lib/rtl.test.ts`（守卫）、`klearvoy-web/DESIGN_SYSTEM.md`（说明，已按本批重写）。

- **灰阶只有 zinc**：冷灰 `gray-*` 整套已删（`gray-900` 与 `zinc-900` 亮度对比度仅 **1.0:1**，
  "页脚变蓝"是色相问题不是亮度）。最深底 `zinc-950`、深色区块/页脚/Navbar `zinc-900`、
  浅底 `zinc-50`、边框 `zinc-200`。**浅底不用 `zinc-400`**（白底 2.56:1 不达 AA），深底可用。
- **强调色只有黄铜**：`--accent #C4A484` + `--accent-hover #A8895F`（同色相加深档）。
  旧的第二种金 `--accent-dark #B8860B` 已删。
  ⚠️ **黄铜底必须配 `text-zinc-900`，不能配白字**：白字 2.34:1 不达 AA（实测），zinc-900 字 7.58:1、
  hover 到 accent-hover 仍有 5.41:1。**"保留黄铜 CTA"与"用白字"不可兼得。**
- **圆角只有两档**：`rounded-full`（胶囊/圆形/徽章/小元素）+ `rounded-2xl`（卡片/面板/输入框/按钮/缩略图）。
  弃用 xl/lg/sm。对 ≤32px 的小元素两者**渲染完全相同**（CSS 把超出半边的圆角按比例压回，
  `border-radius:16px` 落在 20×14 盒子上实际用值 7px）——给它们写 `rounded-full` 只是写明意图。
- **图标字重统一 `weight="bold"`**（内部包装 `@phosphor-icons/react/dist/ssr`；调用点不得自传 `weight`）。
- **标题字重 600**（base 层已设，通常不必再写）。**后台 admin 的 `h1` 仍 700**——11 页口径一致，
  是密集工具界面的另一套约定，**不是漏改**，别顺手"修"它。
- **视口单位统一 `min-h-dvh`**（`min-h-screen`=100vh 在移动端会被地址栏遮底）。
- **按钮三档**：`.btn-primary`（深色实底）/ `.btn-secondary`（白底描边）/ `.btn-ghost-dark`（深色底透明描边）。
  定义在 `@layer components`——**这是有意的**：Tailwind v4 层序 `theme→base→components→utilities`，
  工具类才能覆盖它（`className="btn-secondary bg-white"` 不会失效）；放 `@layer utilities` 会反过来。
  三档都内置 44px 命中区与 focus-visible 焦点环（此前 33 处主 CTA 漏了焦点环）。
- **徽章单色** `bg-zinc-100 text-zinc-700`，由 `lib/design.ts` 的 `BADGE_STYLE` 单一提供
  （案例行业 + 新闻分类共用）；六彩 pastel 配色表已删。
- **导航栏透明态是"按路由登记"的**（`lib/navTheme.ts` 的 `DARK_HERO_ROUTES`，7 个路由）：
  **实底是默认**，透明是名单里的特权——反过来写（默认透明、浅色页开例外）会让新页面
  忘了登记就"导航栏看不见"（实测白字落 `#f9fafb` 上 1.03:1，`/privacy` 与 `/products/[id]` 漏过）。
  **匹配精确不做前缀**（`/products` 有深色 hero、`/products/[id]` 没有）。无 hero 的页面由
  `ClientLayout` 给 `<main>` 加 `pt-20` 让位（= 实底高 80px = `py-3`×2 + `h-14`，改高度要同步
  `NAV_OFFSET_CLASS`）。守卫 `lib/navTheme.test.ts`（6）双向盯名单↔源码。
- **写了 `focus:outline-none` 就必须给焦点环**（`focus-visible:ring-2`）。守卫在
  `lib/design.test.ts`，**按整个 className 表达式判**（花括号配平），不是按行——
  按行会放过"ring 写在下一行"。这条守卫上线时就抓到过 `LanguageSwitcher` 下拉选项
  用 `bg-accent/15`（1.06:1）当焦点指示的漏网。
- **后台（`.admin-dark`）焦点环由一条作用域规则统一提供**：`globals.css` 的
  `.admin-dark :is(a, button, input, select, textarea, [tabindex]):focus-visible { outline: 2px solid var(--admin-blue) }`。
  **后台源码里不许写 `outline-none`/`outline-hidden`**——它们在 `@layer utilities`，
  层序 `theme→base→components→utilities` **后面的层赢、与选择器优先级无关**（实测：作用域规则
  特异性 (0,3,0) 也赢不过 utilities），写一个就盖掉规则。守卫同文件里，且**同时断言那条规则还在**。
- **公开页表单控件的焦点环也由一条作用域规则统一提供**（OP-81）：
  `main :is(input, select, textarea):focus-visible { outline: 2px solid rgba(24,24,27,0.55) }`
  （对白底 **3.87:1**）。改之前 17 个控件的焦点指示**全部**低于 3:1（login/register 1.41:1、
  register 的 select 因**漏挂 onFocus/onBlur** 完全没有焦点态、contact/download 2.51–2.62:1）。
  **别给表单控件写 `outline-none`**（utilities 层会盖掉它）。login/register 的 JS `focused` 状态
  已删掉改纯 CSS——状态驱动要求每个控件都记得挂 handler，正是漏挂的来源。
  `.btn-primary`/`.btn-secondary` 的焦点环外层是 `rgba(24,24,27,0.55)`（**3.89:1**，原 0.4 只有 2.51:1）。
- **后台悬停一律用 CSS**（OP-82）：不得 `onMouseEnter`/`onMouseLeave` 直接改 `style`——
  内联样式优先级最高、会挡住所有 CSS 状态。表格行由 `.admin-dark tbody tr:hover` 统一提供，
  其余挂 `hover:bg-[var(--admin-bg-hover)]` 这类任意值类；**会改文字色的必须把基色从内联搬进
  className**（不搬则内联优先、hover 类不起作用）。`Sidebar` 的 `setHovering` 是**布局逻辑**
  （悬停展开）不是样式，**保留**。
- **图标只有单一来源 `components/icons/index.tsx`**（38 个具名组件）：页面里**不再手写 `<svg>` 图标**，  守卫 `lib/icon.test.ts` 拦 `viewBox="0 0 24 24"` 的内联 svg（**绝对规则，零白名单**——Phosphor 的
  viewBox 是 `0 0 256 256`，语言旗帜 `0 0 30 20`、播放键/进度环 `0 0 20 20`、多路径图形天然不匹配）。
  尺寸走 `size` prop（不用 `w-4 h-4`）、颜色走父级 `text-*`、默认 `aria-hidden="true"`。
  **方向性图标内置 `rtl:rotate-180` 且用逻辑方向命名**（`ChevronStart`/`ChevronEnd`，不是 left/right）
  ——调用方**不要**自己写镜像类。`lib/rtl.test.ts` 抓不到"图标该不该镜像"（它只管物理类名），
  所以这条只能靠"收敛 + 内置"来保证。
- **守卫**：`lib/design.test.ts`（15 用例）拦冷灰类名 / 非档位圆角 / `min-h-screen` / 调用点自传 weight /
  已删 token（`accent-dark`/`font-heading`）/ 黄铜底白字 / 删了 outline 不给焦点环 /
  后台写 `outline-none` + 作用域规则必须仍在 / **焦点指示色比 zinc-500 浅** / **后台用鼠标事件直接改 style**；`lib/rtl.test.ts`（4）拦物理方向类；
  `lib/icon.test.ts`（3）拦手写图标（viewBox 24 绝对规则）；`lib/navTheme.test.ts`（6）拦导航栏名单↔源码脱节。
  前两者的扫描器共用 `lib/sourceScan.ts`。
  守卫含**防空转断言**（如 `scan(/bg-zinc-900/)` 必须非空）——否则"全绿"可能只是扫描器没读到文件。
  **别把守卫关掉**，那等于把口径退回成口头约定。



## loud 优于 silent（本项目反复出现的一条主线）

同一个取舍在本项目出现过五次，五次都选了"宁可失败也不要静默降级"：

1. **未配置私有桶时拒绝上传**敏感文档，不降级到公共桶（OP-48 后半）。
2. **删掉旧方法而不是保留**（`NewsRepository` 退回旧排序口径从此是编译错误，D10）。
3. **不给带 `sensitive` 的方法留"便捷重载"**：少参重载只能把安全属性默认成 false，而且会让
   Mockito 桩在加参数时**既不匹配也不报编译错**。只留单一签名 → 同类漂移直接编译不过。
4. **乐观锁版本号取"必填"**：可选会让"忘了传"静默退化成"没有并发保护"。
5. **新过滤维度加到既有端点而非另开端点**（OP-71）：`/api/products?seriesId=` 走的是 `queryProducts`
   里已有的 `SORTABLE_FIELDS` 白名单 + `QueryGuard` + `stripInternal`——另开端点等于把这套约束
   再抄一遍，抄一遍就会漂移（改了白名单忘了同步另一个端点）。**凡是能复用既有收敛路径的，一律复用**。
6. **配色表删掉而不是保留兜底**（E 组设计统一批）：徽章降为单色后，`categoryStyle(category)` 会退化成
   "接一个参数、忽略它、永远返回同一个常量"——留着比删掉更容易误导（下一个人会以为改它能让分类各自
   着色）。删掉后"未知分类渲染出 `className=undefined`"从"靠兜底值防"变成**结构上不可能**：
   没有查表就没有查不到。**守卫也照这个来**：`lib/design.test.ts` 带一条"扫描器确实读到源码"的
   防空转断言，否则"全绿"可能只是扫描器坏了（用探针文件反证过 5 条规则都会红）。

**推论（改代码时按这个来）**：
- 给方法加参数时，**先看旧签名还有没有调用方**；没有就删掉旧签名，别加重载。
- 安全/并发类参数**不给默认值**；缺失就报错。
- 改了方法签名或 DTO 字段后**必须跑全量测试**——Mockito 桩失配与必填字段缺失都只在运行期暴露。


## 技术栈与验证

- 后端：Spring Boot 3.5.16 / Java 21 / Flyway（`db/migration/V1~V6`，当前 6 个迁移）/ H2 用于测试。
- 前端：Next 16 App Router / React 19 / Tailwind v4 / vitest（`lib/` 层单测）。
- 后端测试：`java -classpath ... Launcher -B test`（命令见当日日志）；改实体或派生查询名后**必须跑全量**
  （`@SpringBootTest` 会校验派生查询能否解析）。当前基线 **244 用例全绿**。
- 前端测试：`npm run test`（vitest），基线 **166 用例**。组件测试用 jsdom 环境（按文件 `@vitest-environment jsdom`）。
- **lint 基线是 `0 errors`**（约 38 warnings 是既有的，别去"修"）。⚠️ **CI 的门禁口径是 lint 0 errors**，
  所以"warning 涨了"不算事、"error 涨了"等于 CI 红。**每次改完前端必须真跑一遍 `npm run lint`**——
  曾有一个 `require()` 让 lint 长期带 1 个 error（`scripts/smoke.mjs`，D4 批引入时只跑了 smoke 没跑 lint），
  也就是说真门禁一直是红的，而记录里的基线还写着 0 errors。**基线数字要当场跑、不要抄上一批的。**
- 新增测试或改 `package.json` 后顺手看一眼 lint 输出里有没有**自己文件**的条目（`grep <文件名>`），
  比只看总数可靠。
- **验证 Tailwind 类是否真的生成**：不要凭印象。临时目录里放 `input.css`
  （`@import "tailwindcss" source(none);` + 若干 `@source inline("类名");`），用
  `@tailwindcss/postcss` + postcss 跑一遍看输出 CSS。用它确认过：`-start-4`/`-ms-1`/
  `-start-[9999px]` 会生成；`rounded-l/r`、`border-l/r`、`text-left` **仍是物理属性**。
  直接处理真实 `app/globals.css`（`from` 指向它，源码自动探测才会扫到项目）还能验证自定义类与层序：
  `.btn-*` 确实产出、`@layer components` 块在 `@layer utilities` 之前、`text-balance`/`rounded-2xl`/
  `min-h-dvh` 是内置工具类。**判断"工具类能否覆盖组件类"要看层声明顺序，不是看块在文件里的文本位置**
  （Tailwind 会把各层块打散输出，文本位置会误导）。
- ⚠️ **Flyway 迁移不在测试覆盖范围内**：测试是 H2 + `ddl-auto=create-drop` + `flyway.enabled=false`，
  迁移 SQL 只经过人工审查（`AFTER` 等 MySQL 语法 H2 也不支持，无法干跑）。**改迁移后必须人工复核**，
  并在快照的部署注意事项里标出来。
- **前端无头冒烟 runner（D4 / OP-13）**：`klearvoy-web/scripts/smoke.mjs`（`npm run smoke`），
  用 `puppeteer-core` 连本机已装 Chrome（**不打包浏览器、零下载**，devDependency）。
  覆盖 6 个关键页的"渲染不崩"断言：手动连已有 server（`SMOKE_BASE_URL`，默认 localhost:3000）或
  `SMOKE_START_DEV=1` 自动起 `next dev -p 3210` 闭环、`SMOKE_CHROME` 指定浏览器。
  **错误分级口径**：后端未起造成的 `fetch failed`/`ERR_CONNECTION_REFUSED` 是网络噪声（⚠ 警告不判失败），
  `pageerror` 与真实 `console.error` 才判失败（!）——后端缺席也能验证页面不崩。与后端 244 用例（数据层）互补，不进 vitest。
- **无头渲染"需要登录的后台页"的可行做法**（2026-09-16 打通，不用起后端）：
  `.env.local` 的 `NEXT_PUBLIC_API_URL=http://localhost:8080` 是**绝对地址** → 前端走
  localStorage Bearer 模式（`lib/authMode.ts`）。所以只要先 `page.evaluate` 写入
  `localStorage.authToken` + `localStorage.authUser`（`{id:number,email,name,role:'ADMIN'}`，
  必须满足 `lib/auth.tsx` 的 `isValidUser` 形状）再 `page.goto`，后台页就能渲染
  （数据请求会失败，但表单/控件都在）。**别再以为"必须先登录后台"**——`/admin/*` 的
  hover、焦点、间距类改动都可以这样无头验证。
- **`AdminRoute` 必须等 `isLoading` 再判定**（OP-80）：React effect 子先父后，
  `AdminRoute` 的 effect 跑在 `AuthProvider` 读凭证之前，`isAuthenticated` 那一瞬间必为
  `false` → 会把有效会话的硬刷新当成"未登录"踢回 `/login`（生产走 Cookie 需等网络请求，
  必然撞上）。改这块时**别把 `isLoading` 判断删掉**。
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
