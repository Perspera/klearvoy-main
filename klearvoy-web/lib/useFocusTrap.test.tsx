// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { useRef, type ReactNode } from 'react';
import { useFocusTrap } from './useFocusTrap';

function Harness({ isOpen, withOpener = true }: { isOpen: boolean; withOpener?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, isOpen);
  return (
    <div>
      {withOpener && <button>opener</button>}
      {isOpen && (
        <div ref={ref} role="dialog" tabIndex={-1}>
          <input aria-label="email" />
          <button>submit</button>
          <a href="#x">link</a>
        </div>
      )}
    </div>
  );
}

describe('useFocusTrap', () => {
  it('把焦点移入容器内的首个可聚焦元素', () => {
    const { container } = render(<Harness isOpen />);
    const email = container.querySelector<HTMLInputElement>('input[aria-label="email"]')!;
    expect(document.activeElement).toBe(email);
  });

  it('Tab 在末尾时回到开头（焦点不逃出容器）', () => {
    const { container } = render(<Harness isOpen />);
    const email = container.querySelector<HTMLInputElement>('input[aria-label="email"]')!;
    const link = container.querySelector<HTMLAnchorElement>('a')!;
    link.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(email);
  });

  it('Shift+Tab 在开头时回到末尾', () => {
    const { container } = render(<Harness isOpen />);
    const email = container.querySelector<HTMLInputElement>('input[aria-label="email"]')!;
    const link = container.querySelector<HTMLAnchorElement>('a')!;
    email.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(link);
  });

  it('关闭时把焦点还给打开者', () => {
    const { container, rerender } = render(<Harness isOpen={false} />);
    const opener = container.querySelector<HTMLButtonElement>('button')!;
    opener.focus();
    expect(document.activeElement).toBe(opener);

    rerender(<Harness isOpen />);
    // 打开后焦点进入弹窗
    const email = container.querySelector<HTMLInputElement>('input[aria-label="email"]')!;
    expect(document.activeElement).toBe(email);

    rerender(<Harness isOpen={false} />);
    // 关闭后焦点归还 opener
    expect(document.activeElement).toBe(opener);
  });
});
