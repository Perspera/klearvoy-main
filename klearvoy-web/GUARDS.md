# 前端「源码口径」守卫清单

> **给谁看**：改 `klearvoy-web` 的样式、组件结构、文案或路由之前，先扫一眼这份清单。
> **为什么有它**：前端 61 个测试文件里有一批**不测行为、只测源码形状**的守卫（读类名、读 JSX 结构、
> 读 import）。它们故意做得很严——因为守的都是「写错了肉眼看不出来」的口径（RTL 镜像、灰阶统一、
> 读屏结构、图标来源）。代价是：**改样式时容易误报**，而误报会让人「顺手把守卫关掉」，
> 那比没有守卫更危险。
>
> **口径**：这份文档只解释「守什么 / 为什么会红 / 例外怎么登记」，不复述测试代码。
> 数字以当场 `find app lib components i18n -name '*.test.ts*' | wc -l` 为准。

---

## 一、改样式前必读的 5 个

| 守卫 | 守什么 | 最容易踩的红线 | 例外怎么登记 |
|---|---|---|---|
| `lib/rtl.test.ts` | 方向类一律用**逻辑属性**：`ml/mr`→`ms/me`、`pl/pr`→`ps/pe`、`left/right`→`start/end`、`text-left/right`→`text-start/end`、`border-l/r`→`border-s/e`；内联样式同理（`borderRight`→`borderInlineEnd`） | 顺手写 `ml-2`、`text-left`、`rounded-l-lg`；RTL 下会镜像错位，LTR 完全看不出来 | 文件内 `ALLOWED_CLASSES`，**必须写为什么该保持物理** |
| `lib/design.test.ts` | 全站只有一条灰阶（zinc）、两档圆角**类名**（`full` / `2xl`）。前台数值是 pill 与 16px；后台控件按样卡用 6 / 10 / 16（纸面仍 16px），不靠 `rounded-sm` / `rounded-md` 类名。间距与 H1–Caption 和 `globals.css` 同一组数、图标字重只在 `components/icons` 决定、标题字重 600、青瓷填充不出 zinc-900、非后台删 `outline` 必须给焦点环、后台一律不许删 `outline` | 写 `text-gray-300`（偏蓝的冷灰）、`rounded-lg`、调用点自传 `weight`、后台页题退回 `text-2xl` | 文件内登记 + 理由 |
| `lib/a11y.test.ts` | `<button>` 里不许出现块级元素与标题元素；整卡入口必须是覆盖式元素（空内容 + `aria-label`） | 把卡片内容包进 `<button>`；渲染像素一样、点击一样，只有读屏和 HTML 校验器能发现 | **无例外**（规则本身没有「这里可以」的情形） |
| `lib/icon.test.ts` | 全站图标只能来自 `components/icons/`（内部包 Phosphor），禁止手写 `<svg>` | 复制一段 `<svg viewBox="0 0 24 24">` | **无例外**（判据是 24×24 特征；旗帜/进度环天然不匹配，不需要白名单） |
| `lib/seo.test.ts` | canonical 口径、`html lang`、JSON-LD 语言列表、**「SEO 只做 en」是双向守卫** | 加 `/[lang]/` 路由却忘了 hreflang（守卫会强制要求同时补） | 口径已拍板，改之前先看 `docs/handbook/前端模块详解.md` §SEO |

**共同点**：这 5 个守卫读的是**源码文本**（`lib/sourceScan.ts` 统一去注释 + 遍历），
不是渲染结果。所以「代码看着对、跑起来也对」不代表能过。

---

## 二、其余源码口径守卫（按主题）

| 主题 | 文件 | 守什么 |
|---|---|---|
| 设计档位 | `lib/admin-theme.test.ts` | 后台主题变量只从 `lib/admin-theme.ts` 取，不散落硬编码 |
| 图标/清单 | `lib/manifest-icons.test.ts` | `manifest.ts` 的图标尺寸与实际文件一致 |
| 图片 | `lib/image-optimization.test.ts` | 远程图 `unoptimized` 的收敛开关只在 `lib/image-optimization.ts` 一处 |
| 路由/详情页 | `lib/detail-pages.test.ts` | 详情页的软 404、metadata、JSON-LD 结构 |
| JSON-LD 转义 | `lib/jsonld.test.tsx` | `<script type="application/ld+json">` 只从 `components/JsonLd.tsx` 发出，正文经 `lib/jsonld.ts` 把 `<` 写成 `\u003c` |
| 系列页 | `lib/series-page.test.ts` | `/series/[slug]` 的取数与回退口径 |
| 分页/列表 | `lib/list-query.test.ts` | 页码 1 起、URL 参数解析与后端 0 起 index 的转换唯一来源 |
| 契约同步 | `lib/api-contract.test.ts` | 「重新生成 `api-types.ts` == 入仓文件」；改 DTO 必须 `contract:pull` + `contract:gen` |
| 表单映射 | `lib/form-mapping-reflection.test.ts` | 四个 `*-form-mapping.ts` 的字段集与 `TranslationFieldSpec` 一致（防加字段漏一处） |
| 翻译取值 | `lib/translations.test.ts` | 回退链「请求语言 → en → zh」、严格白名单只读 `reviewed`、永不返回 `undefined` |
| i18n 隔离 | `lib/i18nSsrIsolation.test.ts`、`i18n/request-i18n.test.ts` | SSR 必须用请求级实例，不许回退到模块单例 |
| 语言包 | `i18n/locales-parity.test.ts` | 10 个语言包的 key 完全一致 |
| 错误码 | `i18n/backend-error-codes.test.ts` | 前端展示的后端错误码都能在 `ErrorCode` 里找到 |
| 文件行尾 | `lib/gitattributes-eol.test.ts` | `.gitattributes` 的行尾契约（防 CRLF 混入） |
| 字幕 | `lib/video-captions.test.ts` | `<track>` 与字幕文件的双向覆盖 |
| 目录缓存 | `lib/catalog-cache.test.ts` | 字典缓存键与失效口径 |
| 状态更新 | `lib/noEffectSetState.test.ts` | 禁止在 `useEffect` 里同步 `setState`（改用 `useAdminFetch` 等原语） |

---

## 三、**不会**因为改样式变红的（别浪费时间全量跑）

| 类别 | 文件 | 说明 |
|---|---|---|
| 组件行为 | `components/**/*.test.tsx`、`app/**/*.test.tsx` | 测交互与文案，改类名不影响；改结构可能影响 |
| 纯函数/数据层 | `lib/{format,emailPattern,products-query,news,cases,catalog,translations,authMode,server-api}.test.ts` | 与样式无关 |
| 表单映射 | `lib/{product,series,news,case,style}-form-mapping.test.ts` | 测读写模型，改样式不影响 |
| hooks | `lib/{useAdminFetch,useFocusTrap,useFormState}.test.ts(x)` | 测行为 |

---

## 四、只跑一个守卫（十几秒，别全量）

```bash
cd klearvoy-web
node node_modules/vitest/vitest.mjs run lib/rtl.test.ts          # 单个文件
node node_modules/vitest/vitest.mjs run lib/rtl.test.ts lib/design.test.ts   # 多个
```

**判据**：`Test Files 1 passed` / `Tests N passed`。
**失败时先看它报的文件与行号**——守卫的报错信息里会写「期望什么、实际什么」，
多数情况下是你的新写法需要改成逻辑属性，而不是守卫过时。

---

## 五、加新守卫的约定（写之前先读）

1. **先剥注释**：用 `lib/sourceScan.ts` 的扫描器，别自己写正则——注释里的示例代码会被误报，
   而误报的守卫迟早被关掉。
2. **防空转下限**：断言「扫到的文件数 / 匹配数 ≥ N」，否则路径一改、正则一坏，守卫会**静默全绿**。
   失效的守卫比没有守卫更危险。
3. **变异必须验红**：故意改坏一处，守卫要**只红在目标用例上**；如果红了一片，说明判据太宽。
4. **例外登记 + 理由**：白名单每一条都要写「为什么它该例外」。没写理由的豁免迟早变成漏洞。
5. **规则宁窄勿宽**：像 `lib/icon.test.ts` 那样「判据天然排除非目标」比「加一堆白名单」更稳。

---

## 六、常见误报怎么处理

| 症状 | 处理 |
|---|---|
| 新写的类名被 `rtl.test.ts` 拦 | 改成逻辑属性（`ms-*` / `text-start` / `border-s`），不要加白名单 |
| 新组件用了 `gray-*` | 改成 `zinc-*`；设计档位只有一条灰阶 |
| 卡片包了 `<button>` | 改成覆盖式按钮（空内容 + `aria-label`）或整卡 `<Link>` |
| 手写 `<svg>` 被拦 | 迁到 `components/icons/`；确实不是图标（旗帜/进度环）则确认 `viewBox` 不是 24×24 |
| 改 DTO 后 `api-contract.test.ts` 红 | 跑 `npm run contract:pull` → `npm run contract:gen`，别手改 `api-types.ts` |
| 加语言后 `locales-parity.test.ts` 红 | 10 个语言包都要补 key；`LANG_LABELS` 也要同步 |
| 确实需要例外 | 在对应测试文件的 `ALLOWED_*` 里登记，**写理由**，并在 PR 描述里说明 |

---

## 附：与项目其他文档的关系

- 设计系统与视觉规范：`klearvoy-web/DESIGN_SYSTEM.md`
- 前端模块详解（路由/组件/i18n/SEO 的完整说明）：`docs/handbook/前端模块详解.md`
- 未完成项与决策：`docs/handbook/优化点.md`（`OP-nn` 唯一事实源；**判未完成数看 §0**）
