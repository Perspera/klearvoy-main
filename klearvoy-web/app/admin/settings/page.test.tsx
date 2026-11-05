// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminSettings from './page';

/**
 * 九个没有读取方的系统设置：页面只读，并写明真实来源。
 * registration_approval 仍可改，且保存时不会把只读项一并提交
 * （后端会因此整批拒绝）。
 */

const { getSettingsMock, updateSettingsMock } = vi.hoisted(() => ({
  getSettingsMock: vi.fn(),
  updateSettingsMock: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    getSettings: getSettingsMock,
    updateSettings: updateSettingsMock,
  },
}));

const STALE = '旧文案，不应再显示';

function item(
  key: string,
  value: string,
  type: string,
  group: string,
  label: string,
  description: string,
) {
  return { key, value, type, group, label, description, updatedAt: '2026-01-01T00:00:00' };
}

const payload = {
  groups: {
    SITE: [
      item('site_name', 'Klearvoy', 'STRING', 'SITE', '网站名称', STALE),
      item('site_description', '高端五金家具制造商', 'STRING', 'SITE', '网站描述', STALE),
      item('contact_email', 'info@klearvoy.com', 'STRING', 'SITE', '联系邮箱', STALE),
      item('contact_phone', '+86 19878599413', 'STRING', 'SITE', '联系电话', STALE),
      item('contact_address', '广东省佛山市', 'STRING', 'SITE', '公司地址', STALE),
    ],
    UPLOAD: [
      item('upload_max_size_mb', '500', 'NUMBER', 'UPLOAD', '最大上传大小(MB)', STALE),
      item('product_max_images', '10', 'NUMBER', 'UPLOAD', '产品最大图片数', STALE),
      item('upload_allowed_types', 'jpg,svg', 'STRING', 'UPLOAD', '允许的文件类型', STALE),
    ],
    SECURITY: [
      item('registration_approval', 'true', 'BOOLEAN', 'SECURITY', '注册需审核', '新用户注册后是否需要管理员审核启用'),
      item('jwt_expiration_hours', '24', 'NUMBER', 'SECURITY', 'JWT 过期时间(小时)', STALE),
    ],
  },
};

function disabledInput(name: string): HTMLInputElement {
  const el = screen.getByLabelText(name);
  if (!(el instanceof HTMLInputElement)) throw new Error(`${name} 不是输入框`);
  return el;
}

describe('系统设置只读项', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  async function renderPage() {
    getSettingsMock.mockResolvedValue({ success: true, data: payload });
    render(<AdminSettings />);
    await screen.findByRole('heading', { name: '系统设置' });
  }

  it('网站名称、描述和联系方式只读，文案指向语言包和写死的联系信息，保存不提交', async () => {
    const user = userEvent.setup();
    await renderPage();

    const name = disabledInput('网站名称');
    const description = disabledInput('网站描述');
    const email = disabledInput('联系邮箱');
    const phone = disabledInput('联系电话');
    const address = disabledInput('公司地址');
    for (const input of [name, description, email, phone, address]) {
      expect(input.disabled).toBe(true);
      expect(input.readOnly).toBe(true);
    }
    expect(name.value).toBe('Klearvoy');
    expect(description.value).toBe('高端五金家具制造商');
    expect(email.value).toBe('info@klearvoy.com');
    expect(phone.value).toBe('+86 19878599413');
    expect(address.value).toBe('广东省佛山市');

    expect(screen.getByText(/shared-metadata\.ts 的 siteName/)).toBeTruthy();
    expect(screen.getByText(/footer\.description/)).toBeTruthy();
    expect(screen.getByText(/info@klearvoy\.com/)).toBeTruthy();
    expect(screen.getByText(/wa\.me\/8619878599413/)).toBeTruthy();
    expect(screen.getByText(/contact\.address/)).toBeTruthy();
    expect(screen.queryByText('前台展示的网站名称')).toBeNull();
    expect(screen.queryByText('SEO 描述和首页副标题')).toBeNull();
    expect(screen.getAllByText('只读')).toHaveLength(5);
    expect(screen.queryByText(STALE)).toBeNull();

    await user.click(screen.getByRole('button', { name: '保存设置' }));
    expect(await screen.findByText('没有需要保存的更改')).toBeTruthy();
    expect(updateSettingsMock).not.toHaveBeenCalled();
  });

  it('上传设置三项只读，文案指向 yml / FileService / maxFiles，保存不提交', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('button', { name: '上传设置' }));

    const size = disabledInput('最大上传大小(MB)');
    const images = disabledInput('产品最大图片数');
    const types = disabledInput('允许的文件类型');
    for (const input of [size, images, types]) {
      expect(input.disabled).toBe(true);
      expect(input.readOnly).toBe(true);
    }
    expect(size.value).toBe('500');
    expect(images.value).toBe('10');
    expect(types.value).toBe('jpg,svg');

    expect(screen.getByText(/spring\.servlet\.multipart\.max-file-size/)).toBeTruthy();
    expect(screen.getByText(/图片 10MB、视频 500MB、文档 50MB/)).toBeTruthy();
    expect(screen.getByText(/maxFiles/)).toBeTruthy();
    expect(screen.getByText(/也不会接入 FileService 白名单/)).toBeTruthy();
    expect(screen.getAllByText('只读')).toHaveLength(3);
    expect(screen.queryByText(STALE)).toBeNull();

    await user.click(screen.getByRole('button', { name: '保存设置' }));
    expect(await screen.findByText('没有需要保存的更改')).toBeTruthy();
    expect(updateSettingsMock).not.toHaveBeenCalled();
  });

  it('JWT 寿命只读并指向 jwt.expiration；registration_approval 仍可单独保存', async () => {
    const user = userEvent.setup();
    updateSettingsMock.mockResolvedValue({ success: true, data: payload });
    await renderPage();
    await user.click(screen.getByRole('button', { name: '安全设置' }));

    const jwt = disabledInput('JWT 过期时间(小时)');
    expect(jwt.disabled).toBe(true);
    expect(jwt.value).toBe('24');
    expect(screen.getByText(/jwt\.expiration/)).toBeTruthy();
    expect(screen.getByText(/jwt\.absolute-expiration/)).toBeTruthy();
    expect(screen.getAllByText('只读')).toHaveLength(1);
    expect(screen.getByText('新用户注册后是否需要管理员审核启用')).toBeTruthy();
    expect(screen.queryByText(STALE)).toBeNull();

    expect(screen.getByRole('button', { name: '注册需审核' }).getAttribute('aria-pressed')).toBe('true');
    await user.click(screen.getByRole('button', { name: '注册需审核' }));
    expect(screen.getByText('关闭')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: '保存设置' }));
    expect(await screen.findByText('设置已保存')).toBeTruthy();
    expect(updateSettingsMock).toHaveBeenCalledTimes(1);
    expect(updateSettingsMock).toHaveBeenCalledWith({ registration_approval: 'false' });
  });

  it('可编辑项保存失败时展示后端的拒绝文案', async () => {
    const user = userEvent.setup();
    updateSettingsMock.mockRejectedValue(new Error('拒绝写回不生效的设置（本次未写入任何项）：jwt_expiration_hours。'));
    await renderPage();
    await user.click(screen.getByRole('button', { name: '安全设置' }));

    await user.click(screen.getByRole('button', { name: '注册需审核' }));
    await user.click(screen.getByRole('button', { name: '保存设置' }));

    expect(await screen.findByText(/拒绝写回不生效的设置（本次未写入任何项）/)).toBeTruthy();
    expect(updateSettingsMock).toHaveBeenCalledWith({ registration_approval: 'false' });
  });
});
