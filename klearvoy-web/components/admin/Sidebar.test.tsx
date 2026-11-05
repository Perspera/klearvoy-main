// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

/**
 * 侧栏「联系表单」角标必须用 PENDING 分页的 totalElements。
 * 先拉未过滤列表、再在前端按状态过滤，并且 size 封顶 200，会把超过 200 的待处理少计。
 */

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
}));

const { getContactsMock } = vi.hoisted(() => ({
  getContactsMock: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  apiClient: { getContacts: getContactsMock },
}));

import AdminSidebar from './Sidebar';

describe('侧栏待处理角标', () => {
  afterEach(() => {
    cleanup();
    getContactsMock.mockReset();
  });

  it('用 getContacts(0, 1, PENDING) 的 totalElements，不在前端过滤', async () => {
    getContactsMock.mockResolvedValue({
      success: true,
      data: { totalElements: 237, content: [] },
    });

    render(<AdminSidebar isOpen onClose={() => {}} />);

    await waitFor(() => expect(screen.getByText('237')).toBeDefined());
    expect(getContactsMock).toHaveBeenCalledTimes(1);
    expect(getContactsMock).toHaveBeenCalledWith(0, 1, 'PENDING');
  });
});
