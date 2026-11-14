# Klearvoy 硬件 - 设计系统

> **口径的事实源**：`app/globals.css`（token 与 `.btn-*` 档位）、`lib/design.ts`（复用取值）、
> `lib/design.test.ts`（守卫）、`lib/rtl.test.ts`（方向口径守卫）。
> 本文档是**说明性**的：与源码不一致时以源码为准。
> **最后同步**：2026-11-04（间距 4/8 与 H1–Caption 阶梯；首页区块从 128px 收到 96px。青砚 Ink / Celadon / Surface 不变）。

## 设计理念

专业、现代和简约，专注于展示高质量的五金家具产品。
两条刻意的取舍，改动时别退回：

1. **内容页避开居中三栏**：新闻、案例、关于我们用左对齐 hero、3:2 分栏、横卡双列。
   **产品目录是例外**：列表、系列落地页和详情「相关产品」用样卡 v4 的竖卡网格
   （图在上；手机 1 列、窄屏 2 列、桌面 3 列）。横卡再排成多列会把图和文案挤在一起。
2. **单色 zinc + 青瓷刻线**：全站只有一条灰阶色带（zinc）。品牌强调色是青瓷
   `#4F7F72`（样卡「青砚 · Celadon Ink」），以刻线 / 当前导航的形式出现。
   主操作按钮走 Ink `#12161A`。黄铜 `#C4A484` 与后台蓝色主色已退出。

## 配色方案

### 灰阶：只有 zinc 一条色带

冷灰 `gray-*`（Tailwind 默认灰，偏蓝）整套已删除。混用的破绽很小但很显眼——
`gray-900` (#111827) 与 `zinc-900` (#18181B) 的亮度对比度只有 **1.0:1**，
并排看才看得出"页脚单独发蓝"。

| 用途 | 取值 |
|---|---|
| 最深底（hero / 深色区块） | `zinc-950` `#09090B` |
| 深色底 / 页脚 / Navbar | `zinc-900` `#18181B` |
| 深色底上的抬升元素 | `zinc-800` `#27272A` |
| 深色底上的次要文本 | `zinc-400` `#A1A1AA`（对 zinc-900 约 6.6:1） |
| 正文 | `zinc-600` `#52525B` |
| 次要文本 / 表单图标（浅底） | `zinc-500` `#71717A`（白底 4.83:1，过 AA） |
| 浅底 / 卡片 | `zinc-50` `#FAFAFA` |
| 边框 | `zinc-200` `#E4E4E7` |
| 主色（按钮/标题） | Ink `#12161A`（`--ink` / `.btn-primary`） |

> ⚠️ 浅底上**不要**用 `zinc-400`（白底仅 2.56:1，不达 AA）。深底上可以用。

### 强调色（青瓷 Celadon）

色值以样卡 v3 与 `app/globals.css` 为准：

- `--ink: #12161A` / `--ink-soft: #1E262D` —— 主操作、深色字。
- `--accent: #4F7F72` —— 青瓷。用于 eyebrow 刻线、导航下划线、当前态。
- `--accent-hover: #3F6A5F`，`--accent-deep: #2F5249`（深字），`--accent-soft: #D9E8E3`。
- `--danger: #B42318`，`--success: #067647`，`--warning: #B54708`。
- 正文次级 `--slate: #3A4550`，辅助 `--muted: #6B7785`。
- 表面 `--surface: #F3F6F8`，抬升 `--surface-raised: #FFFFFF`，边框 `--border: #D5DCE3`。

后台不再另设蓝色主色。`--admin-blue` / `--admin-cyan` 只是旧名字，值等于 `--accent`。

后台列表在 `<md`（768px）以下改成卡片：产品、案例、新闻、联系、用户、字典、操作日志，以及文件库的列表模式。桌面仍是表格。侧栏是 Ink 深底（样卡 v4），按「内容 / 系统」分组；主区是 Surface。顶栏的账号名和「退出」在窄屏常显，不靠悬停才出现。配色继续用 Ink / Celadon / Surface。圆角类名仍只有 `rounded-full` / `rounded-2xl`，不照搬样卡的 6px / 10px。

**青瓷填充上不要用 zinc-900**（约 3.89:1）。白字约 4.55:1。主操作用 Ink + 白字（约 18:1）。
深色底上的青瓷字（`text-accent`）约 3.99:1，正文改用 `text-accent-soft` 或白字。

### 语义色

- 成功：`bg-emerald-50` + `text-emerald-600`
- 警告：`bg-amber-50` + `border-amber-100` + `text-amber-700`
- 错误：`bg-red-50` + `border-red-100` + `text-red-700`

### 徽章 / 标签

**单色**：`bg-zinc-100 text-zinc-700`（唯一取值，见 `lib/design.ts` 的 `BADGE_STYLE`，
案例页行业标签与新闻页分类标签共用）。
行业/分类信息由徽章**文字**承载，颜色不承载访客需要的信息——六彩 pastel 已删除。

## 字体系统

### 字体家族

- **展示 / UI**：Sora（`--font-display`，标题、`.btn-*`、导航）。
- **正文 / 中文**：Noto Sans SC（`--font-body`）。
- **回退**：Inter 仍加载，覆盖 Sora 与 Noto Sans SC 都没有的西里尔、阿拉伯文与希伯来文。
- `--font-heading` 已删除，标题走 `--font-display`。

### 字号（H1–Caption）

事实源是 `lib/design.ts` 的 `TYPE_SCALE` 与 `app/globals.css` 的 `--type-*`。
页面用对应的 Tailwind 映射，不要再写 `text-5xl` / `text-7xl` / `text-[13px]` 这类游离字号。

| 档 | 变量 | 类名 | 尺寸 | 用在 |
|---|---|---|---|---|
| H1 | `--type-h1` | `text-h1` | 36–52px（`clamp`） | 首页与列表页 hero，同一档 |
| H2 | `--type-h2` / `--type-h2-lg` | `text-h2` / `md:text-h2-lg` | 26px / 30px | 区块与列表标题 |
| H3 | `--type-h3` | `text-h3` | 22px | 后台页题 |
| H4 | `--type-h4` | `text-h4` | 18px | 卡片级标题 |
| Body | `--type-body` | `text-body` | 16px | 长文、前台正文 |
| Body sm | `--type-body-sm` | `text-body-sm` | 14px | 界面正文、导航、后台默认字号 |
| Caption | `--type-caption` | `text-caption` | 12px | 眉题、表头、页脚栏目标题 |

根字号仍是 16px。后台 `.admin-dark` 默认 `font-size: var(--type-body-sm)`，密排界面不再继承 16px。
产品竖卡上的 10 / 11 / 13px 是样卡 v4 的卡片微排版，停在 Caption 之下，这一批不改。

### 字重

- **标题：600**（`font-semibold`，base 层已设，通常不必再写）
- 正文 400、强调 500、品牌字标 700（`KLEARVOY` 字标是例外，不是标题）

> base 层曾写 700，但六个主页面几乎每处标题都又用 `font-semibold` 覆盖回 600——
> 等于 base 只在"忘了写覆盖"的地方生效，那种地方恰好最难被发现。现在 base 就是事实标准。
> 后台 admin 的页题仍用 700，字号改走 H3（22px）。字重是密集工具界面的约定，不跟前台的 600 合并。

## 档位（改设计时先看这一节）

| 维度 | 档位 | 说明 |
|---|---|---|
| 灰阶 | `zinc` 一条 | 冷灰 `gray-*` 已删 |
| 圆角 | **前台类名两档；后台按样卡四档** | 前台：`rounded-full`（胶囊/圆形/徽章/小元素）、`rounded-2xl`（卡片/面板/输入框/按钮/缩略图，16px）。后台：导航/缩略图/行内小按钮 6px，按钮与输入 10px，纸面与卡片 16px |
| 间距 | **4/8** | 4、8、12、16，之后 24、32、40、48、64、80、96。见下 |
| 图标字重 | `weight="bold"` | 统一在 `components/icons` 里，页面不再手写图标；调用点不得自传 `weight` |
| 标题字重 | 600 | 见上 |
| 按钮 | `.btn-primary` / `.btn-secondary` / `.btn-ghost-dark` | 见下 |

### 间距（4/8）

事实源是 `lib/design.ts` 的 `SPACING` 与 `--space-*`。4px 为基，16px 之后按 8px 走，不设 20 / 28 / 36。

| 语义 | 变量 | 类名 | 像素 | 用在 |
|---|---|---|---|---|
| shell | `--space-shell` | `p-shell` | 24 | 后台主区（窄屏） |
| shell lg | `--space-shell-lg` | `lg:p-shell-lg` | 32 | 后台主区（`lg` 起） |
| block | `--space-block` | `py-block` | 64 | 页脚、新闻置顶 |
| section-list | `--space-section-list` | `py-section-list` | 80 | 产品 / 案例 / 新闻列表内容区 |
| hero / section | `--space-hero` / `--space-section` | `py-hero` / `py-section` | 96 | 内页 hero 内边距；首页区块（从 128 收到这一档） |

导航栏高度仍按 `py-3` + `h-14` 校准（`NAV_OFFSET_CLASS`），这一批不动。

### 圆角

样卡是 6 / 10 / 16 / pill。前台类名不跟着拆成四档——那会把公开页的卡片、按钮、输入框一起改圆。
变量名是 `--kv-radius-sm|md|lg|pill`（6 / 10 / 16 / 999）。不叫 `--radius-*`：Tailwind v4 的 `rounded-*` 已经占用那组名字。

- 前台容器与控件：`rounded-2xl` = `--kv-radius-lg`（16px）。公开页按钮仍走这个变量，命中区仍是 44px。
- 后台按样卡：导航链接、缩略图、行内小按钮 `--kv-radius-sm`（6px）；按钮、筛选芯片、输入 `--kv-radius-md`（10px）；`.admin-paper` / `.admin-card` 仍是 `--kv-radius-lg`（16px）。`.admin-card` 原先的 20px 收到 16px。
- 胶囊与圆：`rounded-full` = `--kv-radius-pill`。
- 新代码不要再写 20px 或其他游离半径。

**关于圆角的一个实现细节**：对很小的元素（20×14 的旗帜、10×10 的图例点、32×32 的分页页码），
`rounded-2xl` 与 `rounded-full` 的**渲染结果完全相同**——CSS 会把超出半边的圆角按比例压回去
（`border-radius: 16px` 落在 20×14 的盒子上，实际用值就是 7px）。这类元素取 `rounded-full`
只是把意图写明白，不是视觉改动。

## 组件

### 按钮

三档工具类定义在 `app/globals.css` 的 `@layer components`，都带 **44px 最小命中区**
（WCAG 2.5.5）与 **focus-visible 焦点环**——这两件事此前散落在各调用点，且 33 处主 CTA 漏了焦点环。

```tsx
// 主按钮：深色实底
<Link href="/contact" className="btn-primary">联系我们</Link>

// 次按钮：白底描边（浅色区块）
<Link href="/download" className="btn-secondary">下载目录</Link>

// 深色底上的次要动作：透明底 + 浅描边
<Link href="/contact" className="btn-ghost-dark">联系我们</Link>
```

放在 `@layer components` 是有意的：Tailwind v4 的层序是
`theme → base → components → utilities`，所以 `className="btn-secondary bg-white"` 里的
`bg-white` 仍能覆盖组件类，不会出现"工具类改不动组件类"。

### 产品卡片

竖卡（样卡 v4）：图在上（4:3，贴齐卡片上沿），型号（青瓷 `text-accent`）、标题、简介在下。
系列名是图上的深色胶囊，不是六彩徽章。「查看详情」始终可见（青瓷深字 `text-accent-deep`），
不靠悬停才出现——触屏没有 hover。整卡可点（stretched link 铺满卡片，"定制"按钮
`relative z-10` 且 `w-full` 压在其上）；文本列**不加** `justify-center`，操作簇用
`mt-auto` 钉到底部——否则栅格里一行卡片的操作会随描述长短高低不齐。

网格类是 `productCardGridClassName`（`components/products/product-card-grid.ts`，卡片再导出）：
`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`。列表、相关推荐、系列页、列表骨架共用。

### 弹窗

统一口径：`bg-white rounded-2xl` 容器 + `useFocusTrap`（焦点陷阱 + 关闭归还焦点）+
ESC 关闭 + **打开期间锁定 `body` 滚动**（保存原值再还原）。
`EmailCaptureModal` 与 `CasesClient` 的案例弹窗共用同一套实现，不要各写一份。

## 布局模式

### 英雄区块

- 全屏高度背景图 + 深色遮罩，左对齐内容、白色文字
- 青瓷刻线 eyebrow（`h-[3px] w-12 bg-accent`）作为视觉起点
- 两个行动按钮：`btn-secondary` + `btn-ghost-dark`
- 高度用 **`min-h-dvh`**（不是 `min-h-screen`——`100vh` 在移动端会被地址栏遮住底部）

### 区块

- 容器 `max-w-7xl`。首页区块 `py-section`（96px，从 `py-32` / 128px 收一档）；列表内容区 `py-section-list`（80px）
- 非对称：3:2 图文分栏、新闻/案例的横卡双列。产品目录用竖卡 1/2/3 列网格（见「产品卡片」）

### 导航栏的透明态（按路由登记）

导航栏未滚动时透明、内容全是白字，这套写法**只在"背后是深色 hero"时成立**。

- 事实源：`lib/navTheme.ts` 的 `DARK_HERO_ROUTES`（7 个路由：`/`、`/about`、`/products`、
  `/cases`、`/news`、`/contact`、`/download`）。**实底是默认**，透明是登记在名单里的特权。
- **为什么默认实底**：反过来写（默认透明、浅色页开例外）的话，新页面忘了登记就会坏
  ——而且是"导航栏看不见"这种不报错、只在特定页面出现的坏法。默认实底后，忘了登记
  只是"不够飘逸"。实测白字落 `#f9fafb` 上只有 **1.03:1**（`/privacy`、`/products/[id]` 都漏过）。
- **匹配必须精确**：`/products` 有深色 hero，`/products/[id]` 没有——前缀匹配正是那个 bug 的成因。
- 无深色 hero 的页面里导航栏是 `fixed` 且不透明，由 `ClientLayout` 给 `<main>` 加
  `pt-20`（= 实底高度 80px = `py-3`×2 + `h-14`）让位。**改导航栏高度要同步 `NAV_OFFSET_CLASS`**。
- 守卫 `lib/navTheme.test.ts` 双向盯住名单与源码：登记为深色的页面必须真的有 `bg-zinc-950`
  （否则 hero 被删而名单残留 → 导航栏隐形），登记为浅色的必须真的没有。

### 过渡

- 标准 `transition-smooth`（0.3s cubic-bezier）；颜色变化 `transition-colors`
- 只用 `transform` / `opacity` 做动效；hover 不产生布局偏移
- `prefers-reduced-motion` 双层支持（CSS 关装饰动画 + 组件内 `useReducedMotion()`）

## RTL 与方向（口径：一律用逻辑属性）

站点 10 种语言里有 **ar（阿语）和 he（希伯来语）是 RTL**，两者的翻译包早已完整，
根布局也按 cookie 输出 `<html dir>`。所以"方向"不是一个待办，而是已经生效的行为——
**任何物理方向类都会在 RTL 下静默错位，而在 LTR 下看不出任何问题。**

| 不要写 | 要写 | 含义 |
|---|---|---|
| `ml-*` / `mr-*` | `ms-*` / `me-*` | 内联方向的外边距 |
| `pl-*` / `pr-*` | `ps-*` / `pe-*` | 内联方向的内边距 |
| `left-*` / `right-*` | `start-*` / `end-*` | 绝对定位的内联边 |
| `text-left` / `text-right` | `text-start` / `text-end` | 文本对齐到行首/行尾 |
| `border-l` / `border-r` | `border-s` / `border-e` | 内联方向的边框 |
| `rounded-l/r`、`rounded-tl/tr/bl/br` | `rounded-s/e`、`rounded-ss/se/es/ee` | 圆角 |
| `style={{ borderRight }}` | `borderInlineEnd` | 内联样式同理 |

**已实测的前提**（Tailwind v4.2.4）：负值逻辑类 `-start-4`、`-ms-1`、`-me-2`、
`-start-[9999px]` 都会正常生成；而 `rounded-l/r`、`border-l/r`、`text-left`
**确实仍是物理属性**（生成 `border-top-right-radius` / `border-left-width` /
`text-align: left`），所以它们必须被拦下。

**例外只有一处**：`left-1/2` + `-translate-x-1/2` 的**物理居中**（ProductForm 的
「主图」徽章）。它是物理的，LTR/RTL 下都居中；换成 `start-1/2` 会先 `right:50%`
再左移自身宽度，在 RTL 下偏掉半个元素宽。代码里有注释，别在清扫时顺手改掉。

**有守卫**：`lib/rtl.test.ts` 会扫描 `app/` + `components/` 源码，出现物理方向类或物理
内联样式即失败。确需保持物理的，必须在该文件的 `ALLOWED_CLASSES` 里登记并写明理由——
**别直接把测试关掉**，那等于把这条口径退回成口头约定。

**注释里的类名不算违规**：文档会用文字提到这些类名（例如解释某处为何保持物理），
守卫会先剥掉注释再扫描。

## 响应式设计

### 断点

- **移动端**：`375px` 单列堆叠
- **平板**：`768px` 双列
- **桌面端**：`1024px` 完整布局
- **大桌面**：`1440px` 最大宽度容器（`max-w-7xl`）

### 移动端

- 堆叠式导航菜单（深色背景）；汉堡按钮带 `aria-expanded`/`aria-controls`
- 触摸命中区最小 44px
- 移动端优化图片（`sizes` + 懒加载）

## 无障碍

- **对比度**：正文达 WCAG AA（4.5:1）；非文本（图标/边框/焦点环）达 3:1。
  浅底不用 `zinc-400`，青瓷填充不用 `text-zinc-900`。
- **键盘**：skip-link、可见焦点环（`.btn-*` 内置）、弹窗焦点陷阱与归还、
  隐藏态元素移出 Tab 序列（`invisible` + `tabIndex={-1}`）。
  ⚠️ **写了 `focus:outline-none` 就必须给焦点环**（补 `focus-visible:ring-2`）——
  只删不给等于把键盘用户唯一的焦点指示抹掉。`lib/design.test.ts` 有一条守卫盯着，
  它上线时就抓到过 `LanguageSwitcher` 下拉选项用 `bg-accent/15`（1.06:1）当焦点指示的漏网。
- **公开页表单控件的焦点环由一条作用域规则统一提供**：
  `main :is(input, select, textarea):focus-visible` → `outline: 2px solid rgba(24,24,27,0.55)`
  （对白底 **3.87:1**）。改之前 17 个控件的焦点指示全部低于 3:1（login/register 1.41:1、
  register 的 select 完全没有、contact/download 2.51–2.62:1）。
  **别再给这些控件写 `outline-none`**——它在 `@layer utilities`，会盖掉这条默认规则。
  要覆盖就用 zinc-500 或更深的色（守卫拦比 zinc-500 浅的焦点指示色）。
- **`.btn-primary` / `.btn-secondary` 的焦点环**：`box-shadow: 0 0 0 2px #fff, 0 0 0 4px rgba(24,24,27,0.55)`
  （外层环对白底 **3.89:1**）。0.4 只有 2.51:1，不达标。
- **后台（`.admin-dark`）的焦点环由一条作用域规则统一提供**：
  `.admin-dark :is(a, button, input, select, textarea, [tabindex]):focus-visible` →
  `outline: 2px solid var(--admin-blue); outline-offset: 1px`（`--admin-blue` 已等于青瓷）。
  **后台源码里不许再出现 `outline-none` / `outline-hidden`**——它们在 `@layer utilities`，
  而层序是 `theme→base→components→utilities`，**后面的层赢、与选择器优先级无关**，
  写一个就把那条例外盖掉（这正是后台 29 处控件"Tab 过去看不到焦点"的成因）。
  用作用域规则而不是逐控件挂类名：逐控件要改 29 处，且新写的控件照样会忘。
- **读屏**：语义化标签、装饰性 SVG `aria-hidden`、需要的地方补 ARIA。
- **动效**：尊重 `prefers-reduced-motion`。

## 避免的反模式

1. **不用 emoji 当图标** —— 用 `components/icons` 里的 Phosphor 包装组件（字重统一 `bold`）
2. **hover 不产生布局偏移** —— 用颜色/阴影/transform，不用影响布局的属性
3. **不用冷灰 `gray-*`** —— 全站 zinc 单色带
4. **浅底不用低对比文本** —— 最小 `zinc-500`（白底 4.83:1）
5. **青瓷填充不用 zinc-900** —— 约 3.89:1；主操作走 Ink + 白字
6. **不混用圆角档位** —— 只有 `rounded-full` 与 `rounded-2xl`
7. **不用 `min-h-screen`** —— 用 `min-h-dvh`
8. **不写物理方向类** —— 用逻辑属性（见上）
9. **不让导航栏浮在浅底上** —— 透明态只对 `DARK_HERO_ROUTES` 里的页面成立（见上）
10. **不写 `focus:outline-none` 而不给替代** —— 必须补 `focus-visible:ring-2`（见「无障碍」）
11. **后台不写 `outline-none`** —— 后台焦点环由 `.admin-dark` 作用域规则统一提供（见「无障碍」）
12. **不用 `onMouseEnter`/`onMouseLeave` 改 style** —— 用 `hover:` 类；内联样式会挡住所有 CSS 状态（后台守卫拦）
13. **不给表单控件写 `outline-none`** —— 公开页焦点环由一条默认规则提供（见「无障碍」）

## 性能

1. **图片**：`next/image`；质量 80–90；非关键图 `loading="lazy"`；声明 `sizes`；
   远程 OSS 图走 `unoptimized`（服务端优化远程图有 7s 超时风险）
2. **代码分割**：重型组件动态导入；**语言包按需加载**（服务端按 cookie 只加载
   「当前语言 + en」，见 `i18n/loadLocale.ts`，别退回静态全量 import）
3. **CSS**：优先 Tailwind 工具类；自定义 CSS 集中在 `globals.css` 并用 `@layer` 组织
4. **交互**：只用 GPU 加速属性（transform / opacity），避免布局抖动

## 品牌指南

### Logo

- **文本**："KLEARVOY"
- **字体**：Sora（`font-display`），字间距 `tracking-widest`
- **颜色**：主色（`#18181B`）或深色底上的白色

### 语调

专业且权威、清晰简洁、聚焦质量与可靠性、面向国际 B2B 受众。

### 摄影

高质量产品图、干净极简背景、一致的灯光角度、工业风格工厂展示。

### 图标

- **唯一来源**：`components/icons/index.tsx`。页面/组件里**不再手写 `<svg>` 图标**——
  守卫 `lib/icon.test.ts` 会拦住。
- 用法：`<ArrowRight size={16} className="text-zinc-500" />`。尺寸走 `size`（px），
  颜色走父级 `text-*`（图标用 `currentColor`）。
- **方向性图标内置 RTL 镜像**，且用逻辑方向命名：`ChevronStart` / `ChevronEnd`
  （不是 left/right）。调用方**不要**自己写 `rtl:rotate-180`。
- 默认 `aria-hidden="true"`：这些图标都是装饰性的（旁边有文字，或父级按钮/链接自带
  `aria-label`）。
- **内部实现是 Phosphor**：包装 `@phosphor-icons/react/dist/ssr`，字重统一取 `bold`
  （最接近此前 2px/24 描边视觉）。调用点**不得自传 `weight`**——档位在模块内统一决定，
  散回各自为政等于回到收敛之前的状态。`lib/design.test.ts` 守卫拦这条。
- **非图标的手写 `<svg>` 可以留在原地**：语言旗帜（`viewBox 0 0 30 20`）、
  播放键与进度环（`0 0 20 20` 的圆形图形）、多路径插图。守卫按 `viewBox="0 0 24 24"`
  判定（Phosphor 的 viewBox 是 `0 0 256 256`，手写 24 视口图标已归零），天然不误伤它们，
  所以**没有白名单**。

