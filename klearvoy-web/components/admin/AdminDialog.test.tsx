// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminDialog from './AdminDialog';

describe('右侧编辑抽屉', () => {
  afterEach(() => {
    cleanup();
    document.body.style.overflow = '';
  });

  it('从右侧打开，取消、关闭、遮罩和 Escape 都会关掉', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <AdminDialog
        open
        placement="end"
        title="编辑产品"
        onClose={onClose}
        footer={<button type="button" onClick={onClose}>取消</button>}
      >
        <p>表单</p>
      </AdminDialog>,
    );

    const dialog = screen.getByRole('dialog', { name: '编辑产品' });
    expect(dialog.className).toContain('admin-drawer');
    expect(dialog.className).not.toContain('admin-card');
    expect(screen.getByText('表单')).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.click(screen.getByRole('button', { name: '关闭面板' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '关闭' }));
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(onClose).toHaveBeenCalledTimes(3);

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(4);
  });

  it('提交中不因遮罩或 Escape 关闭', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <AdminDialog open placement="end" title="新建案例" busy onClose={onClose}>
        <p>保存中</p>
      </AdminDialog>,
    );

    fireEvent.click(screen.getByRole('button', { name: '关闭面板' }));
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });
});
