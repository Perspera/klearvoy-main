// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LanguageSwitcher from './LanguageSwitcher';

/**
 * 语言切换器的键盘可达性。
 *
 * <p>这组用例锁的是本轮修掉的两类真实缺陷，它们在视觉上完全看不出来：
 * <ol>
 *   <li>下拉里的十面国旗没有 `aria-hidden`——读屏会把"中国国旗""英国国旗"当成内容念出来，
 *       而语言名就在旁边，属于重复且错误的噪音。</li>
 *   <li>下拉没有任何键盘路径：Tab 能进到选项，但 **Esc 关闭后焦点丢到 body**，
 *       键盘用户被"传送"回页面开头；方向键也无法在选项间移动。</li>
 * </ol>
 *
 * <p>用 jsdom 而不是浏览器：这里断言的是 ARIA 属性与焦点归属，不需要真实渲染与样式。
 */

const { changeLanguageMock } = vi.hoisted(() => ({ changeLanguageMock: vi.fn() }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en', changeLanguage: changeLanguageMock },
  }),
}));

vi.mock('@/lib/lang', () => ({
  persistLanguage: vi.fn(),
  resolveLang: (code: string) => code,
}));

// 组件顶层有 `import '../i18n'`（真实初始化 i18next）；单测里不需要，且会拉进整包语言资源
vi.mock('../i18n', () => ({}));

describe('LanguageSwitcher', () => {
  beforeEach(() => {
    changeLanguageMock.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  const trigger = () => screen.getByRole('button', { name: 'Switch language' });

  it('初始为收起状态，触发按钮带 aria-expanded 与 aria-haspopup', () => {
    render(<LanguageSwitcher />);

    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(trigger().getAttribute('aria-haspopup')).toBe('listbox');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('展开后是 listbox，十种语言各为一个 option，当前语言 aria-selected', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    await user.click(trigger());

    const listbox = screen.getByRole('listbox');
    const options = within(listbox).getAllByRole('option');
    expect(options).toHaveLength(10);
    expect(trigger().getAttribute('aria-expanded')).toBe('true');

    const selected = options.filter(o => o.getAttribute('aria-selected') === 'true');
    expect(selected).toHaveLength(1);
    expect(selected[0].textContent).toContain('English');
  });

  it('国旗 SVG 一律 aria-hidden（语言名才是标签，国旗是装饰）', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    await user.click(trigger());

    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options).toHaveLength(10);

    // 逐个选项取它自己的那面国旗，而不是用 `svg[viewBox=...]` 选择器——
    // jsdom 下该属性选择器匹配不到（SVG 属性名大小写处理与浏览器不同），
    // 而"每个选项都有一面 aria-hidden 的国旗"才是真正要守的契约。
    for (const option of options) {
      const flag = option.querySelector('svg');
      expect(flag).not.toBeNull();
      expect(flag?.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('触发按钮上按 ArrowDown：打开并把焦点落到当前语言选项上', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    trigger().focus();
    await user.keyboard('{ArrowDown}');

    const options = screen.getAllByRole('option');
    const focused = document.activeElement;
    expect(options).toContain(focused);
    // 当前语言是 en（第 2 项），打开时应直接落到它上面而不是第一项
    expect((focused as HTMLElement).textContent).toContain('English');
  });

  it('方向键在选项间循环移动，Home/End 跳到首尾', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    trigger().focus();
    await user.keyboard('{ArrowDown}');
    const options = screen.getAllByRole('option');

    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(options[2]);

    await user.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(options[1]);

    await user.keyboard('{End}');
    expect(document.activeElement).toBe(options[options.length - 1]);

    // 末尾再按 ArrowDown 应回到第一项（循环，不卡在边界）
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(options[0]);

    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(options[0]);

    await user.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(options[options.length - 1]);
  });

  it('Esc 关闭下拉，并把焦点还给触发按钮（此前会丢到 body）', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    trigger().focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.queryByRole('listbox')).not.toBeNull();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(document.activeElement).not.toBe(document.body);
  });

  it('选择某语言：调用 changeLanguage 并收起', async () => {
    const user = userEvent.setup();
    render(<LanguageSwitcher />);

    await user.click(trigger());
    await user.click(screen.getByRole('option', { name: /Русский/ }));

    expect(changeLanguageMock).toHaveBeenCalledWith('ru');
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
