import type { ReactNode, SVGProps } from 'react';

/**
 * 图标集（单一来源）。
 *
 * ## 为什么有这个文件
 * 此前全站图标是 108 处手写 `<svg>`，其中 **38 个形状被复制了 86 次**——
 * 最典型的是一支 CTA 箭头写了 11 份、关闭叉写了 8 份。复制粘贴的代价不只是啰嗦：
 * 每份都要自己记得加 `rtl:rotate-180`，而**实测发现后台有 5 处漏了**
 * （返回箭头 3 处、灯箱翻页 2 处），阿语/希伯来语下箭头会指反。
 * 收敛到这里之后，"该镜像的图标有没有镜像"变成结构问题而不是记性问题。
 *
 * ## 约定
 * - 只放**图标**。语言旗帜（`viewBox 0 0 30 20`）、播放键/进度环
 *   （`0 0 20 20` 的圆形图形）、多路径插图仍留在原地手写——它们不是图标。
 * - 尺寸走 `size` prop（px），不再用 `w-4 h-4` 这类类名：与 Phosphor 等图标库的
 *   API 对齐，将来若要换库只需改这一个文件（业务侧只 import 本地模块）。
 * - 颜色一律 `currentColor`，由父级 `text-*` 决定。
 * - **默认 `aria-hidden="true"`**：这些图标全是装饰性的——旁边有文字，或父级
 *   `<button>`/`<a>` 自带 `aria-label`。需要单独表达语义时传 `aria-label` 并
 *   显式 `aria-hidden={false}`。
 * - **方向性图标内置 `rtl:rotate-180`**，且用逻辑方向命名
 *   （`ChevronStart`/`ChevronEnd` 而不是 left/right）——从命名上就不给写反的机会。
 *
 * ## 档位
 * 笔触统一 `strokeWidth={2}`（E 组设计统一批定的档位，见 `lib/design.ts`）。
 * 守卫 `lib/icon.test.ts` 会拦住"又在页面里手写一个图标"。
 */

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  /** 渲染尺寸（px）。默认 20，对应全站最常见的 w-5 h-5。 */
  size?: number;
}

/** 方向性图标在 RTL 下的镜像类。 */
const RTL_MIRROR = 'rtl:rotate-180';

/** 描边图标的共同底子。 */
function StrokeIcon({ size = 20, className, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      {children}
    </svg>
  );
}

/** 填充型图标（品牌标）：不用描边，只吃 currentColor。 */
function FilledIcon({ size = 20, className, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      {children}
    </svg>
  );
}

/** 方向性图标：把镜像类拼进 className。 */
function mirror(className?: string) {
  return className ? `${RTL_MIRROR} ${className}` : RTL_MIRROR;
}

/**
 * Archive —— 出现 1 处。
 */
export function Archive(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
    </StrokeIcon>
  );
}

/**
 * ArrowDown —— 出现 1 处。
 */
export function ArrowDown(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M19 14l-7 7m0 0l-7-7m7 7V3" />
    </StrokeIcon>
  );
}

/**
 * ArrowLeft（**方向性**：内置 RTL 镜像）—— 出现 3 处。
 * 命名用逻辑方向而非 left/right：调用方不需要、也不应该自己判断该不该镜像。
 */
export function ArrowLeft({ className, ...rest }: IconProps) {
  return (
    <StrokeIcon className={mirror(className)} {...rest}>
      <path d="M10 19l-7-7m0 0l7-7m-7 7h18" />
    </StrokeIcon>
  );
}

/**
 * ArrowRight（**方向性**：内置 RTL 镜像）—— 出现 11 处。
 * 命名用逻辑方向而非 left/right：调用方不需要、也不应该自己判断该不该镜像。
 */
export function ArrowRight({ className, ...rest }: IconProps) {
  return (
    <StrokeIcon className={mirror(className)} {...rest}>
      <path d="M17 8l4 4m0 0l-4 4m4-4H3" />
    </StrokeIcon>
  );
}

/**
 * ArrowUp —— 出现 1 处。
 */
export function ArrowUp(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M5 10l7-7m0 0l7 7m-7-7v18" />
    </StrokeIcon>
  );
}

/**
 * Bolt —— 出现 1 处。
 */
export function Bolt(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M13 10V3L4 14h7v7l9-11h-7z" />
    </StrokeIcon>
  );
}

/**
 * Check —— 出现 3 处。
 */
export function Check(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M5 13l4 4L19 7" />
    </StrokeIcon>
  );
}

/**
 * CheckCircle —— 出现 1 处。
 */
export function CheckCircle(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </StrokeIcon>
  );
}

/**
 * ChevronDown —— 出现 2 处。
 */
export function ChevronDown(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M19 9l-7 7-7-7" />
    </StrokeIcon>
  );
}

/**
 * ChevronEnd（**方向性**：内置 RTL 镜像）—— 出现 2 处。
 * 命名用逻辑方向而非 left/right：调用方不需要、也不应该自己判断该不该镜像。
 */
export function ChevronEnd({ className, ...rest }: IconProps) {
  return (
    <StrokeIcon className={mirror(className)} {...rest}>
      <path d="M9 5l7 7-7 7" />
    </StrokeIcon>
  );
}

/**
 * ChevronStart（**方向性**：内置 RTL 镜像）—— 出现 2 处。
 * 命名用逻辑方向而非 left/right：调用方不需要、也不应该自己判断该不该镜像。
 */
export function ChevronStart({ className, ...rest }: IconProps) {
  return (
    <StrokeIcon className={mirror(className)} {...rest}>
      <path d="M15 19l-7-7 7-7" />
    </StrokeIcon>
  );
}

/**
 * Clock —— 出现 1 处。
 */
export function Clock(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
    </StrokeIcon>
  );
}

/**
 * CloudUpload —— 出现 1 处。
 */
export function CloudUpload(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
    </StrokeIcon>
  );
}

/**
 * Copy —— 出现 1 处。
 */
export function Copy(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
    </StrokeIcon>
  );
}

/**
 * Cube —— 出现 2 处。
 */
export function Cube(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
    </StrokeIcon>
  );
}

/**
 * Database —— 出现 1 处。
 */
export function Database(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" />
    </StrokeIcon>
  );
}

/**
 * Document —— 出现 3 处。
 */
export function Document(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </StrokeIcon>
  );
}

/**
 * DocumentDuplicate —— 出现 6 处。
 */
export function DocumentDuplicate(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
    </StrokeIcon>
  );
}

/**
 * Download —— 出现 4 处。
 */
export function Download(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
    </StrokeIcon>
  );
}

/**
 * Envelope —— 出现 3 处。
 */
export function Envelope(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
    </StrokeIcon>
  );
}

/**
 * ExclamationCircle —— 出现 1 处。
 */
export function ExclamationCircle(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </StrokeIcon>
  );
}

/**
 * Folder —— 出现 1 处。
 */
export function Folder(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
    </StrokeIcon>
  );
}

/**
 * GridView —— 出现 1 处。
 */
export function GridView(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
    </StrokeIcon>
  );
}

/**
 * Home —— 出现 1 处。
 */
export function Home(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
    </StrokeIcon>
  );
}

/**
 * LinkedinLogo（品牌标，填充型）—— 出现 1 处。
 */
export function LinkedinLogo(props: IconProps) {
  return (
    <FilledIcon {...props}>
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </FilledIcon>
  );
}

/**
 * ListView —— 出现 1 处。
 */
export function ListView(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M4 6h16M4 10h16M4 14h16M4 18h16" />
    </StrokeIcon>
  );
}

/**
 * MagnifyingGlass —— 出现 4 处。
 */
export function MagnifyingGlass(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
    </StrokeIcon>
  );
}

/**
 * Menu —— 出现 1 处。
 */
export function Menu(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </StrokeIcon>
  );
}

/**
 * Pencil —— 出现 1 处。
 */
export function Pencil(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
    </StrokeIcon>
  );
}

/**
 * Phone —— 出现 1 处。
 */
export function Phone(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
    </StrokeIcon>
  );
}

/**
 * Photo —— 出现 5 处。
 */
export function Photo(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </StrokeIcon>
  );
}

/**
 * QuestionMarkCircle —— 出现 2 处。
 */
export function QuestionMarkCircle(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </StrokeIcon>
  );
}

/**
 * Refresh —— 出现 1 处。
 */
export function Refresh(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
    </StrokeIcon>
  );
}

/**
 * Trash —— 出现 2 处。
 */
export function Trash(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
    </StrokeIcon>
  );
}

/**
 * Users —— 出现 1 处。
 */
export function Users(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
    </StrokeIcon>
  );
}

/**
 * Warning —— 出现 3 处。
 */
export function Warning(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
    </StrokeIcon>
  );
}

/**
 * WhatsappLogo（品牌标，填充型）—— 出现 1 处。
 */
export function WhatsappLogo(props: IconProps) {
  return (
    <FilledIcon {...props}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </FilledIcon>
  );
}

/**
 * XMark —— 出现 8 处。
 */
export function XMark(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M6 18L18 6M6 6l12 12" />
    </StrokeIcon>
  );
}
