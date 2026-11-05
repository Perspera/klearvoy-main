// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminUsers from './page';

/**
 * 管理员代重置密码的前端门槛。
 *
 * 后端 `AdminResetPasswordRequest` 是 `@Size(min = 12, max = 72)`，
 * 并且 UTF-8 超过 72 字节也要拦（25 个汉字大约 75 字节）。
 * 这里钉住：弹窗文案、11 位被拦、12 位才提交、73 位与超长汉字不请求后端。
 * 首尾空白算进长度，确认和提交都用原始值（与注册/登录一致）。
 */

const { getUsersMock, getPendingUserCountMock, resetUserPasswordMock } = vi.hoisted(() => ({
  getUsersMock: vi.fn(),
  getPendingUserCountMock: vi.fn(),
  resetUserPasswordMock: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    getUsers: getUsersMock,
    getPendingUserCount: getPendingUserCountMock,
    resetUserPassword: resetUserPasswordMock,
  },
}));

const buyer = {
  id: 7,
  email: 'buyer@example.com',
  name: '采购商甲',
  role: 'USER',
  enabled: true,
  createdAt: '2026-01-01T00:00:00Z',
};

describe('AdminUsers 重置密码', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  async function openDialog() {
    getUsersMock.mockResolvedValue({
      success: true,
      data: { content: [buyer], totalPages: 1, totalElements: 1 },
    });
    getPendingUserCountMock.mockResolvedValue({ success: true, data: 0 });
    render(<AdminUsers />);
    const reset = await screen.findByRole('button', { name: '重置密码' });
    await userEvent.setup().click(reset);
  }

  it('11 位密码被拦，且不请求后端', async () => {
    const user = userEvent.setup();
    await openDialog();

    expect(screen.getByText('新密码（12-72 位）')).toBeTruthy();
    expect(screen.getByText(/不超过 72 字节/)).toBeTruthy();
    await user.type(screen.getByLabelText('新密码（12-72 位）'), '12345678901');
    await user.type(screen.getByLabelText('确认新密码'), '12345678901');
    await user.click(screen.getByRole('button', { name: '确认重置' }));

    expect(screen.getByText('新密码长度需在 12-72 位之间')).toBeTruthy();
    expect(resetUserPasswordMock).not.toHaveBeenCalled();
  });

  it('73 位与 25 个汉字被拦，且不请求后端', async () => {
    const user = userEvent.setup();
    await openDialog();

    const password = screen.getByLabelText('新密码（12-72 位）');
    const confirm = screen.getByLabelText('确认新密码');
    await user.click(password);
    await user.paste('a'.repeat(73));
    await user.click(confirm);
    await user.paste('a'.repeat(73));
    await user.click(screen.getByRole('button', { name: '确认重置' }));

    expect(screen.getByText('新密码长度需在 12-72 位之间')).toBeTruthy();
    expect(resetUserPasswordMock).not.toHaveBeenCalled();

    await user.clear(password);
    await user.clear(confirm);
    await user.click(password);
    await user.paste('密'.repeat(25));
    await user.click(confirm);
    await user.paste('密'.repeat(25));
    await user.click(screen.getByRole('button', { name: '确认重置' }));

    expect(screen.getByText('密码按 UTF-8 计不能超过 72 字节')).toBeTruthy();
    expect(resetUserPasswordMock).not.toHaveBeenCalled();
  });

  it('首尾空白计入长度，确认和提交都用原始值', async () => {
    const user = userEvent.setup();
    resetUserPasswordMock.mockResolvedValue({ success: true, data: buyer });
    await openDialog();

    const password = screen.getByLabelText('新密码（12-72 位）');
    const confirm = screen.getByLabelText('确认新密码');
    // trim 后只剩 10 位；原始 12 位应放行。去掉空白的确认值不算一致。
    const raw = '  abcdefghij';
    await user.type(password, raw);
    await user.type(confirm, 'abcdefghij');
    await user.click(screen.getByRole('button', { name: '确认重置' }));

    expect(screen.getByText('两次输入的密码不一致')).toBeTruthy();
    expect(resetUserPasswordMock).not.toHaveBeenCalled();

    await user.clear(confirm);
    await user.type(confirm, raw);
    await user.click(screen.getByRole('button', { name: '确认重置' }));

    expect(resetUserPasswordMock).toHaveBeenCalledWith(7, raw);
  });
});
