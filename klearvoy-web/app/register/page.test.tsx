// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RegisterPage from './page';
import zh from '@/i18n/locales/zh';

/**
 * 注册表单的组件级校验测试（OP-56 遗留）。
 *
 * 重点锁三件在"看着没问题"时最容易悄悄坏掉的事：
 * - 五个必填字段各自的错误 key；
 * - 密码长度 / 两次一致性 / 邮箱格式三条规则；
 * - 校验不过时**绝不发起请求**，通过时提交的 name/email/company 已 trim()。
 *
 * 密码长度与后端对齐：11 位拦截，12 位才提交；UTF-8 超过 72 字节拦截
 * （25 个汉字约 75 字节，字符数仍合法）。
 */

const { tMock } = vi.hoisted(() => ({ tMock: vi.fn((k: string) => k) }));
const { registerApiMock } = vi.hoisted(() => ({ registerApiMock: vi.fn() }));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: tMock }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/api', () => ({ apiClient: { register: registerApiMock, login: vi.fn() } }));
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }));
// 组件顶层有 `import '../i18n'`（真实初始化 i18next），单测里不需要整包语言资源
vi.mock('@/components/LanguageSwitcher', () => ({ default: () => null }));

/** 见 login/page.test.tsx：jsdom 会剥掉 email 两端空白，这里直接走 onChange。 */
async function setEmailRaw(input: HTMLElement, value: string) {
  const key = Object.keys(input).find((k) => k.startsWith('__reactProps$'));
  if (!key) throw new Error('email input has no react props');
  const props = (input as unknown as Record<string, { onChange: (e: { target: { name: string; value: string } }) => void } | undefined>)[key];
  if (!props) throw new Error('email input has no onChange');
  await act(async () => {
    props.onChange({ target: { name: 'email', value } });
  });
}

describe('RegisterPage 表单校验', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('与登录共用浅色分栏，不再使用深色 Trade Account 栏', () => {
    const { container } = render(<RegisterPage />);
    expect(container.querySelector('.trade-login')).toBeTruthy();
    expect(container.textContent).not.toContain('Trade Account');
    expect(container.textContent).not.toContain('Admin Console');
    expect(screen.getByRole('button', { name: 'auth.registerButton' }).className).toContain('trade-login-submit');
  });

  const submitBtn = () => screen.getByRole('button', { name: 'auth.registerButton' });
  // 必填标签后带 `*`，故用正则做子串匹配
  const nameInput = () => screen.getByLabelText(/auth\.name/);
  const companyInput = () => screen.getByLabelText(/auth\.company/);
  const emailInput = () => screen.getByLabelText(/auth\.email/);
  const passwordInput = () => screen.getByLabelText(/auth\.password/);
  const confirmInput = () => screen.getByLabelText(/auth\.confirmPassword/);

  it('必填项为空 → 各自报 required，且不发起请求', async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);

    await user.click(submitBtn());

    expect(screen.getByText('auth.nameRequired')).toBeTruthy();
    expect(screen.getByText('auth.emailRequired')).toBeTruthy();
    expect(screen.getByText('auth.passwordRequired')).toBeTruthy();
    expect(screen.getByText('auth.confirmPasswordRequired')).toBeTruthy();
    expect(screen.getByText('auth.companyRequired')).toBeTruthy();
    expect(registerApiMock).not.toHaveBeenCalled();
  });

  it('密码 11 位 → passwordTooShort，且不发起请求', async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);

    await user.type(nameInput(), 'John');
    await user.type(companyInput(), 'Acme');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(passwordInput(), '12345678901');
    await user.type(confirmInput(), '12345678901');
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.passwordTooShort');
    expect(registerApiMock).not.toHaveBeenCalled();
  });

  it('两次密码不一致 → passwordMismatch', async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);

    await user.type(nameInput(), 'John');
    await user.type(companyInput(), 'Acme');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(passwordInput(), '123456789012');
    await user.type(confirmInput(), '210987654321');
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.passwordMismatch');
    expect(registerApiMock).not.toHaveBeenCalled();
  });

  it('邮箱全空白 → emailRequired，且不发起请求', async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);

    await user.type(nameInput(), 'John');
    await user.type(companyInput(), 'Acme');
    await setEmailRaw(emailInput(), '   ');
    await user.type(passwordInput(), '123456789012');
    await user.type(confirmInput(), '123456789012');
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.emailRequired');
    expect(registerApiMock).not.toHaveBeenCalled();
  });

  it('邮箱格式错误 → emailInvalid', async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);

    await user.type(nameInput(), 'John');
    await user.type(companyInput(), 'Acme');
    await user.type(emailInput(), 'bad');
    await user.type(passwordInput(), '123456789012');
    await user.type(confirmInput(), '123456789012');
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.emailInvalid');
    expect(registerApiMock).not.toHaveBeenCalled();
  });

  it('页面提示口令上限', () => {
    render(<RegisterPage />);
    expect(screen.getByText('auth.passwordHint')).toBeTruthy();
  });

  it('73 字节与 25 个汉字 → passwordTooLong，且不发起请求', async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);

    await user.type(nameInput(), 'John');
    await user.type(companyInput(), 'Acme');
    await user.type(emailInput(), 'john@acme.com');
    await user.click(passwordInput());
    await user.paste('a'.repeat(73));
    await user.click(confirmInput());
    await user.paste('a'.repeat(73));
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.passwordTooLong');
    expect(registerApiMock).not.toHaveBeenCalled();

    await user.clear(passwordInput());
    await user.clear(confirmInput());
    await user.click(passwordInput());
    await user.paste('密'.repeat(25));
    await user.click(confirmInput());
    await user.paste('密'.repeat(25));
    await user.click(submitBtn());

    expect(screen.getByRole('alert').textContent).toBe('auth.passwordTooLong');
    expect(registerApiMock).not.toHaveBeenCalled();
  });

  it('恰好 72 字节（ASCII 与 24 个汉字）通过校验并提交', async () => {
    registerApiMock.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<RegisterPage />);

    await user.type(nameInput(), 'John');
    await user.type(companyInput(), 'Acme');
    await user.type(emailInput(), 'john@acme.com');
    await user.click(passwordInput());
    await user.paste('a'.repeat(72));
    await user.click(confirmInput());
    await user.paste('a'.repeat(72));
    await user.click(submitBtn());

    await waitFor(() => expect(registerApiMock).toHaveBeenCalledTimes(1));
    expect(registerApiMock).toHaveBeenCalledWith(expect.objectContaining({ password: 'a'.repeat(72) }));
  });

  it('恰好 12 位通过校验 → 调 apiClient.register，name/email/company 已 trim()', async () => {
    registerApiMock.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<RegisterPage />);

    await user.type(nameInput(), ' John ');
    await user.type(companyInput(), ' Acme ');
    await setEmailRaw(emailInput(), ' john@acme.com ');
    await user.type(passwordInput(), '123456789012');
    await user.type(confirmInput(), '123456789012');
    await user.click(submitBtn());

    await waitFor(() => expect(registerApiMock).toHaveBeenCalledTimes(1));
    expect(registerApiMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'John',
        email: 'john@acme.com',
        company: 'Acme',
        password: '123456789012',
      }),
    );
  });

  it('中文：审核关闭的成功文案允许直接登录，不再写成必定待审核', () => {
    expect(zh.auth.readyNotice).toContain('现在即可登录');
    expect(zh.auth.readyNotice).not.toContain('1 个工作日');
    expect(zh.auth.readyTitle).toBe('可以登录了');
  });

  it('接口成功且未带 pendingReview → 仍展示待审核说明', async () => {
    registerApiMock.mockResolvedValue({ success: true, message: '注册成功' });
    const user = userEvent.setup();
    render(<RegisterPage />);

    await user.type(nameInput(), 'John');
    await user.type(companyInput(), 'Acme');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(passwordInput(), '123456789012');
    await user.type(confirmInput(), '123456789012');
    await user.click(submitBtn());

    await waitFor(() => expect(screen.getByText('auth.approvalTitle')).toBeTruthy());
    expect(screen.getByText('auth.approvalMessage')).toBeTruthy();
    expect(screen.getByText('auth.approvalNotice')).toBeTruthy();
    expect(screen.queryByText('auth.errors.EMAIL_ALREADY_EXISTS')).toBeNull();
    expect(screen.queryByRole('button', { name: 'auth.registerButton' })).toBeNull();
  });

  it('pendingReview=false → 展示可直接登录，不再写待审核', async () => {
    registerApiMock.mockResolvedValue({
      success: true,
      message: '注册成功',
      data: { pendingReview: false, enabled: false, role: 'USER' },
    });
    const user = userEvent.setup();
    render(<RegisterPage />);

    await user.type(nameInput(), 'John');
    await user.type(companyInput(), 'Acme');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(passwordInput(), '123456789012');
    await user.type(confirmInput(), '123456789012');
    await user.click(submitBtn());

    await waitFor(() => expect(screen.getByText('auth.readyTitle')).toBeTruthy());
    expect(screen.getByText('auth.readyMessage')).toBeTruthy();
    expect(screen.getByText('auth.readyNotice')).toBeTruthy();
    expect(screen.queryByText('auth.approvalNotice')).toBeNull();
    expect(screen.queryByText('auth.approvalTitle')).toBeNull();
  });

  it('pendingReview=true → 仍展示待审核，不因为 enabled=false 以外的字段改口', async () => {
    registerApiMock.mockResolvedValue({
      success: true,
      message: '注册成功',
      data: { pendingReview: true, enabled: false, role: 'USER' },
    });
    const user = userEvent.setup();
    render(<RegisterPage />);

    await user.type(nameInput(), 'John');
    await user.type(companyInput(), 'Acme');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(passwordInput(), '123456789012');
    await user.type(confirmInput(), '123456789012');
    await user.click(submitBtn());

    await waitFor(() => expect(screen.getByText('auth.approvalTitle')).toBeTruthy());
    expect(screen.getByText('auth.approvalNotice')).toBeTruthy();
    expect(screen.queryByText('auth.readyNotice')).toBeNull();
  });

  const phoneInput = () => screen.getByLabelText('contact.phoneLabel');
  const countryInput = () => screen.getByLabelText('auth.country');
  const positionInput = () => screen.getByLabelText('auth.position');

  async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
    await user.type(nameInput(), 'John');
    await user.type(companyInput(), 'Acme');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(passwordInput(), '123456789012');
    await user.type(confirmInput(), '123456789012');
  }

  it('电话不设 maxLength；超过 20 位报错，不截断、不提交', async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);
    expect(phoneInput().getAttribute('maxlength')).toBeNull();

    await fillRequired(user);
    await user.click(phoneInput());
    await user.paste('1'.repeat(21));
    await user.click(submitBtn());

    expect(screen.getByText('auth.errors.PHONE_TOO_LONG')).toBeTruthy();
    expect((phoneInput() as HTMLInputElement).value).toBe('1'.repeat(21));
    expect(registerApiMock).not.toHaveBeenCalled();
  });

  it('电话前后有空格、有效位数恰好 20 → 提交 trim 后的原文，不截短', async () => {
    registerApiMock.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    render(<RegisterPage />);

    await fillRequired(user);
    await user.click(phoneInput());
    await user.paste(`   ${'1'.repeat(20)}  `);
    await user.click(submitBtn());

    await waitFor(() => expect(registerApiMock).toHaveBeenCalledTimes(1));
    expect(registerApiMock).toHaveBeenCalledWith(
      expect.objectContaining({ phone: '1'.repeat(20) }),
    );
  });

  it('姓名、公司、国家、职位的 maxLength 与 users 列长一致', () => {
    render(<RegisterPage />);
    expect(nameInput().getAttribute('maxlength')).toBe('100');
    expect(companyInput().getAttribute('maxlength')).toBe('255');
    expect(emailInput().getAttribute('maxlength')).toBe('255');
    expect(countryInput().getAttribute('maxlength')).toBe('100');
    expect(positionInput().getAttribute('maxlength')).toBe('100');
  });

  it('绕过 maxLength 的超长姓名、公司、国家、职位各自报错，且不提交', async () => {
    const user = userEvent.setup();
    render(<RegisterPage />);
    await fillRequired(user);

    for (const input of [nameInput(), companyInput(), countryInput(), positionInput()]) {
      input.removeAttribute('maxlength');
    }
    fireEvent.change(nameInput(), { target: { value: 'n'.repeat(101) } });
    fireEvent.change(companyInput(), { target: { value: 'c'.repeat(256) } });
    fireEvent.change(countryInput(), { target: { value: '国'.repeat(101) } });
    fireEvent.change(positionInput(), { target: { value: 'p'.repeat(101) } });
    await user.click(submitBtn());

    expect(screen.getByText('auth.errors.NAME_TOO_LONG')).toBeTruthy();
    expect(screen.getByText('auth.errors.COMPANY_TOO_LONG')).toBeTruthy();
    expect(screen.getByText('auth.errors.COUNTRY_TOO_LONG')).toBeTruthy();
    expect(screen.getByText('auth.errors.POSITION_TOO_LONG')).toBeTruthy();
    expect(registerApiMock).not.toHaveBeenCalled();
  });
});
