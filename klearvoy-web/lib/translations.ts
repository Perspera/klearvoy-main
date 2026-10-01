/**
 * 多语言译文的**唯一取值原语**：按语言取值 + 状态判断 + 回退链。
 *
 * 背景（B11 多语言迁移）：产品的名称/描述、系列的名称/描述、新闻的标题/摘要/正文、
 * 案例的标题/描述都已从「固定双语列」（`nameCn`/`nameEn`…）迁到「一行一语言的翻译表」，
 * 后端响应里统一是一个 `translations` 映射（键=语言码，值=该语言的条目）。
 * 于是"按当前语言取哪个字段、取不到怎么回退、草稿算不算数"这套逻辑从四处各写一遍
 * 收敛到本模块一处——**四处各写一份回退链就是"改一边忘一边"的漂移源**，
 * 而漂移的表现是静默的（页面显示空串 / 显示了不该显示的草稿）。
 *
 * 三条口径（写死在这里，别在调用方重新发明）：
 *
 * 1. **回退链 = 请求语言 → en → zh**。旧的两列实现是 `zh ? cn||en : en||cn`：
 *    请求 zh 时 zh→en，请求其它语言时 en→zh。新链在"只有 en/zh 两种语言"的数据上
 *    与旧实现**完全等价**（请求 ru 且无 ru 行时，落到 en||zh），但对新增的 8 种语言
 *    多了一层"先试请求语言"——这正是本次迁移要的能力。
 * 2. **只有显式 `reviewed` 可读（严格白名单）**：`draft`、以及**任何缺 `reviewStatus` 的条目**
 *    （旧数据 / 后端漏填 / 字段被裁剪）都视同不存在。后端公开读接口已只返回 `reviewed` 行，
 *    但前端这一层是**纵深防御**（设计 §1.2 要求两层过滤）；而白名单方向才是安全的那一侧——
 *    未知状态一律**不显示**，而不是"没说是 draft 就放行"（fail-open 会把漏填当成已校对）。
 *    管理端的预览也复用本函数（那里能看到草稿），故这层过滤对预览同样生效。
 * 3. **"只有空白"视为缺失**（后台容易误输入空格），并**永远返回字符串**——
 *    绝不返回 `undefined`/`null`，否则 React 会把它渲染成空、字面量 `undefined`
 *    会直接进 DOM（这是本仓库修过的事故）。
 *
 * ⚠️ 本模块**没有**运行时副作用、也不 import `lib/api.ts`（那个模块顶层会 `import i18n`
 * 并 `new ApiClient()`）：`lib/news.ts` / `lib/cases.ts` / `lib/catalog.ts` 会被服务端组件
 * （新闻/案例详情页、`app/sitemap.ts`、首页 `LatestNews`）import，不能顺带初始化浏览器端单例。
 */

/**
 * 可翻译字段名（五实体字段集的并集：产品/系列=`name`+`description`；
 * 新闻=`title`+`summary`+`content`；案例=`title`+`description`；
 * **风格系列（`product_styles`）=`name`+`description`+ 4 个营销属性**）。
 *
 * 风格系列的 4 个营销属性（风格关键词 / 目标客户 / 价格定位 / 设计特征）与名称/描述同存于
 * `product_style_translations` 一行里，后台字典页要**逐语言**编辑它们。把它们加进本并集，
 * `lib/translation-form.ts#readForm`（按 `field.key` 索引 `TranslationEntry`）与
 * `TranslationFieldSpec` 才能覆盖这 4 个键——否则 `style-form-mapping.ts` 只能靠 `as` 断言，
 * 那正是本模块想消灭的"把类型系统关掉"。
 */
export type TranslatableField =
  | 'name'
  | 'title'
  | 'description'
  | 'summary'
  | 'content'
  | 'styleKeywords'
  | 'targetCustomers'
  | 'pricePositioning'
  | 'designFeatures';

/**
 * 单语言译文条目的**最小结构形状**。
 *
 * 为什么不直接 import 契约里的 `ProductTranslationResponse` 等：本模块要同时服务四种实体，
 * 且**不能**依赖契约产物（那会把"取值逻辑"和"生成产物"耦合起来）。这里只声明"取值时
 * 会碰到的字段"，具体实体的收窄类型在 `lib/contract.ts`（`ProductTranslationEntry` 等），
 * 它们都满足本结构（`reviewStatus` + 若干可空字符串字段），因此可赋给 `Translations`。
 */
export type TranslationEntry = Partial<Record<TranslatableField, string | null>> & {
  /**
   * 校对状态：`draft` / `reviewed`。
   *
   * **缺省（undefined）视为不可读**（严格白名单：只有显式 `reviewed` 才可读）。
   * 之所以不是"缺省视为可用"：那会让"后端漏填/字段被裁剪/旧数据"统统被当成已校对而显示出来。
   */
  reviewStatus?: string | null;
};

/** 译文映射：键为语言码（10 个受支持语言），值为该语言的条目。可能整体缺失（旧数据）。 */
export type Translations = Record<string, TranslationEntry> | null | undefined;

/**
 * 回退链：**请求语言 → en → zh**（去重、保持顺序）。
 *
 * 语言码统一小写比较（`SupportedLangs` 全小写；`lang` 来自 i18n，理论上也是小写，
 * 但 `zh-CN` 这类带地区的写法曾在别处出现过——归一到 `zh` 才不会把它当成"一个不存在的语言"
 * 而错误地先落到 en）。
 */
function fallbackLangs(lang: string): string[] {
  const requested = (lang ?? '').trim().toLowerCase();
  // `zh-CN` / `zh-TW` 归一到 `zh`（与 `lib/news.ts` 旧实现的 `startsWith('zh')` 同口径）。
  const normalized = requested.startsWith('zh') ? 'zh' : requested;
  const chain: string[] = [];
  for (const candidate of [normalized, 'en', 'zh']) {
    if (candidate !== '' && !chain.includes(candidate)) chain.push(candidate);
  }
  return chain;
}

/** 条目是否**可读**（严格白名单：只有显式 `reviewed`）且该字段**有非空值**；否则返回空串。 */
function readableValue(entry: TranslationEntry | undefined, field: TranslatableField): string {
  if (!entry) return '';
  // 严格白名单：只有显式 `reviewed` 可读。`draft` 与**任何缺 `reviewStatus` 的条目**都视同不存在
  // （设计 §1.2：公开读后端已过滤 reviewed，管理端预览会复用本函数；白名单方向是安全的那一侧）。
  if ((entry.reviewStatus ?? '').toLowerCase() !== 'reviewed') return '';
  const value = entry[field];
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * 按语言取某字段的译文，走回退链；取不到返回**空串**（永不返回 undefined/null）。
 *
 * @param translations 译文映射（键=语言码），可能是 undefined/null（旧数据/字段缺失）
 * @param lang         请求语言（如 `ru`、`zh`）
 * @param field        要取的字段（`name` / `title` / `description` / `summary` / `content`）
 */
export function pickTranslated(
  translations: Translations,
  lang: string,
  field: TranslatableField
): string {
  for (const candidate of fallbackLangs(lang)) {
    const value = readableValue(translations?.[candidate], field);
    if (value !== '') return value;
  }
  return '';
}

/**
 * 取某语言的**原始条目**（不做回退、不判 draft）——供管理端"展示 / 编辑某个具体语言"用。
 *
 * 与 `pickTranslated` 的差别是**口径不同**：那是**展示口径**（回退链 + 严格白名单只保留 reviewed），
 * 这是**数据口径**（原样取出某语言的存值，草稿也要能编辑）。管理端要的是后者；
 * 公开页要的是前者。把两者分开，才不会出现"编辑页把回退值当成该语言的值又存回去"。
 */
export function translationEntry(
  translations: Translations,
  lang: string
): TranslationEntry | undefined {
  const key = (lang ?? '').trim().toLowerCase();
  if (key === '') return undefined;
  // `zh-CN` / `zh-TW` 归一到 `zh`（与回退链同口径）。
  const normalized = key.startsWith('zh') ? 'zh' : key;
  return translations?.[normalized] ?? undefined;
}

/**
 * 该译文映射里是否存在**任意语言**的可用名称（已校对 `reviewed`、非空）。
 *
 * 用于"系列字典项是否要保留""聚合时是否用字典译文覆盖产品上的旧值"这类判断——
 * 它问的是"这份译文整体上有没有名字"，而不是"某个语言有没有"。
 */
export function hasReadableName(translations: Translations): boolean {
  if (!translations) return false;
  for (const entry of Object.values(translations)) {
    // 与 readableValue 同一口径：严格白名单，只有显式 `reviewed` 才算"可用名称"。
    if (entry && (entry.reviewStatus ?? '').toLowerCase() === 'reviewed') {
      const name = entry.name;
      if (typeof name === 'string' && name.trim() !== '') return true;
    }
  }
  return false;
}
