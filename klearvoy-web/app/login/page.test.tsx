// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import LoginPage from './page';

/**
 * 登录表单的组件级校验测试（OP-56 遗留：本仓此前没有"表单校验"这一层）。
 *
 * 用 jsdom：断言的是校验时机、错误文案 key、是否发起请求、跳转目标——不需要真实浏览器。
 * 全部 mock 掉外部依赖（i18n / 路由 / API / auth），只保留被测表单的真实逻辑。
 */

const { tMock } = vi.hoisted(() => ({ tMock: vi.fn((k: string) => k) }));
const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));
const { loginApiMock } = vi.hoisted(() => ({ loginApiMock: vi.fn() }));
const { authLoginMock } = vi.hoisted(() => ({ authLoginMock: vi.fn() }));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: tMock }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/api', () => ({ apiClient: { login: loginApiMock, register: vi.fn() } }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ login: authLoginMock }) }));
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }));
// 组件顶层有 `import '../i18n'`（真实初始化 i18next），单测里不需要整包语言资源
vi.mock('@/components/LanguageSwitcher', () => ({
  default: () => <button type="button">language-switcher</button>,
}));

/**
 * jsdom 的 `type=email` 会在 value setter 里剥掉两端空白，键盘输入进不了空格。
 * 真实浏览器粘贴时常把空格留在 onChange 里。直接走页面的 onChange，
 * 让校验看到的是原文。
 */
async function setEmailRaw(input: HTMLElement, value: string) {
  const key = Object.keys(input).find((k) => k.startsWith('__reactProps$'));
  if (!key) throw new Error('email input has no react props');
  const props = (input as unknown as Record<string, { onChange: (e: { target: { name: string; value: string } }) => void } | undefined>)[key];
  if (!props) throw new Error('email input has no onChange');
  await act(async () => {
    props.onChange({ target: { name: 'email', value } });
  });
}

describe('LoginPage 表单校验', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  const submitBtn = () => screen.getByRole('button', { name: 'auth.loginButton' });
  const emailInput = () => screen.getByLabelText('auth.email');
  const passwordInput = () => screen.getByLabelText('auth.password');

  it('邮箱为空 → 提交报 emailRequired，且不发起请求', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.emailRequired');
    expect(loginApiMock).not.toHaveBeenCalled();
  });

  /** 本地部分 64，域名里带一个点，才能同时过页面的 isEmail。 */
  function emailOfLength(length: number) {
    const local = 'a'.repeat(64);
    const domainLen = length - local.length - 1;
    return `${local}@${'b'.repeat(domainLen - 3)}.co`;
  }

  it('邮箱框 maxLength 为 255，密码框不设 maxLength', () => {
    render(<LoginPage />);
    expect(emailInput().getAttribute('maxlength')).toBe('255');
    expect(passwordInput().getAttribute('maxlength')).toBeNull();
  });

  it('绕过 maxLength 的超长邮箱留在框里并提示 EMAIL_TOO_LONG，且不提交', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);
    const email = emailOfLength(256);
    const input = emailInput();
    input.removeAttribute('maxlength');
    fireEvent.change(input, { target: { name: 'email', value: email } });
    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.errors.EMAIL_TOO_LONG');
    expect((input as HTMLInputElement).value).toBe(email);
    expect(loginApiMock).not.toHaveBeenCalled();
  });

  it('邮箱恰好 255 位仍提交登录', async () => {
    const email = emailOfLength(255);
    loginApiMock.mockResolvedValue({
      success: true,
      data: { accessToken: 'tok', user: { id: 1, email, name: 'User', role: 'USER' } },
    });
    const user = userEvent.setup();
    render(<LoginPage />);

    fireEvent.change(emailInput(), { target: { name: 'email', value: email } });
    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());

    await waitFor(() => expect(loginApiMock).toHaveBeenCalledTimes(1));
    expect(loginApiMock).toHaveBeenCalledWith({ email, password: 'secret' });
  });

  it('邮箱格式错误 → emailInvalid', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(emailInput(), 'not-an-email');
    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.emailInvalid');
    expect(loginApiMock).not.toHaveBeenCalled();
  });

  it('邮箱两端空白仍合法，提交时去掉空白', async () => {
    loginApiMock.mockResolvedValue({
      success: true,
      data: { accessToken: 'tok', user: { id: 1, email: 'user@example.com', name: 'User', role: 'USER' } },
    });
    const user = userEvent.setup();
    render(<LoginPage />);

    await setEmailRaw(emailInput(), '  user@example.com  ');
    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());

    await waitFor(() => expect(loginApiMock).toHaveBeenCalledTimes(1));
    expect(loginApiMock).toHaveBeenCalledWith({ email: 'user@example.com', password: 'secret' });
  });

  it('邮箱全空白 → emailRequired，且不发起请求', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await setEmailRaw(emailInput(), '   ');
    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.emailRequired');
    expect(loginApiMock).not.toHaveBeenCalled();
  });

  it('73 字节与 25 个汉字 → passwordTooLong，且不发起请求', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(emailInput(), 'user@example.com');
    await user.click(passwordInput());
    await user.paste('a'.repeat(73));
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.passwordTooLong');
    expect(loginApiMock).not.toHaveBeenCalled();

    await user.clear(passwordInput());
    await user.click(passwordInput());
    await user.paste('密'.repeat(25));
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.passwordTooLong');
    expect(loginApiMock).not.toHaveBeenCalled();
  });

  it('恰好 72 字节仍提交登录', async () => {
    loginApiMock.mockResolvedValue({
      success: true,
      data: { accessToken: 'tok', user: { id: 1, email: 'user@example.com', name: 'User', role: 'USER' } },
    });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(emailInput(), 'user@example.com');
    await user.click(passwordInput());
    await user.paste('a'.repeat(72));
    await user.click(submitBtn());

    await waitFor(() => expect(loginApiMock).toHaveBeenCalledTimes(1));
    expect(loginApiMock).toHaveBeenCalledWith({ email: 'user@example.com', password: 'a'.repeat(72) });
  });

  it('密码为空 → passwordRequired', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(emailInput(), 'user@example.com');
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.passwordRequired');
    expect(loginApiMock).not.toHaveBeenCalled();
  });

  it('改输入后该字段的错误消失（useFormState 的核心行为）', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(emailInput(), 'bad');
    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());
    expect(screen.getByRole('alert').textContent).toBe('auth.emailInvalid');

    await user.type(emailInput(), '@example.com');

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('合法输入 → 调 apiClient.login 一次，ADMIN 角色跳 /admin', async () => {
    loginApiMock.mockResolvedValue({
      success: true,
      data: { accessToken: 'tok', user: { id: 1, email: 'admin@klearvoy.com', name: 'Admin', role: 'ADMIN' } },
    });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(emailInput(), 'admin@klearvoy.com');
    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());

    await waitFor(() => expect(loginApiMock).toHaveBeenCalledTimes(1));
    expect(loginApiMock).toHaveBeenCalledWith({ email: 'admin@klearvoy.com', password: 'secret' });
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/admin'));
    expect(authLoginMock).toHaveBeenCalledWith('tok', expect.objectContaining({ role: 'ADMIN' }));
  });

  /* OP-125：生产（Cookie 认证）下后端不回传 accessToken。这条用例钉的是「前端不能因为
     拿不到 token 就崩或半登录」——必须仍然跳转，且传给 AuthContext 的是显式的 null
     （而非 undefined）。若哪天有人把 `?? null` 改回去，这里会变成 undefined 而报错。 */
  it('OP-125：响应体无 accessToken（生产 Cookie 模式）→ 仍跳转，token 传 null', async () => {
    loginApiMock.mockResolvedValue({
      success: true,
      data: { user: { id: 2, email: 'admin@klearvoy.com', name: 'Admin', role: 'ADMIN' } },
    });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(emailInput(), 'admin@klearvoy.com');
    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/admin'));
    expect(authLoginMock).toHaveBeenCalledWith(null, expect.objectContaining({ role: 'ADMIN' }));
  });

  it('浅色分栏是采购商文案，不出现后台用语，并保留语言切换', () => {
    const { container } = render(<LoginPage />);
    const text = container.textContent ?? '';
    expect(text).not.toContain('Admin Console');
    expect(text).not.toContain('ADMIN WORKBENCH');
    expect(text).not.toContain('管理后台');
    expect(text).not.toContain('青砚');
    expect(screen.getAllByText('auth.loginTitle')).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 1, name: 'KLEARVOY' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'auth.loginTitle' })).toBeTruthy();
    expect(screen.getByText('auth.loginSubtitle')).toBeTruthy();
    expect(screen.getByText('auth.loginDescription')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'language-switcher' })).toBeTruthy();
    const brand = container.querySelector('.trade-login-brand');
    const pane = container.querySelector('.trade-login-pane');
    expect(brand).toBeTruthy();
    expect(pane).toBeTruthy();
    expect(brand!.compareDocumentPosition(pane!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const submit = screen.getByRole('button', { name: 'auth.loginButton' });
    expect(submit.className).toContain('trade-login-submit');
    expect(submit.className).toContain('btn-primary');
  });

  it('登录样式用青砚色，字体仍是前台 Sora', () => {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8');
    const start = css.indexOf('.trade-login {');
    const end = css.indexOf('尊重系统的「减少动效」', start);
    const block = css.slice(start, end);
    expect(start).toBeGreaterThan(-1);
    expect(block).toContain('var(--accent)');
    expect(block).toContain('var(--kv-radius-lg)');
    expect(block).not.toContain('#2F8A76');
    expect(block).not.toContain('#24302C');
    expect(block).toContain('var(--font-sora)');
    expect(block).not.toContain('var(--font-jakarta)');
  });

  it('接口抛错（非 Error）→ 兜底文案 loginFailed', async () => {    loginApiMock.mockRejectedValue('boom');
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(emailInput(), 'user@example.com');
    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('auth.loginFailed'));
  });

  // HTTP 200 + success:false 是业务失败、不走异常：此前 handleSubmit 没有 else，
  // 按钮点了没反应。后端 401 走 ApiError → catch，不经过这里，所以这条分支必须单独测。
  it('接口返回 success:false → 显示后端 message，不跳转', async () => {
    loginApiMock.mockResolvedValue({ success: false, message: 'account pending review' });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(emailInput(), 'user@example.com');
    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('account pending review'));
    expect(authLoginMock).not.toHaveBeenCalled();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('接口返回 success:false 且无 message → 兜底 loginFailed', async () => {
    loginApiMock.mockResolvedValue({ success: false });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.type(emailInput(), 'user@example.com');
    await user.type(passwordInput(), 'secret');
    await user.click(submitBtn());

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('auth.loginFailed'));
  });
});
