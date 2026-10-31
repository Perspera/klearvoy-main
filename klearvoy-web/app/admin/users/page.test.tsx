// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminUsers from './page';

/**
 * 管理员代重置密码的前端门槛。
 *
 * 后端 `AdminResetPasswordRequest` 是 `@Size(min = 12, max = 100)`。
 * 这里钉住两件会静默退回旧口径（6 位）的事：弹窗文案，以及 11 位被拦、12 位才提交。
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

    expect(screen.getByText('新密码（12-100 位）')).toBeTruthy();
    await user.type(screen.getByLabelText('新密码（12-100 位）'), '12345678901');
    await user.type(screen.getByLabelText('确认新密码'), '12345678901');
    await user.click(screen.getByRole('button', { name: '确认重置' }));

    expect(screen.getByText('新密码长度需在 12-100 位之间')).toBeTruthy();
    expect(resetUserPasswordMock).not.toHaveBeenCalled();
  });

  it('恰好 12 位（含首尾空白）会提交 trim 后的密码', async () => {
    const user = userEvent.setup();
    resetUserPasswordMock.mockResolvedValue({ success: true, data: buyer });
    await openDialog();

    await user.type(screen.getByLabelText('新密码（12-100 位）'), '  abcdefghijkl  ');
    await user.type(screen.getByLabelText('确认新密码'), 'abcdefghijkl');
    await user.click(screen.getByRole('button', { name: '确认重置' }));

    expect(resetUserPasswordMock).toHaveBeenCalledWith(7, 'abcdefghijkl');
  });
});
