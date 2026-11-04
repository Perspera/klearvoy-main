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
  accent: '#4F7F72',
  accentHover: '#3F6A5F',
  accentSoft: '#D9E8E3',
  accentDeep: '#2F5249',
  danger: '#B42318',
  dangerSoft: '#FEE4E2',
  success: '#067647',
  successSoft: '#DCFAE6',
  warning: '#B54708',
  warningSoft: '#FEF0C7',
} as const;

/**
 * 设计档位（E 组设计统一批，2026-09-16；强调色于青砚批次改为 Celadon）。
 *
 * 这个文件是**档位的单一事实源**。档位本身写在注释里（它们是约定，不是运行期常量），
 * 但凡是"多处复用、抄一遍就会漂移"的取值，都以常量形式落在这里，由 `lib/design.test.ts` 守。
 *
 * ## 圆角：只有两档
 * - `rounded-full` —— 胶囊与圆形：pill 按钮、头像、图标圆底、徽章 / chip、小色块
 * - `rounded-2xl`  —— 所有容器与控件：卡片、面板、输入框、按钮、缩略图、骨架条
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
