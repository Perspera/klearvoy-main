// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EmailCaptureModal from './EmailCaptureModal';

/**
 * 下载留资的姓名必须落在 ContactCreateRequest.name 的 100 字上限内。
 *
 * 弹窗用邮箱 @ 前的本地部分当 name。contacts.name 上限 100。
 * 超长时姓名截到 100，完整邮箱原样提交（能否入库由 ContactCreateRequest 校验）。
 * 这里锁的是提交载荷，不是内部函数。
 */

const { submitContact } = vi.hoisted(() => ({ submitContact: vi.fn() }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, vars?: Record<string, unknown>) => (
      vars ? `${key}|${Object.values(vars).map(String).join('|')}` : key
    ),
    i18n: { language: 'zh' },
  }),
}));

vi.mock('@/lib/api', () => ({ apiClient: { submitContact } }));
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }));

async function submitEmail(email: string): Promise<{ name: string; email: string }> {
  submitContact.mockResolvedValue({ success: true });
  const user = userEvent.setup();
  render(
    <EmailCaptureModal
      isOpen
      resourceName="catalog.pdf"
      downloadUrl="/files/catalog.pdf"
      onClose={() => {}}
    />,
  );
  fireEvent.change(screen.getByLabelText('emailCapture.email'), { target: { value: email } });
  await user.click(screen.getByRole('button', { name: 'emailCapture.submitAndDownload' }));
  await waitFor(() => expect(submitContact).toHaveBeenCalledTimes(1));
  return submitContact.mock.calls[0]![0] as { name: string; email: string };
}

describe('EmailCaptureModal 留资姓名', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('本地部分超过 100 字时，姓名截断到 100，完整邮箱原样保留', async () => {
    const local = 'a'.repeat(101);
    const email = `  ${local}@b.co  `;
    const payload = await submitEmail(email);

    expect(payload.email).toBe(`${local}@b.co`);
    expect(payload.name).toBe('a'.repeat(100));
  });

  it('本地部分 65 字时姓名与邮箱都保留这段本地部分', async () => {
    const local = 'c'.repeat(65);
    const email = `${local}@b.co`;
    const payload = await submitEmail(email);

    expect(payload.name).toBe(local);
    expect(payload.email).toBe(email);
  });

  it('恰好 100 字的本地部分原样作为姓名', async () => {
    const local = 'b'.repeat(100);
    const email = `${local}@b.co`;
    const payload = await submitEmail(email);

    expect(payload.name).toBe(local);
    expect(payload.email).toBe(email);
  });

  it('不超过上限时仍用本地部分，不用固定占位名', async () => {
    const payload = await submitEmail('ada@b.co');

    expect(payload.name).toBe('ada');
    expect(payload.email).toBe('ada@b.co');
  });

  it('公司、主题、留言超过联系表上限时截断，邮箱不截', async () => {
    submitContact.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    const resourceName = 'R'.repeat(5100);
    const email = `${'a'.repeat(40)}@b.co`;
    const company = `  ${'C'.repeat(250)}  `;
    render(
      <EmailCaptureModal
        isOpen
        resourceName={resourceName}
        downloadUrl="/files/catalog.pdf"
        onClose={() => {}}
      />,
    );
    fireEvent.change(screen.getByLabelText('emailCapture.email'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('emailCapture.companyOptional'), { target: { value: company } });
    await user.click(screen.getByRole('button', { name: 'emailCapture.submitAndDownload' }));
    await waitFor(() => expect(submitContact).toHaveBeenCalledTimes(1));

    const payload = submitContact.mock.calls[0]![0] as {
      name: string;
      email: string;
      company?: string;
      subject: string;
      message: string;
    };
    const companySent = 'C'.repeat(200);
    expect(payload.email).toBe(email);
    expect(payload.company).toBe(companySent);
    expect(payload.subject).toBe(`emailCapture.leadSubject|${resourceName}`.slice(0, 200));
    expect(payload.subject).toHaveLength(200);
    expect(payload.message).toBe(
      `emailCapture.leadMessageCompany|${resourceName}|${email}|${companySent}`.slice(0, 5000),
    );
    expect(payload.message).toHaveLength(5000);
    expect(payload.name).toBe('a'.repeat(40));
  });
});
