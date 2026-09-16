import type { SVGProps } from 'react';
import {
  ArrowDown as PhArrowDown,
  ArrowLeft as PhArrowLeft,
  ArrowRight as PhArrowRight,
  ArrowUp as PhArrowUp,
  ArrowsClockwise as PhArrowsClockwise,
  Archive as PhArchive,
  CaretDown as PhCaretDown,
  CaretLeft as PhCaretLeft,
  CaretRight as PhCaretRight,
  ChartPie as PhChartPie,
  Check as PhCheck,
  CheckCircle as PhCheckCircle,
  Clock as PhClock,
  CloudArrowUp as PhCloudArrowUp,
  CopySimple as PhCopySimple,
  Cube as PhCube,
  CurrencyDollar as PhCurrencyDollar,
  Database as PhDatabase,
  DownloadSimple as PhDownloadSimple,
  EnvelopeSimple as PhEnvelopeSimple,
  FileText as PhFileText,
  Files as PhFiles,
  Folder as PhFolder,
  Gear as PhGear,
  Globe as PhGlobe,
  House as PhHouse,
  Image as PhImage,
  Lightning as PhLightning,
  LinkedinLogo as PhLinkedinLogo,
  List as PhList,
  ListDashes as PhListDashes,
  Lock as PhLock,
  MagnifyingGlass as PhMagnifyingGlass,
  MagnifyingGlassMinus as PhMagnifyingGlassMinus,
  MagnifyingGlassPlus as PhMagnifyingGlassPlus,
  MapPin as PhMapPin,
  PencilSimple as PhPencilSimple,
  Phone as PhPhone,
  Question as PhQuestion,
  Sliders as PhSliders,
  SquaresFour as PhSquaresFour,
  Trash as PhTrash,
  Users as PhUsers,
  Warning as PhWarning,
  WarningCircle as PhWarningCircle,
  WhatsappLogo as PhWhatsappLogo,
  X as PhX,
} from '@phosphor-icons/react/dist/ssr';
import type { IconWeight } from '@phosphor-icons/react';

/**
 * 图标集（单一来源）—— 基于 Phosphor。
 *
 * ## 为什么有这一层
 * 业务侧**只 import 这个模块**，不直接 import `@phosphor-icons/react`。
 * 这一层负责三件业务侧不该关心的事：统一字重、统一 `aria-hidden`、
 * 给方向性图标内置 RTL 镜像。将来要换图标库（或换回手写）**只改这一个文件**——
 * 这正是先把 86 处手写图标收敛成 38 个组件的价值所在。
 *
 * ## 为什么是 Phosphor
 * 此前那套手写图标是 Heroicons 的描边风格（`viewBox 0 0 24 24` + `stroke-width 2`），
 * 38 个形状被复制了 86 次。改用 Phosphor 换到填充路径 + 字重体系，换来 1513 个现成图标。
 *
 * ⚠️ **Phosphor 没有 `strokeWidth`**：笔画粗细由 `weight` 决定，不能微调 0.5px。
 * 也就是说这次迁移是**换了一套造型语言**，不是"换一种写法"。
 *
 * ## 约定
 * - 尺寸走 `size` prop（px，默认 20），不再用 `w-4 h-4` 这类类名。
 * - 颜色一律 `currentColor`，由父级 `text-*` 决定。
 * - **默认 `aria-hidden="true"`**：Phosphor 自己不会加（只在传了 `alt` 时补一个 `<title>`），
 *   而这些图标都是装饰性的——旁边有文字，或父级 `<button>`/`<a>` 自带 `aria-label`。
 *   需要单独表达语义时传 `aria-label` 并显式 `aria-hidden={false}`。
 * - **方向性图标内置 `rtl:rotate-180`**，且用逻辑方向命名
 *   （`ChevronStart`/`ChevronEnd` 而不是 left/right）——从命名上就不给写反的机会。
 *   实测这类漏改在收敛前发生过 5 次，所以内置是唯一可靠的办法。
 *   （Phosphor 的 `mirrored` prop 是**静态** `scale(-1,1)`，不是 RTL 感知的，用不了。）
 *
 * ## 导出名保持不变
 * 38 个导出名与收敛前完全一致（`XMark`/`ChevronStart`/`DocumentDuplicate`…），
 * 所以 86 处调用点一行都不用改——库换了，接口没换。
 */

/**
 * 全站图标字重。
 *
 * 取 `bold` 是因为它最接近迁移前那套手写图标的观感（24 视口 / 2px 描边）；
 * `regular` 会明显更细。**想换观感只改这一个常量**——不要在调用点逐个传 weight，
 * 那会把"档位"重新打散成 86 个各自为政的决定。
 */
const WEIGHT: IconWeight = 'bold';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  /** 渲染尺寸（px）。默认 20，对应全站最常见的 w-5 h-5。 */
  size?: number;
}

/** 方向性图标在 RTL 下的镜像类。 */
const RTL_MIRROR = 'rtl:rotate-180';

/** 方向性图标：把镜像类拼进 className（调用方不需要也不应该自己判断该不该镜像）。 */
function mirror(className?: string) {
  return className ? `${RTL_MIRROR} ${className}` : RTL_MIRROR;
}

/** 非方向性图标的公共参数。 */
function common({ size = 20, className, ...rest }: IconProps) {
  return { size, weight: WEIGHT, 'aria-hidden': true as const, className, ...rest };
}

/* ------------------------------------------------------------------ *
 * 方向性图标（内置 RTL 镜像）
 * ------------------------------------------------------------------ */

/** 指向行尾的箭头（LTR 下即右箭头）—— 出现 11 处。 */
export function ArrowRight({ className, ...rest }: IconProps) {
  return <PhArrowRight {...common({ className: mirror(className), ...rest })} />;
}

/** 指向行首的箭头（LTR 下即左箭头，用于"返回"）—— 出现 3 处。 */
export function ArrowLeft({ className, ...rest }: IconProps) {
  return <PhArrowLeft {...common({ className: mirror(className), ...rest })} />;
}

/** 指向行首的尖角 —— 出现 2 处。 */
export function ChevronStart({ className, ...rest }: IconProps) {
  return <PhCaretLeft {...common({ className: mirror(className), ...rest })} />;
}

/** 指向行尾的尖角 —— 出现 2 处。 */
export function ChevronEnd({ className, ...rest }: IconProps) {
  return <PhCaretRight {...common({ className: mirror(className), ...rest })} />;
}

/* ------------------------------------------------------------------ *
 * 其余图标
 * ------------------------------------------------------------------ */

export function Archive(props: IconProps) {
  return <PhArchive {...common(props)} />;
}

export function ArrowDown(props: IconProps) {
  return <PhArrowDown {...common(props)} />;
}

export function ArrowUp(props: IconProps) {
  return <PhArrowUp {...common(props)} />;
}

export function Bolt(props: IconProps) {
  return <PhLightning {...common(props)} />;
}

export function ChartPie(props: IconProps) {
  return <PhChartPie {...common(props)} />;
}

export function Check(props: IconProps) {
  return <PhCheck {...common(props)} />;
}

export function CheckCircle(props: IconProps) {
  return <PhCheckCircle {...common(props)} />;
}

export function ChevronDown(props: IconProps) {
  return <PhCaretDown {...common(props)} />;
}

export function Clock(props: IconProps) {
  return <PhClock {...common(props)} />;
}

export function CloudUpload(props: IconProps) {
  return <PhCloudArrowUp {...common(props)} />;
}

/** 复制（两个重叠的方框）。 */
export function Copy(props: IconProps) {
  return <PhCopySimple {...common(props)} />;
}

export function Cube(props: IconProps) {
  return <PhCube {...common(props)} />;
}

export function CurrencyDollar(props: IconProps) {
  return <PhCurrencyDollar {...common(props)} />;
}

export function Database(props: IconProps) {
  return <PhDatabase {...common(props)} />;
}

export function Document(props: IconProps) {
  return <PhFileText {...common(props)} />;
}

/** 文档副本（两张重叠的纸）—— 出现 6 处，是空态插图的主力。 */
export function DocumentDuplicate(props: IconProps) {
  return <PhFiles {...common(props)} />;
}

export function Download(props: IconProps) {
  return <PhDownloadSimple {...common(props)} />;
}

export function Envelope(props: IconProps) {
  return <PhEnvelopeSimple {...common(props)} />;
}

export function ExclamationCircle(props: IconProps) {
  return <PhWarningCircle {...common(props)} />;
}

export function Folder(props: IconProps) {
  return <PhFolder {...common(props)} />;
}

export function Gear(props: IconProps) {
  return <PhGear {...common(props)} />;
}

export function Globe(props: IconProps) {
  return <PhGlobe {...common(props)} />;
}

export function GridView(props: IconProps) {
  return <PhSquaresFour {...common(props)} />;
}

export function Home(props: IconProps) {
  return <PhHouse {...common(props)} />;
}

export function ListView(props: IconProps) {
  return <PhListDashes {...common(props)} />;
}

export function Lock(props: IconProps) {
  return <PhLock {...common(props)} />;
}

export function MagnifyingGlass(props: IconProps) {
  return <PhMagnifyingGlass {...common(props)} />;
}

/** 放大（放大镜 + 号）—— 详情页图片放大态用。 */
export function MagnifyingGlassPlus(props: IconProps) {
  return <PhMagnifyingGlassPlus {...common(props)} />;
}

/** 缩小（放大镜 − 号）—— 详情页图片放大态用。 */
export function MagnifyingGlassMinus(props: IconProps) {
  return <PhMagnifyingGlassMinus {...common(props)} />;
}

export function MapPin(props: IconProps) {
  return <PhMapPin {...common(props)} />;
}

export function Menu(props: IconProps) {
  return <PhList {...common(props)} />;
}

export function Pencil(props: IconProps) {
  return <PhPencilSimple {...common(props)} />;
}

export function Phone(props: IconProps) {
  return <PhPhone {...common(props)} />;
}

export function Photo(props: IconProps) {
  return <PhImage {...common(props)} />;
}

export function QuestionMarkCircle(props: IconProps) {
  return <PhQuestion {...common(props)} />;
}

export function Refresh(props: IconProps) {
  return <PhArrowsClockwise {...common(props)} />;
}

/** 滑杆/调节（关于页"强项"用）。 */
export function Sliders(props: IconProps) {
  return <PhSliders {...common(props)} />;
}

export function Trash(props: IconProps) {
  return <PhTrash {...common(props)} />;
}

export function Users(props: IconProps) {
  return <PhUsers {...common(props)} />;
}

export function Warning(props: IconProps) {
  return <PhWarning {...common(props)} />;
}

export function XMark(props: IconProps) {
  return <PhX {...common(props)} />;
}

/** WhatsApp 品牌标。 */
export function WhatsappLogo(props: IconProps) {
  return <PhWhatsappLogo {...common(props)} />;
}

/** LinkedIn 品牌标。 */
export function LinkedinLogo(props: IconProps) {
  return <PhLinkedinLogo {...common(props)} />;
}
