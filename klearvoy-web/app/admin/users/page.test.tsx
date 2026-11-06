// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const { getUsersMock, getPendingUserCountMock, resetUserPasswordMock, updateUserStatusMock, updateUserRoleMock } = vi.hoisted(() => ({
  getUsersMock: vi.fn(),
  getPendingUserCountMock: vi.fn(),
  resetUserPasswordMock: vi.fn(),
  updateUserStatusMock: vi.fn(),
  updateUserRoleMock: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    getUsers: getUsersMock,
    getPendingUserCount: getPendingUserCountMock,
    resetUserPassword: resetUserPasswordMock,
    updateUserStatus: updateUserStatusMock,
    updateUserRole: updateUserRoleMock,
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

    expect(screen.getByRole('alert').textContent).toBe('新密码长度需在 12-72 位之间');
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

const pendingFirst = {
  id: 1,
  email: 'p1@example.com',
  name: '待审甲',
  role: 'USER',
  enabled: false,
  createdAt: '2026-01-01T00:00:00Z',
};

function pendingUser(id: number, name: string, enabled = false) {
  return {
    id,
    email: `p${id}@example.com`,
    name,
    role: 'USER',
    enabled,
    createdAt: '2026-01-02T00:00:00Z',
  };
}

function usersPage(content: object[], totalPages: number, totalElements = content.length) {
  return { success: true, data: { content, totalPages, totalElements } };
}

/** 搜索框挂载后 300ms 会把页码打回 0。先等它落地，再翻页。 */
function settleSearchDebounce() {
  return new Promise((resolve) => setTimeout(resolve, 350));
}

describe('待审核启用后退页', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  async function renderPending(pageOne: object[], totalPages = 2) {
    getPendingUserCountMock.mockResolvedValue({ success: true, data: 3 });
    updateUserStatusMock.mockImplementation(async (id: number, enabled: boolean) => ({
      success: true,
      data: { id, enabled },
    }));
    getUsersMock.mockImplementation(async (page: number, _size?: number, _search?: string, status?: string) => {
      if (status !== 'pending') return usersPage([buyer], 1, 1);
      if (page > 0) return usersPage(pageOne, totalPages, 21);
      return usersPage([pendingFirst], totalPages, 21);
    });
    const user = userEvent.setup();
    render(<AdminUsers />);
    await screen.findByText('采购商甲');
    await settleSearchDebounce();
    await user.click(screen.getByRole('button', { name: /待审核/ }));
    await screen.findByText('待审甲');
    return user;
  }

  it('启用第二页最后一位时退回上一页', async () => {
    const user = await renderPending([pendingUser(21, '待审末')]);
    await user.click(screen.getByRole('button', { name: '下一页' }));
    await screen.findByText('待审末');

    const before = getUsersMock.mock.calls.length;
    await user.click(screen.getByRole('button', { name: '启用' }));

    await waitFor(() => expect(screen.getByText('待审甲')).toBeTruthy());
    const later = getUsersMock.mock.calls.slice(before);
    expect(later.some((call) => call[0] === 0 && call[3] === 'pending')).toBe(true);
    expect(later.some((call) => call[0] === 1)).toBe(false);
    expect(updateUserStatusMock).toHaveBeenCalledWith(21, true);
  });

  it('第二页还有别人时停在本页', async () => {
    const user = await renderPending([pendingUser(21, '待审末甲'), pendingUser(22, '待审末乙')]);
    await user.click(screen.getByRole('button', { name: '下一页' }));
    await screen.findByText('待审末乙');

    const before = getUsersMock.mock.calls.length;
    await user.click(screen.getAllByRole('button', { name: '启用' })[0]!);
    await waitFor(() => {
      const later = getUsersMock.mock.calls.slice(before);
      expect(later.some((call) => call[0] === 1 && call[3] === 'pending')).toBe(true);
    });
    expect(getUsersMock.mock.calls.slice(before).some((call) => call[0] === 0)).toBe(false);
    expect(screen.getByText('待审末乙')).toBeTruthy();
  });

  it('第一页只剩一位时原地刷新，不退到负页', async () => {
    getPendingUserCountMock.mockResolvedValue({ success: true, data: 1 });
    updateUserStatusMock.mockResolvedValue({ success: true, data: { id: 1, enabled: true } });
    getUsersMock.mockImplementation(async (_page: number, _size?: number, _search?: string, status?: string) => {
      if (status === 'pending') return usersPage([pendingFirst], 1, 1);
      return usersPage([buyer], 1, 1);
    });
    const user = userEvent.setup();
    render(<AdminUsers />);
    await screen.findByText('采购商甲');
    await settleSearchDebounce();
    await user.click(screen.getByRole('button', { name: /待审核/ }));
    await screen.findByText('待审甲');

    const before = getUsersMock.mock.calls.length;
    await user.click(screen.getByRole('button', { name: '启用' }));
    await waitFor(() => expect(getUsersMock.mock.calls.length).toBeGreaterThan(before));
    expect(getUsersMock.mock.calls.slice(before).every((call) => call[0] === 0)).toBe(true);
  });

  it('待审核里禁用最后一位仍停在本页', async () => {
    const user = await renderPending([pendingUser(21, '待审末', true)]);
    await user.click(screen.getByRole('button', { name: '下一页' }));
    await screen.findByText('待审末');

    const before = getUsersMock.mock.calls.length;
    await user.click(screen.getByRole('button', { name: '禁用' }));
    await waitFor(() => {
      const later = getUsersMock.mock.calls.slice(before);
      expect(later.some((call) => call[0] === 1 && call[3] === 'pending')).toBe(true);
    });
    expect(getUsersMock.mock.calls.slice(before).some((call) => call[0] === 0)).toBe(false);
    expect(updateUserStatusMock).toHaveBeenCalledWith(21, false);
  });
});

describe('用户搜索长度', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  async function renderUsers() {
    getUsersMock.mockResolvedValue(usersPage([buyer], 1, 1));
    getPendingUserCountMock.mockResolvedValue({ success: true, data: 0 });
    render(<AdminUsers />);
    await screen.findByText('采购商甲');
    await settleSearchDebounce();
  }

  function searchInput() {
    return screen.getByLabelText('搜索用户') as HTMLInputElement;
  }

  it('搜索框最多 255 字', async () => {
    await renderUsers();
    expect(searchInput().maxLength).toBe(255);
  });

  it('超长关键字按原文长度不发请求，空格垫长也不先 trim', async () => {
    await renderUsers();
    const input = searchInput();
    input.removeAttribute('maxlength');
    const before = getUsersMock.mock.calls.length;

    const tooLong = 'k'.repeat(256);
    fireEvent.change(input, { target: { value: tooLong } });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(input.value).toBe(tooLong);
    expect(getUsersMock).toHaveBeenCalledTimes(before);
    expect(getUsersMock.mock.calls.some((call) => call[2] === tooLong)).toBe(false);

    const padded = ` ${'k'.repeat(255)}`;
    expect(padded.length).toBe(256);
    expect(padded.trim().length).toBe(255);
    fireEvent.change(input, { target: { value: padded } });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(input.value).toBe(padded);
    expect(getUsersMock).toHaveBeenCalledTimes(before);

    const blanks = ' '.repeat(256);
    fireEvent.change(input, { target: { value: blanks } });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(input.value).toBe(blanks);
    expect(getUsersMock).toHaveBeenCalledTimes(before);
  });

  it('恰好 255 字仍搜索，请求里的关键字是去掉首尾空白后的值', async () => {
    await renderUsers();
    const input = searchInput();
    const raw = ` ${'k'.repeat(254)}`;
    expect(raw.length).toBe(255);
    expect(raw.trim()).not.toBe(raw);

    fireEvent.change(input, { target: { value: raw } });

    await waitFor(() => {
      expect(getUsersMock).toHaveBeenCalledWith(0, 20, raw.trim(), undefined);
    });
  });
});

describe('用户角色变更先确认（KV-18）', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  async function renderRoleUsers() {
    getUsersMock.mockResolvedValue(usersPage([buyer], 1, 1));
    getPendingUserCountMock.mockResolvedValue({ success: true, data: 0 });
    render(<AdminUsers />);
    await screen.findByText('采购商甲');
    return screen.getByRole('combobox', { name: '采购商甲 的角色' });
  }

  it('选择新角色只打开确认框，取消不请求后端', async () => {
    const select = await renderRoleUsers();
    fireEvent.change(select, { target: { value: 'ADMIN' } });

    expect(screen.getByRole('dialog', { name: '变更用户角色' })).toBeTruthy();
    expect(updateUserRoleMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(updateUserRoleMock).not.toHaveBeenCalled();
  });

  it('确认后才提交，服务端拒绝时错误留在框内', async () => {
    updateUserRoleMock.mockResolvedValue({ success: false, message: '不能移除最后一个管理员' });
    const select = await renderRoleUsers();
    fireEvent.change(select, { target: { value: 'ADMIN' } });
    fireEvent.click(screen.getByRole('button', { name: '确认变更' }));

    await waitFor(() => expect(updateUserRoleMock).toHaveBeenCalledWith(7, 'ADMIN'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('不能移除最后一个管理员');
    expect(screen.getByRole('dialog', { name: '变更用户角色' })).toBeTruthy();
  });
});
