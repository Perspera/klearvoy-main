// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ContactClient from './ContactClient';

/**
 * 联系表单的组件级测试。
 *
 * 锁的是本轮补齐的 ARIA 三件套与校验口径：contact 此前是三个表单里唯一"提交失败读屏静默"
 * 的那个（错误行无 role/id、输入框无 aria-describedby）。这里把"错误行 role=alert 且
 * 其 id 正好等于对应输入框的 aria-describedby"作为断言，而不是只断言"有 role=alert"——
 * 后者在 id 拼错、或 describedby 指向了别的元素时照样绿。
 */

const { tMock } = vi.hoisted(() => ({ tMock: vi.fn((k: string) => k) }));
const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));
const { searchParamsMock } = vi.hoisted(() => ({
  searchParamsMock: vi.fn(() => new URLSearchParams()),
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: tMock }) }));
vi.mock('next/navigation', () => ({ useSearchParams: () => searchParamsMock() }));
vi.mock('@/lib/api', () => ({ apiClient: { sendContactForm: sendMock } }));
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { fill, unoptimized, quality, sizes, preload, ...rest } = props;
    void fill; void unoptimized; void quality; void sizes; void preload;
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- next/image 的测试替身
    return <img {...(rest as React.ImgHTMLAttributes<HTMLImageElement>)} />;
  },
}));

describe('ContactClient 表单校验', () => {
  afterEach(() => {
    cleanup();
    searchParamsMock.mockReset();
    searchParamsMock.mockImplementation(() => new URLSearchParams());
    vi.clearAllMocks();
  });

  const submitBtn = () => screen.getByRole('button', { name: 'contact.send' });
  // 必填标签后带 `*`，用正则做子串匹配
  const nameInput = () => screen.getByLabelText(/contact\.name/);
  const emailInput = () => screen.getByLabelText(/contact\.emailLabel/);
  const messageInput = () => screen.getByLabelText(/contact\.message/);

  it('空表单提交 → name/email/message 三个 required 都出现，且不发请求', async () => {
    const user = userEvent.setup();
    render(<ContactClient />);

    await user.click(submitBtn());

    expect(screen.getByText('contact.nameRequired')).toBeTruthy();
    expect(screen.getByText('contact.emailRequired')).toBeTruthy();
    expect(screen.getByText('contact.messageRequired')).toBeTruthy();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('邮箱格式错误 → contact.emailInvalid', async () => {
    const user = userEvent.setup();
    render(<ContactClient />);

    await user.type(nameInput(), 'John');
    await user.type(emailInput(), 'bad');
    await user.type(messageInput(), 'This is a valid message content');
    await user.click(submitBtn());

    expect(screen.getByText('contact.emailInvalid')).toBeTruthy();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('错误行 role=alert 的 id 正好等于输入框的 aria-describedby（补齐的 ARIA 三件套）', async () => {
    const user = userEvent.setup();
    render(<ContactClient />);

    await user.type(nameInput(), 'John');
    await user.type(emailInput(), 'bad');
    await user.type(messageInput(), 'This is a valid message content');
    await user.click(submitBtn());

    // 只触发邮箱一处错误 → 场上恰好一个 alert
    const alert = screen.getByRole('alert');
    expect(alert.id).toBe('email-error');
    expect(emailInput().getAttribute('aria-invalid')).toBe('true');
    expect(emailInput().getAttribute('aria-describedby')).toBe(alert.id);
  });

  it('接口返回失败 → 整单错误条 role=alert，文案是接口消息', async () => {
    sendMock.mockResolvedValue({ success: false, message: 'contact.serverDown' });
    const user = userEvent.setup();
    render(<ContactClient />);

    await user.type(nameInput(), 'John');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(messageInput(), 'This is a valid message content');
    await user.click(submitBtn());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('contact.serverDown');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('请求抛错 → 整单错误条 role=alert，文案回落到 contact.errorMessage', async () => {
    sendMock.mockRejectedValue(new Error('network'));
    const user = userEvent.setup();
    render(<ContactClient />);

    await user.type(nameInput(), 'John');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(messageInput(), 'This is a valid message content');
    await user.click(submitBtn());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('contact.errorMessage');
  });

  it('合法提交 → sendContactForm 被调用一次', async () => {
    sendMock.mockResolvedValue({ success: true, message: '' });
    const user = userEvent.setup();
    render(<ContactClient />);

    await user.type(nameInput(), 'John');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(messageInput(), 'This is a valid message content');
    await user.click(submitBtn());

    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'John', email: 'john@acme.com', message: 'This is a valid message content' }),
    );
  });

  it('电话不设 maxLength；超过 50 位报错，原文留在输入框里，且不提交', async () => {
    const user = userEvent.setup();
    render(<ContactClient />);
    const phone = screen.getByLabelText('contact.phoneLabel');
    expect(phone.getAttribute('maxlength')).toBeNull();

    await user.type(nameInput(), 'John');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(messageInput(), 'This is a valid message content');
    await user.click(phone);
    await user.paste('1'.repeat(51));
    await user.click(submitBtn());

    expect(screen.getByText('contact.phoneTooLong')).toBeTruthy();
    expect((phone as HTMLInputElement).value).toBe('1'.repeat(51));
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('电话恰好 50 位原样提交', async () => {
    sendMock.mockResolvedValue({ success: true, message: '' });
    const user = userEvent.setup();
    render(<ContactClient />);
    const phone = '9'.repeat(50);

    await user.type(nameInput(), 'John');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(messageInput(), 'This is a valid message content');
    await user.click(screen.getByLabelText('contact.phoneLabel'));
    await user.paste(phone);
    await user.click(submitBtn());

    await waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    expect(sendMock).toHaveBeenCalledWith(expect.objectContaining({ phone }));
  });

  it('姓名、邮箱、公司、留言的 maxLength 与校验上限一致', () => {
    render(<ContactClient />);
    expect(nameInput().getAttribute('maxlength')).toBe('100');
    expect(emailInput().getAttribute('maxlength')).toBe('200');
    expect(screen.getByLabelText('contact.company').getAttribute('maxlength')).toBe('200');
    expect(messageInput().getAttribute('maxlength')).toBe('5000');
  });

  it('蜜罐在 aria-hidden 容器里：读屏读序不念 Website，且没有 maxLength', () => {
    const { container } = render(<ContactClient />);
    const honeypot = container.querySelector<HTMLInputElement>('#website');
    const label = container.querySelector('label[for="website"]');

    expect(honeypot).toBeTruthy();
    expect(label?.textContent).toBe('Website');
    expect(honeypot!.tabIndex).toBe(-1);
    expect(honeypot!.getAttribute('maxlength')).toBeNull();
    expect(honeypot!.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Website' })).toBeNull();
  });

  it('预填主题超过 200 字 → contact.subjectTooLong，且不提交', async () => {
    searchParamsMock.mockReturnValue(new URLSearchParams({
      subject: 's'.repeat(201),
      message: 'This is a valid message content',
    }));
    const user = userEvent.setup();
    render(<ContactClient />);

    await user.type(nameInput(), 'John');
    await user.type(emailInput(), 'john@acme.com');
    await user.click(submitBtn());

    expect(screen.getByText('contact.subjectTooLong')).toBeTruthy();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('整次提交失败 → 错误条 role=alert（KV-07）', async () => {
    sendMock.mockResolvedValue({ success: false, message: '服务不可用' });
    const user = userEvent.setup();
    render(<ContactClient />);

    await user.type(nameInput(), 'John');
    await user.type(emailInput(), 'john@acme.com');
    await user.type(messageInput(), 'This is a valid message content');
    await user.click(submitBtn());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('服务不可用');
  });

  it('蜜罐字段对无障碍树隐藏（KV-10）', () => {
    render(<ContactClient />);
    expect(screen.getByLabelText('Website').closest('[aria-hidden="true"]')).toBeTruthy();
  });

  it('咨询类型默认选中真实类型，占位项 disabled 不能被选回去', async () => {
    render(<ContactClient />);
    const select = document.getElementById('subjectSelect') as HTMLSelectElement;
    // 进来就有一个真实类型，占位项不再是"带勾的可选项"
    expect(select.value).toBe('inquiry');
    const placeholder = select.querySelector('option[value=""]') as HTMLOptionElement;
    expect(placeholder.disabled).toBe(true);

    const user = userEvent.setup();
    await user.selectOptions(select, 'custom');
    expect(select.value).toBe('custom');
  });

  it('URL 预填咨询类型时沿用预填值，不被默认类型覆盖', () => {
    searchParamsMock.mockImplementation(() => new URLSearchParams('type=custom&subject=Custom Request'));
    render(<ContactClient />);
    const select = document.getElementById('subjectSelect') as HTMLSelectElement;
    expect(select.value).toBe('custom');
  });
});
