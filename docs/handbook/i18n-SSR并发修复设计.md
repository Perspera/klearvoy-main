# Klearvoy 前端 i18n SSR 并发串语言 —— 修复设计（设计阶段，不改代码）

> 作者：架构师 高见远（software-architect-2）
> 范围：`klearvoy-web/`（Next 16 App Router + React 19 + i18next 26 / react-i18next 17）
> 目标：修复「SSR 并发下约 3% 的响应渲染成别的访客的语言」
> 约束：**不引入 `/[lang]/` 路由**（OP-38）、不破坏 OP-11（语言包按需加载）、不破坏 OP-29（RTL）

---

## 0. 结论先行

- **根因（一句话）**：i18n 实例是**进程级模块单例**，而 SSR 渲染文案时读的是这个单例上**可变字段 `i18n.language`**。两个请求交错时，B 的 `changeLanguage` 会改写 A 正在用的语言，A 后续（`await` 之后）渲染时读到的是 B 的语言。
- **推荐方案**：**A（收敛版）**——SSR 段改用**请求级独立 i18n 实例**（经 `I18nextProvider` 用 React context 下发），模块单例**只服务浏览器**。改动面集中在 **2 个文件、约 15–25 行**。
- **性质判定**：这是**彻底修**，不是止血。原因：**并发只存在于 SSR 段**（一个 Node 进程服务多个请求）；浏览器端每个标签页只有一个用户，单例天然正确。把 SSR 段隔离掉即可消除全部并发面。
- **生产是否同样中招**：**判断为是**（依据见 §5）。但 **dev 与 prod 的命中率可能不同**，且 **生产构建尚未实测** —— 因此把 `next build` + `next start` + 并发探针写进验证计划（§6）。
- **⚠️ 抓 SSR 的判据不是 `<html lang>`**：`<html lang>` 由根布局直接读 cookie 产出（服务端组件），**永远正确**；串语言的是**客户端组件在 SSR 期间**渲染的文案（如 `<h1>`、面包屑、导航）。验证必须断言后者（§6.1），否则守卫会「看着全绿其实漏判」。

---

## 1. 现象与证据（读码定位，非推测）

### 1.1 证据链

| # | 文件:行 | 事实 |
|---|---------|------|
| E1 | `klearvoy-web/i18n/index.ts:16` | `let bootstrapped = false;` —— 模块级可变标志 |
| E2 | `klearvoy-web/i18n/index.ts:25-45` | `ensureI18n(resources, lng)` **返回同一个单例**；`else` 分支 `:40-42` 执行 `if (i18n.language !== lng) i18n.changeLanguage(lng)` —— **改写进程级共享实例的语言** |
| E3 | `klearvoy-web/i18n/index.ts:47` | `export default i18n;` —— 该共享单例被导出 |
| E4 | `klearvoy-web/components/Providers.tsx:19` | `const i18n = ensureI18n(resources, initialLang);` —— `Providers` 是 `'use client'`，但**在 SSR 期间同样会执行** |
| E5 | `klearvoy-web/components/Providers.tsx:44` | `<I18nextProvider i18n={i18n}>` —— 把**单例**下发给所有后代 |
| E6 | `klearvoy-web/app/layout.tsx:147-150` | 根布局（服务端组件）`await cookies()` → `resolveLang(...)` 得到 `lang` |
| E7 | `klearvoy-web/app/layout.tsx:154` | `await Promise.all([loadLocale(lang), loadLocale('en')])` —— **`await` 窗口**，其他请求可在此时插进来 |
| E8 | `klearvoy-web/app/layout.tsx:159` | `<html lang={lang} dir={...}>` —— 由 cookie 决定，**与并发无关、永远正确** |
| E9 | `klearvoy-web/app/products/[id]/ProductDetailClient.tsx:29-31` | `const { t, i18n } = useTranslation(); const lang = i18n.language;` —— **SSR 期间读全局** |
| E10 | `klearvoy-web/app/products/[id]/ProductDetailClient.tsx:198` | `<h1>{productName}</h1>`，`productName = productDisplayName(product, lang)` —— QA 抓到的正是这里 |
| E11 | `klearvoy-web/lib/api.ts:1` + `:325` | `import i18n from '../i18n'` 并 `i18n.t(...)` —— **模块级单例使用者** |
| E12 | `components/layout/Footer.tsx:11`、`components/home/ProductShowcase.tsx:44`、`app/cases/CasesClient.tsx:50`、`app/news/NewsClient.tsx:60`、`app/download/DownloadClient.tsx:28`、`app/products/ProductsClient.tsx:40`、`components/LanguageSwitcher.tsx:138-139,289` | 其余 **SSR 期间读 `i18n.language`** 的客户端组件（完整清单） |
| E13 | `klearvoy-web/lib/api.ts` 全文 | 用相对路径 `/api`，是**浏览器端** API 客户端；服务端取数走 `lib/server-api.ts`（见其文件头注释与 `app/products/[id]/page.tsx:11`） |

### 1.2 机制时序（为什么是「约 3%」而不是「每次」）

```
请求 A(en)                              请求 B(ru)
────────────────────────────────────────────────────────────
RootLayout: await cookies() → 'en'
            await loadLocale(...)  ────┐
                                        │  B 也进入 RootLayout
                                        │  await cookies() → 'ru'
Providers 渲染:                          │  await loadLocale(...)
  ensureI18n(res, 'en')                 │
  → i18n.changeLanguage('en')           │
  → i18n.language = 'en'  ← 全局         │
                                        │
ProductDetailPage:                       │
  await getProduct(7)  ────────────────►│  时间片切给 B
                                        │  Providers 渲染:
                                        │    ensureI18n(res, 'ru')
                                        │    → i18n.language = 'ru' ← 全局被改写
  ◄─────────────────────────────────────┘
  继续渲染 ProductDetailClient:
    const lang = i18n.language  → 'ru'   ← ❌ A(en) 渲染成 ru
```

- 只有**请求在 `await` 处交错**时才会命中 → 因此是**概率性**的（实测 ~3%）。
- 双向都会发生（en→ru、ru→en），因为谁后写谁赢。

### 1.3 读 i18next 源码得到的三条关键事实（决定方案可行性）

读 `node_modules/i18next/dist/esm/i18next.js`（i18next 26.0.7）：

1. **`changeLanguage` 改的是实例上的单一字段 `this.language`**（`setLngProps` 内 `this.language = l`），且带一个 `isLanguageChangingTo === lng` 守卫：并发调用时，**先发起者的语言设置可能被整体丢弃**，最终只有一个请求的语言生效 —— 这正是「A 读到 B 的语言」的直接来源。
2. **`init({ resources, lng })` 在内联 resources 时是同步的**：`init` 尾部 `if (this.options.resources || !this.options.initAsync) load()`；`loadResources` 在 `resources` 存在时走 `else { usedCallback(null) }` **同步回调**。对新实例而言 `this.language` 尚未设置 → `setLngProps` 被同步调用 → **`init` 返回后 `instance.language` 立即正确**。→ **「请求级实例」方案不需要任何 `await`，SSR 首帧即可拿到正确语言。**
3. `createInstance` 是**纯工厂**（`i18next` 具名导出），不触碰任何模块级状态 → 每请求创建一个独立实例是安全且廉价的。

### 1.4 读 react-i18next 源码得到的一条关键事实（决定如何下发）

读 `node_modules/react-i18next/dist/es/useTranslation.js`（react-i18next 17.0.4）：

```js
const i18n = i18nFromProps || i18nFromContext || getI18n();
```

- 实例解析优先级：**props → context → 模块级全局**。
- `I18nextProvider` 把实例写进 `I18nContext`（`I18nextProvider.js`）。
- **结论**：只要用 `I18nextProvider` 下发**请求级实例**，所有 `useTranslation()` 调用点**无需任何改动**即可读到该实例 —— 不需要给每个实例再调 `initReactI18next`（`getI18n()` 那条全局兜底路径不参与）。

---

## 2. 根因分析

- **唯一被共享的可变状态** = 模块单例的 `language`（以及由它派生的 `t` 解析结果）。
- **服务端组件是安全的**：它们不 import i18n 单例（全仓 `import ... from '.../i18n'` 只有 `lib/api.ts` 与 `components/Providers.tsx` 两处），一律用**显式 `lang`**（`resolveLang(cookie)` + `dictFor(lang)` / `pickTranslated(x, lang, ...)`）。
- **不安全的只有一类**：`'use client'` 组件**在 SSR 期间**通过 `useTranslation()` 读到的实例语言 —— 而该实例当前 = 单例。
- 因此修复面**精确等于**：**让 SSR 期间 `I18nextProvider` 下发的实例是请求级的**。这与「改多少组件」无关 —— 组件一行都不用改。

---

## 3. 方案对比

> 说明：下面每个方案的「最小可验证的修复」= 用最小改动就能让 §6.1 的并发探针从 `>0` 变 `0/M`。

### 方案 A：请求级 i18n 实例 + React context 下发（单例只服务客户端）★推荐

**做法**：在 `i18n/index.ts` 增加一个**纯工厂** `createRequestI18n(resources, lng)`（内部 `createInstance().init(...)`）；`components/Providers.tsx` 按运行环境分流：服务端用工厂新建请求级实例，客户端用模块单例；两者都经 `I18nextProvider` 下发。

| 维度 | 评估 |
|------|------|
| 改动面 | `i18n/index.ts`（+~10 行工厂）、`components/Providers.tsx`（+~3 行分流）—— **2 文件** |
| Next 16 可行性 | ✅ 客户端组件在 SSR 期间会被执行，`typeof window === 'undefined'` 可稳定区分；实例**不需要跨 RSC 边界序列化**（只在客户端组件内部创建并交给 `I18nextProvider`），因此不受「RSC props 必须可序列化」限制 |
| 与 react-i18next 配合 | ✅ 见 §1.4，`useTranslation()` 零改动 |
| `api.ts` 等模块级使用者 | ✅ 保持用单例。`api.ts` 是**浏览器端**客户端（E13），服务端不执行它；单例改为「仅客户端」后其行为不变 |
| OP-11（按需加载） | ✅ 不触碰资源加载策略：请求级实例仍只喂「当前语言 + en」 |
| OP-29（RTL） | ✅ 不改：`<html dir>` 仍由根布局按 cookie 输出，客户端 `languageChanged` 同步逻辑不动 |
| OP-38（不路由化） | ✅ 不引入 `/[lang]/`，语言仍由 cookie 决定 |
| 可测性 | ✅✅ 高：可对工厂做单测、对 `Providers` 做源码守卫、对整站做并发探针 |
| 风险 | 低。唯一需注意：SSR 每次请求多一次实例创建（见 §3.A 备注） |
| 最小可验证修复 | 就是本方案本身（2 文件改动 + 并发探针归零） |

**备注（性能）**：每请求 `createInstance().init()` 会重建 `ResourceStore/PluralResolver/Interpolator/Translator`。相对一次 SSR 渲染是**小头**，可接受；若日后压测发现开销显著，可平滑升级为「每语言一个不可变实例」（见方案 D-2），对外接口不变。

### 方案 B：SSR 完全不读全局 `i18n.language`，语言作为显式参数一路传下去

**做法**：把 `lang` 作为显式 prop 从服务端传到每个组件，组件不再读 `i18n.language`。

| 维度 | 评估 |
|------|------|
| 改动面 | ❌ 大：`useTranslation()` 调用点约 **20 个文件**（`app/**Client.tsx`、`components/**`）；且**服务端 → 客户端无法传递 `t` 函数**（不可序列化），只能传 `lang` 字符串，然后在每个组件里**另起一套取值逻辑**（`dictFor(lang)` 或新建 `t`） |
| 风险 | 高。会**分叉出两套文案取值**（服务端 `dictFor` / 客户端 `useTranslation`），正是本仓反复强调要消灭的「改一边忘一边」漂移源；且每个客户端组件都要判「SSR 用显式 lang、CSR 用 i18n」，逻辑复杂、易漏 |
| 对既有约束 | ⚠️ 与 OP-11 有冲突风险：若组件为 SSR 引入静态语言包（`dictFor` 风格）会破坏按需加载 |
| 可测性 | 中（组件多，断言分散） |
| 结论 | **不推荐**。它把「一个上下文问题」摊成「N 个组件问题」。 |

> **B 的可行简化版**：只传 `lang`，并在 `Providers` 内把它包进一个**语言 context**，再由 context 构造 `t`。但这本质上等于**方案 A**（还是需要一个实例/上下文来产出 `t`），徒增一层。故 B 不作为独立方案。

### 方案 C：最小止血 —— 只隔离 SSR 那一段

**做法**：与 A **同实现**（服务端用局部实例、客户端仍走单例），但**刻意只改 `Providers`**、不新增显式工厂语义、不清理注释。

| 维度 | 评估 |
|------|------|
| 改动面 | `components/Providers.tsx`（+~3 行）+ `i18n/index.ts`（复用现有逻辑加一个局部实例分支） |
| **它治不治本？** | **对「SSR 并发串语言」这一症状：治本。** 理由：并发面**只存在于 SSR**；水合后浏览器每个标签页是单例、单用户，不存在并发改写。 |
| 会不会「水合后又串」？ | 不会。水合时客户端单例由同一个 `initialLang`/`resources` 初始化，与 SSR 输出一致 → **无 hydration mismatch**；客户端切换语言改的是**本标签页**的单例，不影响他人。 |
| 与 A 的区别 | **仅工程卫生**：A 把「SSR 用工厂、客户端用单例」写成**显式契约**（可加守卫、可被后人理解），C 把它藏在一个 `if` 里。功能等价。 |
| 结论 | 可作为**回退预案**；但既然改动量相同，**应直接按 A 落地**（A = C + 可守卫的显式契约）。 |

### 方案 D：其他思路

**D-1 `changeLanguage` 加请求级锁 / 串行化** —— ❌ **无效**。锁只能保证「写」不打架，但语言必须**在整个渲染期间保持**；渲染与其他请求交错，锁无法跨越整个渲染持有（除非把锁挂在请求作用域上，那就退化成 A/D-3）。**拒绝。**

**D-2 每语言一个「不可变实例」**（`base.cloneInstance({ lng })` 缓存到 `Map<lang, instance>`，实例语言恒定不改写）—— ✅ **有效，可作为 A 的优化变体**。
- 优点：SSR 不再每请求新建实例（更省 GC），并发安全（每实例语言常量）。
- 缺点：多一层缓存与生命周期管理；必须严格保证「没人再改这些实例的 language」。
- 可作为 A 的**后续优化**，**不作为首版**（首版用 A，简单直接）。

**D-3 `AsyncLocalStorage` 请求域** —— ✅ 可行但**本场景不必要**。
- 用途：让**模块级**消费者（如 `api.ts`）拿到「当前请求的语言」。但 `api.ts` 是浏览器端专用（E13），服务端不执行它 → 无需 ALS。
- 代价：依赖 `node:async_hooks`、仅在 Node runtime 有效、增加认知负担。
- **结论**：不引入。若将来出现「服务端模块级代码需要请求语言」的需求，再用它。

**D-4 `React.cache()`** —— ⚠️ **只能做辅助，不能单独解决**。
- `React.cache()` 是**请求级 memo**，适合去重 `loadLocale`/`dictFor` 这类**服务端**计算。
- 但它产出的实例**无法跨 RSC 边界传给客户端组件**（不可序列化），所以「把请求级 i18n 实例放进 `cache()` 再下发」这条链在客户端组件处断开。
- **结论**：可用于顺带优化服务端取数去重（可选），**不构成方案**。

### 3.5 方案对比速览

| 方案 | 改动文件数 | 治本? | 破坏 OP-11/29/38? | 可测性 | 结论 |
|------|-----------|-------|------------------|--------|------|
| **A 请求级实例 + context** | 2 | ✅ 是 | 否 | 高 | ★**推荐** |
| B 显式传 lang | ~20 | ✅ 是 | ⚠️ 有风险 | 中 | 不推荐（过度） |
| C 最小止血 | 1–2 | ✅（同 A） | 否 | 中 | 与 A 等价，按 A 落地 |
| D-1 加锁 | 1 | ❌ 否 | 否 | 低 | 拒绝 |
| D-2 每语言不可变实例 | 2 | ✅ 是 | 否 | 高 | A 的优化变体，非首版 |
| D-3 AsyncLocalStorage | 2+ | ✅ 是 | 否 | 中 | 本场景不必要 |
| D-4 React.cache | 1 | ❌ 否 | 否 | 低 | 仅辅助 |

---

## 4. 推荐方案（A）—— 具体设计

### 4.1 改动点

1. **`klearvoy-web/i18n/index.ts`**
   - 新增 `export function createRequestI18n(resources, lng): typeof i18n` —— **纯工厂**，内部 `i18next.createInstance().init({ resources, lng, fallbackLng: 'en', interpolation: { escapeValue: false } })`，**不触碰模块单例、不设置 `bootstrapped`**。
   - 保留 `ensureI18n`（语义收窄为 **client-only**），并更新文件头注释：明确「单例只服务浏览器；SSR 走 `createRequestI18n`」——现有注释 `i18n/index.ts:18-23` 自称「避免不同请求的语言包互相污染」，需**补一句**它此前**漏掉了「当前语言」这一项**（这正是本次事故）。
   - `export default i18n`（单例）保留，供 `api.ts` 使用，但注释标注为 **client-only**。

2. **`klearvoy-web/components/Providers.tsx`**
   - 第 19 行由
     `const i18n = ensureI18n(resources, initialLang);`
     改为按环境分流（示意）：
     ```ts
     const i18n =
       typeof window === 'undefined'
         ? createRequestI18n(resources, initialLang) // SSR：请求级实例，互不干扰
         : ensureI18n(resources, initialLang);        // 浏览器：进程/标签页级单例
     ```
   - 其余（`useEffect` 同步 `<html lang/dir>`、`MotionConfig`、`AuthProvider`、`I18nextProvider`）**不动**。

3. **不改任何页面/组件/路由/语言包**。E12 的 7 处 `i18n.language` 读取点**零改动**即自动正确（它们读的是 context 里的请求级实例）。

### 4.2 为什么这是「彻底修」

- 并发只发生在 **SSR**（一个 Node 进程并发服务多个请求）。SSR 段改用请求级实例后，**不再有跨请求共享的可变语言状态** → 症状消失。
- 浏览器端单例**不是缺陷**：一个标签页只有一个用户、一次只显示一种语言；`LanguageSwitcher` 改语言正是要改这个单例。保留单例还让 `api.ts` 的错误码翻译与切换逻辑**零改动**。

### 4.3 残余风险（诚实列出）

| 风险 | 说明 | 处置 |
|------|------|------|
| R1 生产构建未实测 | 见 §5 | §6.2 把 `next build`+`next start` 纳入验证 |
| R2 若日后有**服务端**代码读单例 `i18n.t` | 会重新引入共享可变状态 | 由 §6.3 的源码守卫拦住（禁止 SSR 路径触碰单例） |
| R3 `typeof window` 作为 SSR 判据 | 目前是标准做法，但语义略隐晦 | 可在注释写明；必要时改用 `process.env.NEXT_RUNTIME`，二选一 |
| R4 每请求新建实例的开销 | 见 §3.A 备注 | 观测压测；必要时升级 D-2 |

---

## 5. 生产是否同样中招？—— 判断与依据

**判断：是，生产同样中招。** 依据：

1. **根因是进程级模块单例**（`i18n/index.ts:16` 的模块级 `bootstrapped` + 导出的单例实例）。这属于**架构属性**，与 dev/prod 无关。
2. 生产下这些页面**确实是 SSR**：根布局与页面读 `cookies()`（`app/layout.tsx:147`、`app/products/[id]/page.tsx:67,118`）→ 动态渲染，每请求执行。
3. `next start` 默认**单进程**；即使多实例部署，**同一实例上的并发请求**仍共享单例 → 同一实例内仍会串。
4. **dev 与 prod 命中率可能不同**：dev 的模块编译/热更新更慢、`await` 窗口更大，可能**更容易**命中；prod 渲染更快、窗口更小，命中率可能**更低但不为零**。→ **3% 是 dev 的观测值，不能当作生产上限。**

> ⚠️ 以上是**有依据的判断**，不是实测结论。**「生产同样中招」需以 §6.2 的 `next build`+`next start`+并发探针实测确认。** 在该步骤跑完之前，不应对外宣称「仅 dev 现象」。

**不修的线上真实后果**：
- 多语言访客**同时**访问时，约（dev 观测）3% 的响应会显示**别人的语言** —— 直接违背本次改造目标「8 种语言的访客看到对应语言」。
- 影响面：**可见文案**（产品名 `<h1>`、面包屑、导航、页脚、列表卡片）会串；**`<html lang>` 与 `<html dir>` 不会串**（由 cookie 决定）→ 后果是「文字是俄语、但 `lang` 标注 en / dir=ltr」，**RTL 用户可能看到镜像错位的俄语文本**，读屏与断词也跟着错。
- 该错误**不可复现于单请求**、**在监控里无异常**（状态码 200、无报错），只会在并发下**静默**发生 → 靠人工几乎发现不了，必须靠守卫与探针。

---

## 6. 验证方案

### 6.1 并发复现脚本（核心证据）

**新增**：`klearvoy-web/scripts/i18n-ssr-concurrency.mjs`（纯 Node，无新依赖；用 `fetch` 并发）。

- **参数（env）**：`I18N_PROBE_*`（本任务口径）与 `SSR_PROBE_*`（本节原口径）**两个前缀等价**，脚本两个都认：`BASE_URL`（默认 `http://localhost:3000`）、`PATH`（默认 `/products/7`）、`ROUNDS`（默认 **4**）、`CONCURRENCY`（默认 **60**）。语言固定 `en,ru`（脚本内 `MARKERS`，无 env）。
- **抓法**：对同一路径**交替** `Cookie: language=en` / `language=ru`，每轮 `Promise.all` 发 **N=60** 个并发请求，共 **M=4** 轮（**=240 次**），读**原始 HTML 文本**（不要等水合、不要执行 JS）。
  - **⚠️ 为什么是 60 并发而不是更小的数（本设计最值钱的一条方法论）**：本节初稿写的是 `N=20 × M=6`——**算式本身就错（20×6=120≠240）**，且 20 并发在 dev 上会**偶发 `0/240`**：探针太弱，会把"有 bug"读成"没 bug"（**假绿**）。60 并发连续三次都能稳定复现 `>0`，才定稿为 **60×4**。**结论：并发探针的并发度不足时，"0 失败"不能作为"已修复"的证据**——探针自己必须先能红（见下方「脚本必须能红」）。
- **断言抓什么**：**客户端组件在 SSR 输出的、随语言变化的文案**。判据用「locale-pack 标记串」：
  | 语言 | 标记（来自语言包，data-independent） | 出处 |
  |------|--------------------------------------|------|
  | en | `Customization Available` | `productDetail.customizationAvailable`（`i18n/locales/en.ts`） |
  | ru | `Доступна кастомизация` | `i18n/locales/ru.ts` |
  - 对 cookie=`en` 的响应：断言 HTML 含 en 标记、**不含** ru 标记；对 cookie=`ru` 反之。
  - **可选第二判据**（data-driven）：先用 `GET /api/products/{id}` 取 `translations.en.name` / `translations.ru.name`，再断言 `<h1>` 文本等于对应语言名（这正是 QA 的样例路径）。**前置校验**：该产品必须同时有 en、ru 的 reviewed 译文，否则回退链会让 ru 请求合理地渲染 en，产生**假阳性**——脚本须先校验，不满足则换 id 或告警退出。
- **⚠️ 必须用与 dev origin 一致的 host**：Next 16 会拦跨源 `/_next` dev 资源；用 `127.0.0.1:PORT` 访问以 `localhost:PORT` 启动的 server 会导致**页面从不水合**，症状是「找不到期望文本」，**看着像业务 bug 其实不是**（详见 `klearvoy-web/scripts/hydration.mjs` 的 `noHydrationMessage`）。→ 脚本默认 base 用 `localhost`，并在文档里写明。
  - 本探针抓**原始 SSR HTML**（不执行 JS），因此**不依赖水合**；但仍**必须同源**，否则 dev 资源被拦、SSR 响应本身也可能异常。生产（`next start`）无此限制。
- **`curl` 版（可选，便于手工复核）**：循环交替 cookie、并发用 `xargs -P`；`curl` 需加 `--noproxy '*'`（避免本机代理吞请求），后端须显式端口 `-Dspring-boot.run.arguments=--server.port=8080`。
- **判定**：统计「渲染语言 ≠ 请求 cookie 语言」次数。
  - **修复前**：应复现 `>0`（QA 已实测 ~7/240）。
  - **修复后**：应为 **`0/240`**（脚本非 0 退出即失败）。
- **脚本必须能红（防空转）**：先在**未修复**的代码上跑一次，确认输出 `>0` 且退出码非 0；否则说明探针抓错了判据（最可能是误用了 `<html lang>`）。
- **⚠️ 两条硬约束（QA 实测 2026-09-21，比数字本身更重要）**：
  - **(a) 跑探针必须冷启动 dev server**：把 `Providers` 的 SSR 分支改回 `ensureClientI18n` 后，**不重启** dev server 直接跑探针 → **`0/240`（exit 0，假绿）**；kill 掉 dev server 重启后同一个探针 → **`29/240`（exit 1）**。含义：`next dev` 的热更新**没有**把这个改动应用到已编译的页面上——**"改完代码直接跑探针看 `0/240` 就算通过"这种验证方式是不可靠的**。
  - **(b) 单次 `0/240` 不足以作为"无 bug"的证据**：QA 在 buggy 态三次冷启动跑，波动极大——`60×4` → **29/240**、`60×4` → **1/240**、`120×4` → **34/480**（都 exit 1）。第二次只有 `1/240`，与脚本注释自陈的"20 并发偶发 `0/240`"是同一弱点、只是阈值更高。→ **口径：探针必须先能红（证伪实验），且"修复态绿"要多次跑**（本次修复态 `0/240` 与 `0/480` 两次都是 0）。
- **证伪实验（"探针能红"的唯一实测证据）**：把 `components/Providers.tsx` 的 SSR 分支**手工改回** `ensureClientI18n` → **冷启动** dev server → 探针得 **`29/240`**，样例行：`例：cookie=ru 的响应渲染区里没有「Доступна кастомизация」，却出现了「Customization Available」`；复原方式**手工改回**（**不用** `git checkout --`），并用 `git hash-object components/Providers.tsx` 证明改前/改后都是 `1ff554da5f15c026ed885d93214db035f0aab982`。

### 6.2 生产构建验证（回答 §5 的未决问题）

1. `cd klearvoy-web && npm run build && npm run start -- -p 3100`（或 `PORT=3100 npm start`）。
2. 对**生产构建**跑 §6.1 探针：`SSR_PROBE_BASE_URL=http://localhost:3100 npm run i18n:probe`。
3. 记录生产命中率（修复前/后），据此**校准 §5 的判断**并写入结论。

### 6.3 新增守卫 / 测试（含测试名与断言，且必须能红）

**（1）源码守卫**：`klearvoy-web/lib/i18nSsrIsolation.test.ts`（风格对齐现有 `lib/rtl.test.ts` / `lib/noEffectSetState.test.ts`，用 `lib/sourceScan.ts` 的读取能力）。

- `it('SSR 渲染不得改写模块级 i18n 单例的语言')`
  - 断言 `components/Providers.tsx` 源码**存在** `typeof window === 'undefined'` 分支（服务端走请求级实例）；
  - 断言该服务端分支**不调用** `ensureI18n(` / `.changeLanguage(`（即不在 SSR 路径改写全局语言）。
- `it('i18n/index.ts 必须提供纯工厂 createRequestI18n')`
  - 断言源码含 `export function createRequestI18n`，且其实现使用 `createInstance(`；
  - 断言工厂体内**不出现** `bootstrapped`（不得触碰模块单例）。
- `it('守卫自身有效（防空转）')`
  - 用一段**必然含 `changeLanguage` 的假源码**反证正则能命中；用一段**不含**的假源码反证不误报（对齐本仓 `rtl.test.ts` 的自检写法）。

**修复前必红**：当前 `Providers.tsx:19` 是 `ensureI18n(resources, initialLang)` 且**无** `typeof window` 分支；`i18n/index.ts` **无** `createRequestI18n` → 上述三条断言在修复前**必然失败**。

**（2）工厂行为单测**：`klearvoy-web/i18n/request-i18n.test.ts`（node 环境，不需 jsdom）。

- `it('createRequestI18n 按请求隔离：不同语言的实例互不影响')`
  ```ts
  const en = createRequestI18n(res, 'en');
  const ru = createRequestI18n(res, 'ru');
  expect(en.language).toBe('en');
  expect(ru.language).toBe('ru');
  expect(en).not.toBe(ru);
  expect(en.t('productDetail.customizationAvailable')).toBe('Customization Available');
  expect(ru.t('productDetail.customizationAvailable')).toBe('Доступна кастомизация');
  ```
  （`res` 用 `en`+`ru` 两个语言包直接 import；断言 `en.language` 在创建 `ru` 之后**仍为 `en`**，这正是当前单例做不到的。）
- `it('（反证）现有单例路径会串语言——修复后此用例应删除/改造')`
  ```ts
  const a = ensureI18n(res, 'en');
  const b = ensureI18n(res, 'ru');
  expect(a).toBe(b);        // 现状：同一个单例
  expect(a.language).toBe('ru'); // 现状：A 的语言被 B 改写 —— 这就是 bug
  ```
  这条在**修复前为绿**（它描述现状），用于**证明根因真实存在**；修复后 `ensureI18n` 收窄为 client-only，应把该用例替换为「client 单例在浏览器语义下仍可用」。

**（3）并发端到端探针**：即 §6.1 的脚本；这是唯一能证明「症状消失」的测试，**必须先在修复前跑红**。

> **防空转总原则**：三条守卫中，(1)(3) 在修复前**必红**、(2) 的工厂用例在修复前因**导出缺失**而红。任何一条在修复前就绿，都说明**判据写错了**（尤其要复查是否误用 `<html lang>`，见 §0 与 §6.1）。

### 6.4 全量回归（修复后必须全过）

| 命令 | 基线 | 要求 |
|------|------|------|
| `npx tsc --noEmit` | 0 错误 | **0 错误** |
| `npm run lint` | 0 errors / 32 warnings | **0 errors / 32 warnings**（warnings 是基线，不修） |
| `npm run test` | 41 文件 / 388 用例 | **只增不减**（新增守卫后应 >388 用例） |
| `npm run smoke` | 8/8 | 不回归（尤其详情页 `<h1>` 仍正确） |

---

## 7. 实施任务分解（Part B）

> 本修复为**定点缺陷修复**，粒度不同于从零建项目；按「修复 / 测试 / 验证」三段组织。

### 7.1 依赖包

**无需新增任何第三方包**（`i18next.createInstance` 为既有依赖 `i18next@^26` 的具名导出；探针脚本仅用 Node 内置 `fetch`）。

### 7.2 任务清单（按依赖排序）

| 任务 ID | 名称 | 涉及文件 | 依赖 | 优先级 |
|---------|------|----------|------|--------|
| **T01** | SSR 请求级 i18n 实例（核心修复） | `klearvoy-web/i18n/index.ts`（+工厂、注释）、`klearvoy-web/components/Providers.tsx`（分流） | — | **P0** |
| **T02** | 守卫与测试（源码守卫 + 工厂单测 + 并发探针脚本 + `package.json` 脚本） | `klearvoy-web/lib/i18nSsrIsolation.test.ts`（新）、`klearvoy-web/i18n/request-i18n.test.ts`（新）、`klearvoy-web/scripts/i18n-ssr-concurrency.mjs`（新）、`klearvoy-web/package.json`（+`i18n:probe`） | T01（探针脚本可先写、先在旧码上跑红） | **P0** |
| **T03** | 生产构建验证 + 全量回归 + 结论回填 | 无源码改动；产出验证报告（回填本文 §5/§6） | T01、T02 | **P0** |

> **执行顺序建议**：T02 的**并发探针**先在 T01 **之前**写好并跑出 `>0`（复现 + 防空转），再落 T01，再跑 T02 的守卫/单测与 T03 的回归。这样每一步都有「先红后绿」的证据。

### 7.3 共享知识（给 Engineer）

- **SSR 判据**：`typeof window === 'undefined'` 表示服务端；客户端组件在 SSR 期间同样执行。
- **实例解析优先级**（react-i18next 17）：`props → I18nContext → 模块级全局`；本方案靠 `I18nextProvider` 走 context。
- **不要**给请求级实例调用 `initReactI18next`（会改 react-i18next 的模块级默认实例）；只 `createInstance().init(...)`。
- **不要**在任何 SSR 路径调用 `ensureI18n` / `changeLanguage`（会改写单例）。
- **`<html lang>`/`<html dir>` 由 cookie 决定，永远正确** —— 不要拿它当并发判据。
- 抓 SSR 一律用**原始 HTML**、**同源 host**（`localhost`，非 `127.0.0.1`，dev 下）。

### 7.4 任务依赖图

```mermaid
graph LR
  T01["T01 修复：请求级 i18n 实例<br/>i18n/index.ts + Providers.tsx"]
  T02["T02 测试：守卫 + 工厂单测 + 并发探针"]
  T03["T03 验证：生产构建 + 全量回归"]
  T02 -->|探针先跑红复现| T01
  T01 --> T02
  T01 --> T03
  T02 --> T03
```

---

## 8. 待确认 / 假设

| # | 项 | 说明 |
|---|----|------|
| Q1 | 生产命中率 | 未实测；需 §6.2 用 `next build`+`next start` 确认（本文 §5 为**有依据的判断**） |
| Q2 | 目标产品 id | 探针默认 `/products/7`（QA 所用）；脚本须先校验该产品同时有 en/ru reviewed 译文，否则改用其它 id 或告警 |
| Q3 | SSR 判据用 `typeof window` 还是 `NEXT_RUNTIME` | 二选一；本文默认 `typeof window`（标准做法） |
| Q4 | 是否顺带把 `ensureI18n` 重命名（如 `ensureClientI18n`）以强化语义 | 可选；重命名会触碰 `api.ts` 注释，收益是「命名即文档」 |
| Q5 | 每请求实例的性能 | 可接受；若压测显示显著，升级为方案 D-2（对外接口不变） |

---

## 附录 A：修复前 / 后 时序图

```mermaid
sequenceDiagram
    autonumber
    participant RA as 请求A(en)
    participant RB as 请求B(ru)
    participant Singleton as i18n 单例(全局)
    participant A_child as A 的 ProductDetailClient

    Note over RA,Singleton: 修复前（现状）
    RA->>Singleton: ensureI18n(res,'en') → language='en'
    RB->>Singleton: ensureI18n(res,'ru') → language='ru'（改写全局）
    RA->>RA: await getProduct(...) 期间被 B 插队
    RA->>A_child: SSR 渲染
    A_child->>Singleton: 读 i18n.language
    Singleton-->>A_child: 'ru' ❌（A 渲染成俄语）

    Note over RA,A_child: 修复后
    RA->>RA: createRequestI18n(res,'en') → 请求级实例A(language='en')
    RB->>RB: createRequestI18n(res,'ru') → 请求级实例B(language='ru')
    RA->>A_child: I18nextProvider 下发实例A
    A_child->>A_child: useTranslation() 读实例A
    A_child-->>RA: 'en' ✅（不受 B 影响）
```

## 附录 B：组件/实例关系图

```mermaid
classDiagram
    class RootLayout {
      <<server component>>
      +lang = resolveLang(cookie)
      +html lang/dir (由 cookie 决定，恒正确)
    }
    class I18nModule {
      <<i18n/index.ts>>
      +createRequestI18n(resources, lng) I18nInstance  %% 新增：纯工厂
      +ensureI18n(resources, lng) I18nInstance         %% 收窄为 client-only
      +default singleton
    }
    class Providers {
      <<client component, 在 SSR 也执行>>
      +typeof window==='undefined' ? createRequestI18n : ensureI18n
    }
    class I18nextProvider {
      <<react-i18next>>
      +I18nContext.Provider value={i18n}
    }
    class Consumers {
      ProductDetailClient
      Footer
      Navbar
      ProductShowcase
      CasesClient
      NewsClient
      DownloadClient
      ProductsClient
      LanguageSwitcher
    }
    class ApiClient {
      <<lib/api.ts, 浏览器端>>
      +i18n.t() (模块级单例)
    }

    RootLayout --> Providers : initialLang / resources
    Providers --> I18nModule : SSR: createRequestI18n / CSR: ensureI18n
    Providers --> I18nextProvider : i18n 实例
    I18nextProvider --> Consumers : useTranslation() 读 context
    ApiClient --> I18nModule : 仅客户端用 default singleton
```

---

*本文件为设计阶段产出，未修改任何代码。所有结论均以仓库文件与行号、以及 `node_modules` 中 i18next/react-i18next 源码为依据；标注「需实测」的项已列入 §6 验证计划。*
