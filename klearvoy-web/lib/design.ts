/**
 * 青砚 · Celadon Ink（样卡 v3）的色值。
 * 运行期以 `app/globals.css` 的同名 CSS 变量为准；这里的 hex 给测试和
 * 不能直接写 `var()` 的对比度断言用，两边必须是同一组数。
 */
export const CELADON_INK = {
  ink: '#12161A',
  inkSoft: '#1E262D',
  slate: '#3A4550',
  muted: '#6B7785',
  border: '#D5DCE3',
  surface: '#F3F6F8',
  surfaceRaised: '#FFFFFF',
  /** 样卡 `table.data tr:hover` 的行底。不在 :root 色板名单里，但是后台表格的指定悬停色。 */
  surfaceHover: '#FAFCFB',
  accent: '#4F7F72',
  accentHover: '#3F6A5F',
  accentSoft: '#D9E8E3',
  accentDeep: '#2F5249',
  danger: '#B42318',
  dangerSoft: '#FEE4E2',
  success: '#067647',
  successSoft: '#DCFAE6',
  /**
   * 样卡 `.status.draft` 用了 `var(--warning)` / `var(--warning-soft)`，
   * 但样卡 `:root` 没有写出这两个值。成功 / 危险在样卡里是
   * `#067647`/`#DCFAE6` 与 `#B42318`/`#FEE4E2`，警告沿用同一组状态色的
   * `#B54708` / `#FEF0C7`，不要退回 Tailwind 琥珀（`#b45309`）。
   */
  warning: '#B54708',
  warningSoft: '#FEF0C7',
} as const;

/**
 * 间距阶梯：4px 为基，从 16px 起按 8px 走（4/8）。
 * 不设 20 / 28 / 36 这类半档。运行期变量名是 `--space-<key>`，
 * 与 `app/globals.css` 必须逐项相同（`lib/design.test.ts` 守）。
 *
 * 语义间距（壳、区块、hero）是这些档的别名，不另起一档：
 * - shell 24 / shell-lg 32（后台主区）
 * - block 64（页脚、新闻置顶）
 * - section-list 80（列表内容区）
 * - hero / section 96（内页 hero 内边距；首页区块从 128 收到这一档）
 */
export const SPACING = {
  '1': '4px',
  '2': '8px',
  '3': '12px',
  '4': '16px',
  '6': '24px',
  '8': '32px',
  '10': '40px',
  '12': '48px',
  '16': '64px',
  '20': '80px',
  '24': '96px',
} as const;

/**
 * H1–Caption。字号是阶梯，不是页面里随手写的 `text-5xl` / `text-[13px]`。
 * 变量名 `--type-<key>`（`h2-lg` → `--type-h2-lg`）。
 *
 * | 档 | 尺寸 | 用在 |
 * |---|---|---|
 * | h1 | 36–52px | 首页与列表页 hero 标题（同一档，不再 hero 72 / 内页 48） |
 * | h2 / h2-lg | 26 / 30px | 区块与列表标题（窄屏 / `md` 起） |
 * | h3 | 22px | 后台页题（字重仍 700，见下） |
 * | h4 | 18px | 卡片级标题 |
 * | body | 16px | 长文、前台正文 |
 * | body-sm | 14px | 界面正文、后台默认字号、导航 |
 * | caption | 12px | 眉题、表头、说明 |
 *
 * 产品竖卡上的 10 / 11 / 13px 是样卡 v4 的卡片微排版，停在 Caption 之下，
 * 不往阶梯里再加半档，也不在这一批改掉。
 */
export const TYPE_SCALE = {
  h1: 'clamp(2.25rem, 4vw + 1rem, 3.25rem)',
  h2: '1.625rem',
  'h2-lg': '1.875rem',
  h3: '1.375rem',
  h4: '1.125rem',
  body: '1rem',
  'body-sm': '0.875rem',
  caption: '0.75rem',
} as const;

/**
 * 样卡圆角四档。页面类名仍然只用两档（见下），数值对上样卡的 lg 与 pill。
 */
export const RADIUS = {
  sm: '6px',
  md: '10px',
  lg: '16px',
  pill: '999px',
} as const;

/**
 * 设计档位（E 组设计统一批，2026-09-16；强调色于青砚批次改为 Celadon；
 * 间距与字号阶梯于 2026-11 补上）。
 *
 * 这个文件是**档位的单一事实源**。档位本身写在注释里（它们是约定，不是运行期常量），
 * 但凡是"多处复用、抄一遍就会漂移"的取值，都以常量形式落在这里，由 `lib/design.test.ts` 守。
 *
 * ## 圆角：类名两档，数值对样卡
 * 样卡写出 6 / 10 / 16 / pill。全站类名不跟着拆成四档——拆开会把卡片、按钮、输入框
 * 一起改圆，这一批不做整站视觉重写。类名规则仍是：
 * - `rounded-full` —— 胶囊与圆形：pill 按钮、头像、图标圆底、徽章 / chip、小色块（= `--kv-radius-pill`）
 * - `rounded-2xl`  —— 容器与控件：卡片、面板、输入框、按钮、缩略图（= `--kv-radius-lg`，16px）
 *
 * 变量名带 `kv-`：Tailwind v4 的 `rounded-*` 已经占用 `--radius-sm/md/lg`，
 * 写进 `:root` 会把那些工具类的半径一起改掉。
 * `--kv-radius-sm`（6）与 `--kv-radius-md`（10）只作为命名档存在，新代码不要再发明 20px 一类的圆角。
 * 后台 `.admin-card` 原先的 20px 收到 `--kv-radius-lg`。
 *
 * 此前是 5 档混用（xl×115 / 2xl×82 / lg×78 / full×67 / sm×13），没有任何规则。
 * 收敛时的一个实现细节：对很小的元素（如 20×14 的旗帜、10×10 的图例点、32×32 的分页页码），
 * `rounded-2xl` 与 `rounded-full` 的**渲染结果完全相同**——CSS 会把超出半边的圆角按比例压回去
 * （`border-radius: 16px` 落在 20×14 的盒子上，实际用值就是 7px）。所以这类元素取 `rounded-full`
 * 只是把意图写明白，不是视觉改动。
 *
 * ## 标题字重：600
 * base 层 `h1~h6` 就是 600（此前是 700，但六个主页面几乎每处都覆盖回 600）。
 *
 * ## 图标字重：bold
 * 内部包装 `@phosphor-icons/react/dist/ssr`，字重统一取 `bold`（最接近此前 2px/24 描边的视觉）。
 * 调用点**不得自传 `weight`**——档位在 `components/icons` 内统一决定。
 * （Phosphor 没有 `strokeWidth`，只有 weight 体系，所以"统一笔触"与"迁 Phosphor"是互斥的两套。）
 *
 * ## 灰阶：只有 zinc
 * 冷灰 `gray-*`（Tailwind 默认灰，偏蓝）整套已从 `globals.css` 删除。
 * 页脚此前用 `bg-gray-900`（#111827）配全站的 `bg-zinc-950`（#09090B），
 * 两者亮度几乎相同（对比度 1.0:1）但色相不同——页脚会单独"发蓝"，是唯一肉眼可见的破绽。
 */

/**
 * 分类 / 行业标签的徽章配色。
 *
 * 案例页（行业）与新闻页（分类）共用同一个值：**它们本来就该长得一样**。
 * 此前两边各维护一张 pastel 配色表（案例 6 色、新闻 4 色），既与全站单色语言冲突，
 * 又是同一件事的两份实现——改一边忘一边就漂移。
 *
 * 取值必须是中性 zinc，`lib/design.test.ts` 会拦住往这里加 pastel 色。
 */
export const BADGE_STYLE = 'bg-zinc-100 text-zinc-700';
