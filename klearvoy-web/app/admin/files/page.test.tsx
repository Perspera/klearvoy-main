// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * 文件库删掉当前页最后一条时要退回上一页。
 * 新闻 / 案例 / 联系人已经这样做；这里钉住文件库不要停在「空列表 + 页码 N」。
 */

const { getAllFilesMock, deleteFileMock, uploadFileMock } = vi.hoisted(() => ({
  getAllFilesMock: vi.fn(),
  deleteFileMock: vi.fn(),
  uploadFileMock: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    getAllFiles: getAllFilesMock,
    deleteFile: deleteFileMock,
    getFileDownloadUrl: vi.fn(),
    uploadFile: uploadFileMock,
  },
}));

import AdminFiles from './page';

function file(id: number, originalName: string) {
  return {
    id,
    originalName,
    fileName: originalName,
    fileUrl: 'https://example.com/f.pdf',
    fileType: 'application/pdf',
    fileSize: 2048,
    suffix: 'pdf',
    businessType: 'document',
    uploaderName: '管理员',
    sensitive: false,
    createdAt: '2026-01-01T00:00:00Z',
  };
}

const first = file(1, '首页文件.pdf');
const last = file(21, '末页文件.pdf');
const lastOther = file(22, '末页另一份.pdf');

function pageOf(rows: object[], totalPages: number, totalElements = rows.length) {
  return { success: true, data: { content: rows, totalPages, totalElements } };
}

beforeEach(() => {
  getAllFilesMock.mockReset();
  deleteFileMock.mockReset().mockResolvedValue({ success: true });
  uploadFileMock.mockReset();
});

afterEach(() => {
  cleanup();
});

/** 搜索框挂载后 300ms 会把页码打回 0。先等它落地，再翻页。 */
function settleSearchDebounce() {
  return new Promise((resolve) => setTimeout(resolve, 350));
}

async function openSecondPage(rows: object[]) {
  getAllFilesMock.mockImplementation(async (page: number) => {
    if (page > 0) return pageOf(rows, 2, 21);
    return pageOf([first], 2, 21);
  });
  render(<AdminFiles />);
  await screen.findByText('首页文件.pdf');
  await settleSearchDebounce();
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  await screen.findByText((rows[0] as { originalName: string }).originalName);
}

describe('文件库删除后退页', () => {
  it('删掉第二页最后一条时退回上一页', async () => {
    await openSecondPage([last]);
    const before = getAllFilesMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(screen.getByText('首页文件.pdf')).toBeTruthy());
    const later = getAllFilesMock.mock.calls.slice(before);
    expect(later.map((call) => call[0])).toEqual([0]);
    expect(deleteFileMock).toHaveBeenCalledWith(21);
    expect(screen.queryByText('末页文件.pdf')).toBeNull();
  });

  it('第二页还有别的文件时停在本页', async () => {
    await openSecondPage([last, lastOther]);
    const before = getAllFilesMock.mock.calls.length;
    fireEvent.click(screen.getAllByRole('button', { name: '删除' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => {
      const later = getAllFilesMock.mock.calls.slice(before);
      expect(later.map((call) => call[0])).toEqual([1]);
    });
    expect(screen.getByText('末页另一份.pdf')).toBeTruthy();
  });

  it('第一页只剩一条时原地刷新', async () => {
    getAllFilesMock.mockResolvedValue(pageOf([first], 1));
    render(<AdminFiles />);
    await screen.findByText('首页文件.pdf');
    expect(document.querySelector('.admin-count')?.textContent).toBe('1');
    const before = getAllFilesMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(getAllFilesMock.mock.calls.length).toBeGreaterThan(before));
    expect(getAllFilesMock.mock.calls.slice(before).every((call) => call[0] === 0)).toBe(true);
  });

  it('取消确认不删除也不翻页', async () => {
    await openSecondPage([last]);
    const before = getAllFilesMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    expect(screen.getByRole('dialog', { name: '删除文件' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(deleteFileMock).not.toHaveBeenCalled();
    expect(getAllFilesMock.mock.calls.length).toBe(before);
    expect(screen.getByText('末页文件.pdf')).toBeTruthy();
  });

  it('分页显示第 a–b 条与总数（KV-12）', async () => {
    await openSecondPage([last]);
    expect(screen.getByText('第 21–21 条，共 21 条')).toBeTruthy();
  });
});

describe('文件库业务类型筛选（KV-01）', () => {
  it('下拉值是真实业务类型，选择后按 businessType 查询', async () => {
    getAllFilesMock.mockResolvedValue(pageOf([], 0));
    render(<AdminFiles />);
    await screen.findByText('暂无文件');
    await settleSearchDebounce();

    const select = screen.getByRole('combobox', { name: '业务类型' }) as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toEqual(['', 'products', 'avatar', 'videos', 'document']);
    expect([...select.options].map((option) => option.textContent)).toEqual(['全部类型', '产品图', '头像', '视频', '文档']);

    getAllFilesMock.mockClear();
    fireEvent.change(select, { target: { value: 'products' } });
    await waitFor(() => expect(getAllFilesMock).toHaveBeenCalled());
    expect(getAllFilesMock.mock.calls.at(-1)).toEqual([0, 20, undefined, 'products']);
  });

  it('列表展示业务类型中文名，不直接显示英文码', async () => {
    getAllFilesMock.mockResolvedValue(pageOf([first], 1));
    render(<AdminFiles />);
    await screen.findByText('首页文件.pdf');

    const card = screen.getByText('首页文件.pdf').closest('article');
    expect(card?.textContent).toContain('文档');
    expect(card?.textContent).not.toContain('document');
  });
});

describe('文件库加载与失败提示', () => {
  it('骨架容器带 aria-busy，并提供读屏「加载中」文案（KV-03）', async () => {
    getAllFilesMock.mockReturnValue(new Promise(() => {}));
    render(<AdminFiles />);

    const loadingText = screen.getByText('加载中');
    expect(loadingText.closest('[aria-busy="true"]')).toBeTruthy();
  });

  it('列表失败提示使用 role=alert', async () => {
    getAllFilesMock.mockResolvedValue(pageOf([first], 1));
    deleteFileMock.mockRejectedValue(new Error('down'));
    render(<AdminFiles />);
    await screen.findByText('首页文件.pdf');

    fireEvent.click(screen.getByRole('button', { name: '删除' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('删除失败');
  });
});

describe('文件库搜索防抖', () => {
  const hit = file(9, '命中.pdf');

  it('连续输入不立刻取数，停 300ms 后按去掉空白的关键词回到第 1 页', async () => {
    getAllFilesMock.mockImplementation(async (page: number, _size?: number, search?: string) => {
      if (search === '命中') return pageOf([hit], 1);
      if (page > 0) return pageOf([last], 2);
      return pageOf([first], 2);
    });
    render(<AdminFiles />);
    await screen.findByText('首页文件.pdf');
    await settleSearchDebounce();
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    await screen.findByText('末页文件.pdf');

    const before = getAllFilesMock.mock.calls.length;
    const input = screen.getByRole('searchbox', { name: '搜索文件' });
    fireEvent.change(input, { target: { value: '  末' } });
    fireEvent.change(input, { target: { value: '  命中  ' } });

    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(getAllFilesMock.mock.calls.length).toBe(before);
    expect(screen.getByText('末页文件.pdf')).toBeTruthy();

    await screen.findByText('命中.pdf');
    const later = getAllFilesMock.mock.calls.slice(before);
    expect(later.map((call) => call[0])).toEqual([0]);
    expect(later.map((call) => call[2])).toEqual(['命中']);
    expect(screen.queryByText('末页文件.pdf')).toBeNull();
  });

  it('搜索框 maxLength 为 500，与 files.original_name 列长一致', async () => {
    getAllFilesMock.mockResolvedValue(pageOf([first], 1));
    render(<AdminFiles />);
    const input = screen.getByRole('searchbox', { name: '搜索文件' }) as HTMLInputElement;
    expect(input.maxLength).toBe(500);
  });
});

/** 与 FileService 文档上限一致：超过即拒，恰好 50MB 仍放行。 */
const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt'];

function fileNamed(name: string, size = 128) {
  const file = new File(['x'], name, { type: 'application/octet-stream' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

function fileInput() {
  const input = document.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) throw new Error('missing file input');
  return input;
}

async function renderLibrary() {
  getAllFilesMock.mockResolvedValue(pageOf([], 0));
  render(<AdminFiles />);
  await screen.findByText('暂无文件');
  await settleSearchDebounce();
}

async function submitFile(file: File) {
  fireEvent.change(fileInput(), { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: '上传' }));
}

const BUSINESS_TYPES = [
  { value: 'products', label: '产品图' },
  { value: 'avatar', label: '头像' },
  { value: 'videos', label: '视频' },
  { value: 'document', label: '文档' },
] as const;

function typedFile(id: number, name: string, businessType: string, suffix: string, mime: string) {
  return {
    ...file(id, name),
    businessType,
    suffix,
    fileType: mime,
    fileUrl: `https://example.com/${id}.${suffix}`,
  };
}

describe('文件库业务类型筛选', () => {
  const documentFile = typedFile(4, '规格.pdf', 'document', 'pdf', 'application/pdf');
  const rows = [
    typedFile(1, '头像.png', 'avatar', 'png', 'image/png'),
    typedFile(2, '门把手.jpg', 'products', 'jpg', 'image/jpeg'),
    typedFile(3, '产线.mp4', 'videos', 'mp4', 'video/mp4'),
    documentFile,
  ];

  it('下拉与列表用同一套中文，值是真实业务类型', async () => {
    getAllFilesMock.mockResolvedValue(pageOf(rows, 1));
    render(<AdminFiles />);
    await screen.findByText('头像.png');

    const select = screen.getByRole('combobox', { name: '业务类型' }) as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => ({ value: option.value, label: option.label }))).toEqual([
      { value: '', label: '全部类型' },
      ...BUSINESS_TYPES.map(({ value, label }) => ({ value, label })),
    ]);

    for (const { label } of BUSINESS_TYPES) {
      expect(screen.getByText(`2.0 KB · ${label} · 管理员`)).toBeTruthy();
    }
    for (const raw of ['avatar', 'products', 'videos', 'document', 'image', 'video']) {
      expect(screen.queryByText(raw)).toBeNull();
    }

    fireEvent.click(screen.getByRole('button', { name: '表格' }));
    for (const { label } of BUSINESS_TYPES) {
      expect(screen.getByRole('cell', { name: label })).toBeTruthy();
    }
  });

  it('选择视频后按 videos 查询，没有文件时是空状态', async () => {
    getAllFilesMock.mockImplementation(async (_page: number, _size?: number, _search?: string, type?: string) => {
      if (type === 'videos') return pageOf([], 0);
      return pageOf([documentFile], 1);
    });
    render(<AdminFiles />);
    await screen.findByText('规格.pdf');
    await settleSearchDebounce();

    fireEvent.change(screen.getByRole('combobox', { name: '业务类型' }), { target: { value: 'videos' } });
    await screen.findByRole('heading', { name: '没有匹配的文件' });
    expect(getAllFilesMock.mock.calls.some((call) => call[0] === 0 && call[3] === 'videos')).toBe(true);
    expect(screen.queryByText('规格.pdf')).toBeNull();
  });

  it('四种业务类型都会原样传给列表接口', async () => {
    getAllFilesMock.mockResolvedValue(pageOf([documentFile], 1));
    render(<AdminFiles />);
    await screen.findByText('规格.pdf');
    await settleSearchDebounce();

    const select = screen.getByRole('combobox', { name: '业务类型' });
    for (const { value } of BUSINESS_TYPES) {
      const before = getAllFilesMock.mock.calls.length;
      fireEvent.change(select, { target: { value } });
      await waitFor(() => expect(getAllFilesMock.mock.calls.length).toBeGreaterThan(before));
      expect(getAllFilesMock.mock.calls.at(-1)?.[3]).toBe(value);
    }
  });
});

describe('文件库上传标签', () => {
  it('「上传文档」连到文件输入', async () => {
    await renderLibrary();
    const input = screen.getByLabelText('上传文档', { selector: 'input' }) as HTMLInputElement;
    expect(input).toBe(fileInput());
    expect(input.id).toBe('file-upload');
  });
});

describe('文件库上传前提前拦住', () => {
  it('accept 仍只是现有文档扩展名提示', async () => {
    await renderLibrary();
    expect(fileInput().accept).toBe(ALLOWED_EXTENSIONS.map((ext) => `.${ext}`).join(','));
  });

  it('白名单内的文档可以提交，大小刚好 50MB 也放行', async () => {
    uploadFileMock.mockResolvedValue({ id: 9 });
    for (const name of [...ALLOWED_EXTENSIONS.map((ext) => `规格.${ext}`), '规格.PDF', '刚好.pdf']) {
      uploadFileMock.mockClear();
      cleanup();
      await renderLibrary();
      const size = name === '刚好.pdf' ? MAX_DOCUMENT_BYTES : 128;
      await submitFile(fileNamed(name, size));
      await waitFor(() => expect(uploadFileMock).toHaveBeenCalledTimes(1));
      const sent = uploadFileMock.mock.calls[0]![0] as File;
      expect(sent.name).toBe(name);
      expect(sent.size).toBe(size);
      expect(uploadFileMock).toHaveBeenCalledWith(sent, 'document', undefined, undefined, false);
      expect(screen.queryByText(/不支持的文件类型|文件大小超过限制/)).toBeNull();
    }
  });

  it('勾选敏感后仍把标记交给服务端', async () => {
    uploadFileMock.mockResolvedValue({ id: 9 });
    await renderLibrary();
    fireEvent.change(fileInput(), { target: { files: [fileNamed('密钥.pdf')] } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: '上传' }));
    await screen.findByText('敏感文档已上传（存私有区，仅可生成限时链接）');
    expect(uploadFileMock).toHaveBeenCalledWith(expect.any(File), 'document', undefined, undefined, true);
  });

  it('扩展名不在现有白名单时不提交', async () => {
    await renderLibrary();
    for (const name of ['图.png', '片.jpg', '片.jpeg', '视频.mp4', '木马.exe', '无后缀', '伪装.pdf.exe', '报告.']) {
      uploadFileMock.mockClear();
      fireEvent.change(fileInput(), { target: { files: [fileNamed(name)] } });
      fireEvent.click(screen.getByRole('button', { name: '上传' }));
      const suffix = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
      expect(screen.getByText(`不支持的文件类型: ${suffix}，支持类型: ${ALLOWED_EXTENSIONS.join(', ')}`)).toBeTruthy();
      expect(uploadFileMock).not.toHaveBeenCalled();
      expect(screen.queryByText('上传中…')).toBeNull();
    }
  });

  it('超过 50MB 的合法文档不提交', async () => {
    await renderLibrary();
    await submitFile(fileNamed('过大.pdf', MAX_DOCUMENT_BYTES + 1));
    expect(screen.getByText('文件大小超过限制，最大允许 50MB')).toBeTruthy();
    expect(uploadFileMock).not.toHaveBeenCalled();
    expect(screen.queryByText('上传中…')).toBeNull();
  });
});
