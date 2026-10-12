import { useEffect, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * 把键盘焦点限制在容器内的可达元素上（modal / dialog 原语）。
 *
 * - 打开时把焦点移入容器（默认首个可聚焦元素；无则可聚焦容器本身）；
 * - `Tab` / `Shift+Tab` 在首尾循环，不会逃到背景页面（焦点陷阱）；
 * - 关闭（`isOpen` 变 false / 卸载）时把焦点还给打开者，避免焦点丢到 `<body>`。
 *
 * 与 OP-73 的 dialog 原语共用：先抽出来，案例 / 新闻弹窗后续直接复用即可。
 * 注意：调用方必须把 `containerRef` 挂到带 `role="dialog"` 的容器上，并给它 `tabIndex={-1}`
 * （容器本身也可作为兜底聚焦目标）。
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
): void {
  useEffect(() => {
    if (!isOpen) return;
    const container = containerRef.current;
    if (!container) return;

    // 记下打开前的焦点，关闭时归还（否则键盘用户会迷失在背景页）
    const previouslyFocused = document.activeElement as HTMLElement | null;

    const getFocusable = (): HTMLElement[] =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));

    // 初始聚焦：首个可聚焦元素，没有则聚焦容器本身
    const focusables = getFocusable();
    (focusables[0] ?? container).focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = getFocusable();
      if (items.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      // 上面已挡掉空列表，故这两个取值一定存在（非空断言在这里是**事实**，不是对类型的敷衍）。
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        // Shift+Tab：在首个或已逃出容器时回到末尾
        if (active === first || !container.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !container.contains(active)) {
        // Tab：在末尾或已逃出容器时回到开头
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [containerRef, isOpen]);
}
