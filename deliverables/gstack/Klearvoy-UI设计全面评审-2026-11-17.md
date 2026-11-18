# Klearvoy UI 设计全面评审

**日期**：2026-11-17
**场景**：应「对现有 UI 设计进行全面评审」之需，从布局合理性、交互体验、视觉一致性、信息层级、响应式适配五个维度给出可执行优化项
**评审对象**：`klearvoy-web`（Next.js 16 App Router，14 前台页 + 13 后台页 + 24 公共组件 + 10 语言）
**参与成员**：UiDesigner（独立评审）
**性质**：设计评审报告（**只读评审，未改动任何源码**）
**评审基线**：当前工作区源码（当场通读，非快照）
**证据口径**：每条问题均指向真实文件与行号；数值（对比度、断点、渐变角度）来自源码当场核算
**上游**：`docs/design/klearvoy-ui-design-system.html`（样卡 v3/v4）、`klearvoy-web/lib/design.ts`（档位单一事实源）
**佐证**：`deliverables/gstack/Klearvoy-过度设计与缺陷设计审查-2026-10-26.md`（偏架构/抽象，本报告偏视觉与交互，互补不重复）

---

## §0 结论先行

这套 UI 的**工程化纪律显著高于同类项目**：设计 token 单一事实源（`lib/design.ts` + `globals.css` 同名变量）、逻辑属性全面 RTL、焦点环/命中区/读屏播报成体系、`lib/design.test.ts` 等守卫把"看不见的缺陷"（对比度、焦点、灰阶混用）钉死。因此**不存在推倒重来级的缺陷**。

剩余问题集中在三类，多为"**契约有了、调用点没跟齐**"：

1. **token 与调用点脱节**：语义色（warning/success/danger）定义了，10+ 处仍写 Tailwind 字面量；CTA 带两套渐变实现。
2. **状态载体不统一**：Download 页筛选不入 URL，与其余三个列表页的「URL 是唯一状态源」口径背离。
3. **声明与实现不符**：`theme-color` 声明深色模式但全站无深色主题；详情页「放大」按钮只改 padding。

共 **15 条**可执行项：P1 4 条、P2 8 条、P3 3 条。全部为增量改动，**无一条需要重做视觉体系**。

> ⚠️ 本报告是**设计评审快照**，不是待办清单本身。要落地的取舍请见 `deliverables/下一步勾选-UI评审收口.html`（勾选后生成裁定文本）。

> ✅ **执行状态（2026-11-17 当日，两批完成）**：
> - **批次一（已落地）**：V1 语义色 token 化、V2 CTA 带统一、R2 导航高度变量、H2 趋势图图例。
> - **批次二（已落地）**：V3 删 dark `theme-color` 声明、R1 断点收敛到 Tailwind 标准（1023/1024/767）、R3 补 1024–1099px 指标卡 2 列、I3 成功态 `role=status` + 焦点回退、H1 产品卡信息权重。
> - **H3 未改（证据推翻问题本身）**：逐字核对 10 语言后，`products.title`（"Our Products"/"产品中心"）与 `products.heading`（"Premium Hardware Solutions"/"优质五金解决方案"）**并非同义**，cases/news 同样（"Success Cases" vs "Selected Projects"、"Latest News" vs "All Updates"），且两者被 hero + 筛选条隔开、并不相邻。按裁定「同义才改」的条件，保留原样。评审原文对这一条判断有误，特此更正。
> - **批次三（已落地）**：I1 Download 筛选改为 URL 单一状态源（新增 `lib/download-query.ts` + 10 测试）、L1「更多筛选」面板移出 sticky、I2 详情页真灯箱（全屏 dialog + 焦点陷阱 + Esc/遮罩关闭）、L2 手机端底部常驻操作条、L3 hero 高度改 `svh` 自适应。
> - 验证：批次一 65 测试 + `next build` 33 路由全绿；批次二 77 测试全绿；批次三 113 测试（9 模块）全绿。三批 `tsc` 均 0 errors、`lint` 均 0 errors / 14 warnings（既有基线），批次一、三 `next build` exit 0 且新类（`.top-nav`、`svh`、`45vh`、`color-mix` 边框）已在构建 CSS 中确认生成。全部改动**未提交**。

---

## §1 问题总表

| 编号 | 维度 | 问题一句话 | 位置 | 级别 |
|---|---|---|---|---|
| L1 | 布局 | 手机展开「更多筛选」后吸顶区吞掉大半视口 | `ProductsClient.tsx:267-446` | P1 |
| I1 | 交互 | Download 筛选不入 URL，刷新/后退/分享全失效 | `DownloadClient.tsx:51-53` | P1 |
| V1 | 视觉 | 语义色 token 被 18 处 Tailwind 字面量绕过 | 8 文件 18 处 | P1 |
| H1 | 层级 | 产品卡 5 类元信息平铺，主次不分 | `ProductCard.tsx:155-190` | P1 |
| L2 | 布局 | 详情页主 CTA 在长页面底部，手机端无常驻操作条 | `ProductDetailClient.tsx:122,299` | P2 |
| L3 | 布局 | 首页 hero 固定 560px，小屏把 CTA 推到折叠线下 | `HomeClient.tsx:153` | P2 |
| I2 | 交互 | 详情页「放大」按钮只切 padding，名不副实 | `ProductDetailClient.tsx:135,143` | P2 |
| I3 | 交互 | 表单成功态无 `role=status`、焦点不回退 | `ContactClient.tsx:173-179`、`register/page.tsx` | P2 |
| V2 | 视觉 | CTA 带两套渐变实现（120deg vs 135deg） | `CtaBand.tsx` vs 5 页面 | P2 |
| V3 | 视觉 | `theme-color` 声明深色但无深色模式，移动端状态栏割裂 | `layout.tsx:58-61` | P2 |
| H2 | 层级 | 后台趋势图三系列无可见图例，颜色编码靠 `title` | `admin/page.tsx:33-37,229-250` | P2 |
| R1 | 响应式 | 断点不统一（640/767/800/1024/1100 五套并存） | `globals.css:844,1117,2239,2268,2580` | P2 |
| R2 | 响应式 | `sticky top-20` 硬编码 80px，导航高度变档即失效 | 4 列表页筛选条 | P2 |
| H3 | 层级 | 列表页 hero H1 与内容区 H2 语义重复 | `ProductsClient.tsx:259,453` 等 | P3 |
| R3 | 响应式 | 后台指标卡 768–1100px 区间仍 4 列，过窄 | `globals.css:2239-2242` | P3 |

---

## §2 布局合理性

### L1 · 手机端「更多筛选」展开后吸顶区吞掉大半视口（P1）

**现状**：四个列表页的筛选条用 `sticky top-20` 吸顶。产品页把「类目 chips + 更多筛选开关 + 搜索框 + 完整的更多筛选面板（6 个维度 + 尺寸表单）」全部放进了同一个 `<section>`（`ProductsClient.tsx:267-446`），整个区块一起吸顶。

**问题**：在 375×667 的手机上点开「更多筛选」，静态估算吸顶内容高度：类目行约 44px + 折叠开关 44px + 搜索框约 80px（表单 `flex-col`）+ 6 行维度 chips（每行至少 44px，含换行约 300px）+ 尺寸表单 44px + `py-4` 上下 32px ≈ **560px+，占视口 84%**。产品网格被完全挤出屏幕，用户必须滚动很长才能看到任何一个结果，且筛选时看不到结果变化。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 吸顶内容 | 全部筛选（含展开面板） | 只吸顶「类目一行 + 更多筛选按钮 + 搜索」约 170px |
| 展开面板 | 长在 sticky 容器里 | 移出 sticky 容器，作为普通流区块；或窄屏改底部抽屉 |
| 移动端结果可见性 | 展开后 0 张卡片可见 | 始终 ≥ 2 张卡片可见 |

**具体改动**：`ProductsClient.tsx` 把 `{showMoreFilters && (...)}`（329-444 行）挪出 `sticky` 的 `<section>`，下沉为结果区之前的兄弟节点；窄屏（`max-md`）给面板加 `max-h-[45vh] overflow-y-auto`；`showMoreFilters` 切换时用 `scrollIntoView` 把面板带入视口。cases/news 的筛选条只有一行 chips，不受影响。

**预期效果**：移动端筛选过程中始终能看到结果，减少"筛了却不知道筛出什么"的迷失；吸顶高度从 ~560px 降到 ~170px。

---

### L2 · 详情页主 CTA 在长页面底部，手机端无常驻操作条（P2）

**现状**：主图在桌面端 `lg:sticky lg:top-24`（`ProductDetailClient.tsx:122`），但信息栏不 sticky；「获取报价 / 定制 / 下载」三个操作在信息栏最下方 `mt-auto`（`:299`）。参数表 + 变体 + 定制提示把操作推到很后面。

**问题**：手机上主图占一屏、参数表占一屏，用户要滚 2–3 屏才看到「获取报价」。这是 B2B 询盘页，转化入口藏太深直接压低询盘率。桌面端主图 sticky 到底但操作栏不在视口内，同样要滚。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 主 CTA 位置 | 信息栏末尾，需滚动 2–3 屏 | 信息栏顶部紧跟标题出现；手机端追加底部 sticky 操作条 |
| 滚动到参数表时 | 无可用操作 | 底部「获取报价」始终可点 |

**具体改动**：把 `:299` 的操作块整体上移到 `:240` 标题之后、参数表之前（保留原处则复制一份仅窄屏显示）；窄屏加 `fixed bottom-0 inset-x-0 lg:hidden` 操作条，含「获取报价」主按钮 + 「定制」次按钮，给 `<main>` 加 `pb-24` 避免遮挡。复用 `.btn-primary`，不新建按钮档。

**预期效果**：询盘入口从"滚到底"变为"首屏可见 + 全程常驻"，缩短转化路径。

---

### L3 · 首页 hero 固定 560px，小屏把 CTA 推到折叠线下（P2）

**现状**：`HomeClient.tsx:153` 用 `min-h-[560px] ... lg:min-h-[520px]`， hero 内容是 eyebrow + H1 + 描述 + 两个按钮（`:160-174`）。

**问题**：iPhone SE（375×667）可用高度约 667 − 浏览器 chrome ≈ 560px，hero 正好吃满，两个 CTA 落在折叠线附近甚至以下；而 hero 是 `flex items-center`，内容整体居中，底部按钮被切的风险更高。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| hero 高度 | `min-h-[560px]` 固定 | `min-h-[min(560px,88svh)]`，内容按 `pb` 留安全区 |
| 小屏 CTA | 折叠线附近 | 首屏内可见 |

**具体改动**：`HomeClient.tsx:153` 改为 `min-h-[min(560px,88svh)] lg:min-h-[520px]`；`:158` 容器 `py-hero`（96px）在窄屏改 `py-16`（64px，已有 `--space-16` 档）。列表页 hero 的 `min-h-[340px]` 同理可改 `min-h-[min(340px,62svh)]`。

**预期效果**：首屏就能看到主 CTA；不牺牲大屏的视觉留白。

---

## §3 交互体验

### I1 · Download 筛选不入 URL，刷新/后退/分享全失效（P1）

**现状**：`DownloadClient.tsx:51-53` 用 `useState` 管 `activeCategory` / `searchQuery`。而 products、cases、news 三个列表页都是「URL 是唯一状态源」（见 `ProductsClient.tsx:84-91` 注释）：筛选走 `<Link>` / `router.push` 改 URL → 服务端重取数 → 前进后退天然可用。

**问题**：Download 页是四个列表页里唯一的例外。用户在下载中心筛「视频」+ 搜关键词后：刷新回到全部、浏览器后退不会撤销筛选、无法把筛选结果发给同事。这是**同一产品内四个同类页面行为不一致**，用户会把偶然一次失效归因为"这站筛选坏了"。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 状态载体 | 组件内 `useState` | URL query（`?category=&q=`） |
| 刷新 | 丢失 | 保留 |
| 后退 | 不撤销筛选 | 撤销 |
| 分享链接 | 不带筛选 | 可分享 |

**具体改动**：用 `useSearchParams()` 读 `category` / `q` 作为唯一状态源；category chips 改 `<Link href={downloadFilterPath(...)}>`；搜索框 `onSubmit` 走 `router.push`；保留 `isVideo` 的本地预览态（`previewVideo` 是弹层状态，不该入 URL）。新增 `lib/download-query.ts` 的 `downloadFilterPath()` 与白名单校验，避免非法 category 入 URL。注意：download 资源是前端静态数组（`resources`，`:16-22`），筛选本身不需要服务端取数——这里统一的是**状态载体**，不是数据来源。

**预期效果**：四个列表页交互一致；筛选可分享、可后退、可刷新。

---

### I2 · 详情页「放大」按钮只切 padding，名不副实（P2）

**现状**：`ProductDetailClient.tsx:143` 的 `zoomed` 状态只把主图 className 从 `object-contain p-8` 切成 `object-contain p-4`（`:135`），按钮 `aria-label` 是「放大 / 缩小」（`productDetail.zoomIn/zoomOut`）。

**问题**：图像本身尺寸不变，只是内边距从 32px 变 16px——视觉上略大一点点，与「放大镜」的心智模型不符。用户点了会疑惑"放大在哪里"。这是**文案承诺与视觉反馈不一致**，属于典型的"看起来能点、点了没发生预期的事"。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 点击「放大」 | padding 32→16px | 打开全屏灯箱，图片按 contain 铺满视口 |
| 关闭方式 | 再点同一按钮 | Esc / 点遮罩 / 关闭按钮（复用 `useFocusTrap` + 背景锁滚） |
| 语义 | zoomIn/zoomOut 开关 | `aria-haspopup="dialog"` + `aria-expanded` |

**具体改动**：两条路选一——(a) 做真灯箱：复用 `DownloadClient` 的 `previewDialogRef` + `useFocusTrap` + `body.overflow` 锁滚那一套（`DownloadClient.tsx:59-111`），新增一个全屏 `<div role="dialog">`；(b) 低成本修正：把按钮语义改为「适应/填充」并配 `aria-pressed`，让用户知道这是显示模式切换而非放大。**推荐 (a)**，因为产品图是详情页核心资产。

**预期效果**：按钮名实相符；放大后能真正看清五金细节（这是采购商看样的关键动作）。

---

### I3 · 表单成功态无 `role=status`、焦点不回退（P2）

**现状**：`ContactClient.tsx:173-179` 提交成功后把整个表单替换成成功卡片，但没有 `role="status"` / `aria-live`；`resetForm()`（`:76`）重建表单后焦点不落到任何字段。register 页成功态（`register/page.tsx:94-102`）同样。

**问题**：读屏用户在 SPA 内提交后不会自动听到"提交成功"——替换内容不在 live region 里；点「再发一条」后焦点停在已被卸载的按钮上，只能从头 Tab。项目在错误态上做得很足（`AuthErrorBanner` 有 `role="alert"`、`AuthField` 有 `aria-describedby`），**成功态是唯一缺口**。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 提交成功 | 视觉变化，读屏静默 | `<div role="status">` 包成功卡片，自动播报 |
| 点「再发一条」 | 焦点丢失 | 焦点移到 `#name`，`scrollIntoView` |

**具体改动**：成功卡片容器加 `role="status"`；`resetForm` 末尾用 `requestAnimationFrame(() => document.getElementById('name')?.focus())`；register 页对应改到邮箱/密码字段。与 `globals.css:337` 表单默认焦点环规则天然协同。

**预期效果**：读屏用户能确认提交成功；键盘用户"再发一条"后可直接输入。

---

## §4 视觉一致性

### V1 · 语义色 token 被 18 处 Tailwind 字面量绕过（P1）

**现状**：设计系统定义了完整语义色对——`--warning #B54708` / `--warning-soft #FEF0C7`、`--success #067647` / `--success-soft #DCFAE6`、`--danger #B42318` / `--danger-soft #FEE4E2`（`globals.css:21-26`，`lib/design.ts:19-24`）。落地时实测是 **8 个文件 18 处**（评审初稿只数到 5 文件 10+ 处，`AuthErrorBanner` / `AuthField` / `EmailCaptureModal` 三个文件是落地 grep 时补出的）：

| 文件:行 | 现状 | 应改为 |
|---|---|---|
| `download/DownloadClient.tsx:232` | `bg-amber-50 border-amber-200 text-amber-700` | warning token |
| `contact/ContactClient.tsx:175` | `bg-emerald-50` + `text-emerald-600` | success token |
| `contact/ContactClient.tsx:187` | `bg-amber-50 border-amber-100 text-amber-700` | warning token |
| `register/page.tsx:94-102` | `bg-emerald-50/100`、`text-emerald-600/800`、`bg-amber-50/100`、`text-amber-700` | success / warning token |
| `products/[id]/ProductDetailClient.tsx:288-290` | `border-amber-200 bg-amber-50`、`text-amber-700` | warning token |
| `products/ProductsClient.tsx:439` | `text-red-700` | `text-[var(--danger)]` |
| `components/auth/AuthErrorBanner.tsx:17` | `bg-red-50 border-red-100 text-red-700` | danger token |
| `components/auth/AuthField.tsx:26,30` | `text-red-400` / `text-red-500` | `text-[var(--danger)]` |
| `components/EmailCaptureModal.tsx:175-204` | `bg-emerald-50/amber-50/red-50` + 对应 text | success / warning / danger token |
| `components/FileUpload.tsx:493` | `bg-red-500 hover:bg-red-600`（删除按钮） | danger token + color-mix hover |

**问题**：换品牌语义色时要改 18 处且守卫不会提醒（`design.test.ts` 守了 gray/radius/zinc-400/accent，但没守 warning/success/danger）。字面量的色阶（amber-50 #FFFBEB）与 token（#FEF0C7）**可见地不同**——同一站的"提示/成功/错误"底色深浅不一。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 语义色来源 | token + 18 字面量两套 | 只有 token 一套 |
| 换色影响 | 改 8 文件、易漏 | 改 3 个变量 |
| 守卫 | 无 | 已加禁字面量规则（含自检 + 变异验红） |

**具体改动（已落地）**：18 处全部替换为 `bg-[var(--warning-soft)]` / `text-[var(--warning)]` 一类任意值；带边框的提示条用 `border-[color-mix(in_srgb,var(--warning)_30%,transparent)]`（`color-mix` 已在 globals.css 用过，构建产物实测生成正确 CSS）；删除按钮 hover 用 `color-mix(...,_85%,#000)` 加深。`lib/design.test.ts` 新增 `SEMANTIC_COLOR_LITERAL` 守卫，带**自检**（坏样例必须匹配）+ 好样例不误报，变异验红确认只红在目标用例。注意 admin 的 `--warning` 已在 `.admin-dark` 重声明，token 方案在前后台都能跟随各自主题。

**预期效果**：语义色真正单一真相；警示/成功/错误在 10 个语言、两套主题下观感一致。

---

### V2 · CTA 带两套渐变实现（P2）

**现状**：`CtaBand.tsx:17` 的组件用 `.cta-band`（`globals.css:311`，`linear-gradient(120deg, ink → ink-soft → accent-deep)`）；另有 5 个页面直接写 `bg-gradient-to-br from-ink via-ink-soft to-accent-deep`（Tailwind `to-br` = 135deg）：`about/AboutClient.tsx:113`、`cases/CasesClient.tsx:248`、`download/DownloadClient.tsx:271`、`news/NewsClient.tsx:337`、`series/[slug]/page.tsx:293`。

**问题**：同一个"转化引导带"组件，两处渐变角度差 15°，色停位置也不同（120deg 中间停在 55%）。并排看不出问题，但滚动对比时深浅走向相反——**品牌动作带在站点内不是同一个东西**。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 渐变 | 120deg（CtaBand）+ 135deg（5 页） | 统一 `.cta-band` 一套 |
| 改动点 | 6 处 | 5 处换成组件，组件 0 改 |

**具体改动**：5 个页面把内联 `<section className="bg-gradient-to-br ...">` 换成 `<CtaBand title=... subtitle=...>`。若某页需要不同按钮组，给 `CtaBand` 加 `children` 插槽即可（组件已支持 children，见 `CtaBand.tsx`）。改完在 `lib/design.test.ts` 加守卫：公开页不得再出现 `from-ink via-ink-soft to-accent-deep` 字面量。

**预期效果**：全站 CTA 带视觉统一；后续调色只改一处。

---

### V3 · `theme-color` 声明深色但无深色模式（P2）

**现状**：`layout.tsx:58-61` 声明两套 `theme-color`：`(prefers-color-scheme: light) → #F3F6F8`、`dark → #12161A`。全仓 grep 确认：**没有任何深色模式实现**——无 `prefers-color-scheme` CSS 媒体查询（除这里）、无 `.dark` 类、无 `dark:` 工具类、`html` 无主题切换。

**问题**：Android Chrome / Safari 会按 `prefers-color-scheme` 把浏览器地址栏、状态栏染成声明的颜色。系统深色模式的用户看到的是**近黑色浏览器 chrome + 纯白页面主体**，标签切换时割裂感强烈；PWA 用户更明显（`apple-mobile-web-app-status-bar-style: black-translucent` 已设）。这是"声明了一个不存在的能力"。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| theme-color | light/dark 两套 | 只保留浅色一套（推荐）；或补齐深色主题 |
| 深色系统用户 | 黑 chrome + 白页面 | chrome 与页面同为浅色 |

**具体改动**：**推荐低成本方案**——删除 `theme-color` 数组的 dark 项，只留 `{ media: '(prefers-color-scheme: light)', color: '#F3F6F8' }`（甚至可不加 media 直接 `themeColor: '#F3F6F8'`）。若产品确需深色模式，则是独立大项目（前后台两套 token 都要加 `dark` 变体），应单独立项，**不要在本批顺手做**。

**预期效果**：消除移动端 chrome 与页面的割裂；不引入半吊子深色主题。

---

## §5 信息层级

### H1 · 产品卡 5 类元信息平铺，主次不分（P1）

**现状**：`ProductCard.tsx:155-190` 底部元信息行把 SKU（`:141` 单独一行）、材质链接、表面处理、subtype、「查看详情」全部塞进 `flex flex-wrap justify-between`，材质/表面处理/subtype 都是 `text-xs text-[var(--slate)]`，视觉权重相同。标题 `text-base`、描述 `text-[13px]`。

**问题**：采购商扫卡片时最关心的是**型号（SKU）和材质**，但 SKU 用 11px、材质用 12px、表面处理也是 12px——三个不同重要度的信息用了近似权重，而"查看详情"这个次要动作反而是加粗强调色。信息层级与用户任务优先级相反。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| SKU | 11px 强调色，独立行 | 保持强调色但升到 12px + `tabular-nums`，作为识别主键 |
| 材质 | 与表面处理同权重 12px | 唯一带下划线的可点元信息，权重最高 |
| 表面处理/subtype | 同权重 12px | 降为 `text-[var(--muted)]` 11px 次级 |
| 查看详情 | 加粗强调色 | 保留（它是行动号召，不是元信息） |

**具体改动**：`ProductCard.tsx:157` 的容器里把材质 `Link` 维持 `text-[var(--slate)]`，把 `:178` finishLabel 与 `:179` subtype 改成 `text-[11px] text-[var(--muted)]`；SKU（`:142`）从 `text-[11px]` 升 `text-caption`（12px）+ `tabular-nums`。不新增 token，不破坏 `ProductCard.test.tsx` 锁定的 3 焦点顺序。

**预期效果**：扫卡时先看到型号与材质（采购决策关键信息），次级规格退居背景。

---

### H2 · 后台趋势图三系列无可见图例（P2）

**现状**：`admin/page.tsx:33-37` 定义 `TREND_SERIES`（产品/联系/用户，三色），`:229-250` 渲染柱状图，每根柱只有 `title` 属性悬停显示"系列: 值"。图表容器 `aria-hidden="true"`，下方有数据表承载可访问内容。

**问题**：**可访问性做对了**（图表 aria-hidden + 数据表兜底），但**视觉用户看不懂颜色**——三色柱子没有任何可见图例，必须逐根 hover 才知道哪个颜色代表什么。这是视觉信息层级缺失，不是 a11y 缺陷。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 颜色含义 | 靠 hover `title` | 图表上方一行可见图例（色块 + 名称） |
| 读屏 | 数据表 | 不变 |

**具体改动**：在 `admin/page.tsx:229` 柱状图前加 `<ul className="flex gap-4 ...">`，遍历 `TREND_SERIES` 输出 8px 圆角色块（用 `series.color`）+ `series.label`。复用现有 `.admin-*` 样式，不引入新组件。

**预期效果**：一眼读懂趋势图；无需逐根悬停。

---

### H3 · 列表页 hero H1 与内容区 H2 语义重复（P3）

**现状**：产品页 hero `h1 = products.title`（`ProductsClient.tsx:259`），内容区 `h2 = products.heading`（`:453`）；cases 页同样 `cases.title` + `cases.heading`（`CasesClient.tsx:84,140`）；news 页同理。

**问题**：翻译文案里两者往往都是"产品/案例/新闻"一类词，连着两个大标题（H1 36–52px、H2 26–30px），信息上重复、视觉上打架，用户不确定哪个才是页面主题。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 内容区标题 | 再写一个同义大标题 | 改为结果描述（"共 X 款产品" / eyebrow 小字） |
| H1/H2 层级 | 扁平重复 | H1 定主题、H2 定结果 |

**具体改动**：把 `ProductsClient.tsx:453` 的 `<h2>{t('products.heading')}</h2>` 换成 `<h2 className="text-body-sm font-medium text-[var(--muted)]">{t('products.showing', {...})}</h2>` 或直接用 eyebrow 样式；cases/news 同样处理，i18n 键复用现成的 `showing/showingCount`。**注意**：这属于文案层调整，要先确认各语言 `heading` 与 `title` 是否真的同义（部分语言可能不同）。

**预期效果**：标题层级清晰，减少视觉噪音。

---

## §6 响应式适配

### R1 · 断点不统一：五套断点并存（P2）

**现状**：`globals.css` 出现 5 个断点：`640px`（`:844`）、`64rem=1024px`（`:1117`）、`1100px`（`:2239`）、`767px`（`:2268`）、`800px`（`:2580`）；而 Tailwind 标准是 sm=640 / md=768 / lg=1024 / xl=1280。

**问题**：`800px` 和 `1100px` 不是标准断点，导致临界宽度出现两套规则打架的窄区间。例如 768–800px 之间：Tailwind 的 `md:` 已生效（CTA 横排），但登录页 CSS 仍按单列（`max-width:800px`）；1024–1100px 之间：`lg:` 侧栏已显示，但指标卡还是 4 列。维护时"到底看 CSS 还是看 Tailwind"没有答案。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 断点集合 | 640/767/800/1024/1100 | 640/768/1024/1280（Tailwind 标准） |
| 临界区 | 3 个错位区间 | 0 |

**具体改动**：`:2580` `max-width:800px` → `max-width:767px`（与 `:2268` 合并为一条媒体查询）；`:2239` `max-width:1100px` → `max-width:1023px`；`:1117` `min-width:64rem` → `min-width:1024px`（或用 `lg` 工具类替代）；`:844` 的 `640px` 与 `:2268` 的 `767px` 保留但注释说明各自对应 sm/md。改完用浏览器在 640/768/1024/1280 四个宽度截图抽查。

**预期效果**：断点收敛；临界宽度行为可预测。

---

### R2 · `sticky top-20` 硬编码 80px，导航变档即失效（P2）

**现状**：products / cases / news / download 四个列表页筛选条都写 `sticky top-20`（80px）。源码注释解释了 80px = 导航栏滚动态 `py-3`（12px）+ `h-14`（56px）+ 12px（`ProductsClient.tsx:265-266`）。

**问题**：这个 80px 是**手算并硬编码**的。导航栏高度一旦调整（如改 `h-14`→`h-16`、加高滚动态 padding、或 L3 改 hero 时动到导航），四个页面会同时出现筛选条被压在导航下——项目历史上已经踩过一次（注释写"此前是 top-16 会被压住"）。这是"同一个值抄四遍"的典型漂移风险。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 吸顶偏移 | 4 页各写 `top-20` | 一个 CSS 变量 `--nav-height` |
| 导航改高 | 改 4 页 | 改 1 个变量 |

**具体改动**：`globals.css:3` 的 `:root` 加 `--nav-height: 80px;` 并在 `@theme inline` 映射为 `--spacing-nav: var(--nav-height)`；四处 `top-20` 改 `top-nav`（Tailwind v4 自定义 spacing 可用 `top-nav`）；`scroll-mt-24` 可改为 `scroll-mt-[calc(var(--nav-height)+16px)]`。同步在 `lib/design.test.ts` 加守卫：公开页不得再写 `sticky top-20`。

**预期效果**：导航高度单一真相；改导航不再连带改四个页面。

---

### R3 · 后台指标卡 768–1100px 区间仍 4 列（P3）

**现状**：`globals.css:2239-2242` 在 `max-width:1100px` 才把 `.admin-metrics` 改为 `1fr 1fr`（2 列）。而 `lg`（1024px）以上侧栏已展开占 224px。

**问题**：1024–1100px 宽度区间，主区实际只有 800–876px，4 张指标卡每张约 190px，卡片内的标签 + 大数字 + 变化描述（`admin/page.tsx:167-169`）会挤压换行。宽度刚过 1024 的用户看到的是最差的布局。

**优化前 → 优化后**：

| | 优化前 | 优化后 |
|---|---|---|
| 768–1023px | 2 列（侧栏折叠） | 2 列，不变 |
| 1024–1100px | 4 列，卡片过窄 | 2 列 |
| ≥1100px | 4 列 | 4 列 |

**具体改动**：把 `:2239` 的 `max-width:1100px` 拆成两条：`max-width:1023px` 处理所有窄屏规则；`min-width:1024px and max-width:1099px` 单独把 `.admin-metrics` 设 `grid-template-columns: 1fr 1fr`。或随 R1 一起把断点收敛后统一处理。

**预期效果**：消除侧栏已展开但卡片仍 4 列的错位区间。

---

## §7 有意设计，不列为问题（对照用）

评审中刻意**没有**把以下项当成缺陷——它们都有守卫或注释解释，属于已裁定的取舍：

- **产品卡 3 个焦点停靠点**（材质链接 → 定制按钮 → 整卡链接）：`ProductCard.tsx:37-43` 明确是有意的可发现性设计，`ProductCard.test.tsx` 锁定形状。
- **逻辑属性 / RTL 全站使用**：`ml/mr → ms/me`、`left/right → start/end`，`lib/rtl.test.ts` 守。
- **灰阶只有 zinc、圆角两档、标题 600、图标 bold**：`lib/design.test.ts` 守，改动会红。
- **10 语言不做多语言 SEO**：`layout.tsx:95-106` 的 OP-23 口径，理由充分。
- **视频字幕只做 zh + en**：`HomeClient.tsx:32-37`，10 语言 = 30 份维护量，取舍合理。
- **下载资料走邮箱闸门**：`DownloadClient.tsx:113-116`，B2B 线索捕获business 需求。
- **两套登录页（前台 10 语言 / 后台中文）**：面向不同受众（买家 vs 员工），视觉分化是有意的。
- **后台锁中文 LTR**：`admin/layout.tsx:58-80`，避免后台文案被 RTL 镜像。

---

## §8 建议批次与验收口径

### 批次建议（按"改一处、收益一片"排序）

1. **第一批（低风险、高一致）**：V1 语义色 token、V2 CTA 统一、R2 导航变量、H2 图例——都是替换 + 加守卫，不动交互骨架。
2. **第二批（交互契约）**：I1 Download 入 URL、I3 成功态播报、I2 放大灯箱。
3. **第三批（布局与响应式，需视觉回归）**：L1 吸顶筛选、L2 底部操作条、L3 hero 高度、R1/R3 断点。

### 验证口径（分层，不全量）

- 每改一个文件 → 只跑对应测试文件，如 `cd klearvoy-web && npx vitest run lib/design.test.ts`（十几秒）。
- 一批完成 → 跑快档门禁：`npx tsc --noEmit && npm run lint`（判据：0 errors；warnings 为既有基线，不修）。
- **全量 `npm run test` 只在收口/发版时跑**（用户既定节奏）。
- 断点类改动（R1/R3）额外做 375 / 768 / 1024 / 1440 四宽度人工截图抽查；`html_validation` 原则：确认达标即交付，不反复截图。

### 复现与自查命令

```bash
# 语义色字面量残留（V1）：预期改完后为空
grep -rnE "amber-[0-9]|emerald-[0-9]|text-red-[0-9]" klearvoy-web/app klearvoy-web/components --include="*.tsx" | grep -v ".test."

# CTA 内联渐变残留（V2）：预期改完后为空
grep -rn "from-ink via-ink-soft to-accent-deep" klearvoy-web/app --include="*.tsx"

# theme-color 深色声明（V3）：确认是否与深色模式实现匹配
grep -n "prefers-color-scheme" klearvoy-web/app/layout.tsx klearvoy-web/app/globals.css

# 吸顶硬编码（R2）：预期改完后无 sticky top-20
grep -rn "sticky top-20" klearvoy-web/app --include="*.tsx"
```

---

## 附：本报告的可信度边界

- **无浏览器实测**：评审基于源码通读与静态核算（高度、断点、渐变角度）；报告里的百分比（如"84% 视口"）是静态估算，落地前应在实际设备截图确认。**没有**用无头浏览器逐像素采样，因此不报具体对比度数值。
- **未跑测试**：本报告纯只读，未改动代码，也未执行验证链；§8 的命令是给落地者的验收口径。
- **问题优先级是设计判断**：P1/P2/P3 按"对转化/一致性/维护成本的影响"排序，非实测数据驱动；最终取舍以 `deliverables/下一步勾选-UI评审收口.html` 的用户裁定为准。
- **与既有报告的关系**：`Klearvoy-过度设计与缺陷设计审查-2026-10-26.md` 聚焦抽象与缺陷设计（后端为主），本报告聚焦前台/后台的视觉与交互，两者不互相覆盖。
