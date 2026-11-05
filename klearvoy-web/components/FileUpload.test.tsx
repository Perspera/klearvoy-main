// @vitest-environment jsdom
import React, { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * FileUpload 的三条行为约束（都是"页面看上去正常、实际问题被静默吞掉"的路径）：
 * <ol>
 *   <li>超出 `maxFiles` 的条目要被拒掉，而不是在第二次选择/拖入时越过上限；</li>
 *   <li>上传失败时 `uploadFiles()` 必须把失败清单交回调用方，且**不**触发 `onUploadSuccess`；</li>
 *   <li>服务端删除失败时条目要留在列表里（与"删掉就消失"的旧行为相反）。</li>
 * </ol>
 *
 * 做法：把 `@/lib/api` 的 `uploadFile` / `deleteFile` 换成 mock，组件本身不感知；
 * 这样不需要伪造 XMLHttpRequest 的进度事件，也能精确控制"成功/失败"。
 */

const { uploadFileMock, deleteFileMock } = vi.hoisted(() => ({
  uploadFileMock: vi.fn(),
  deleteFileMock: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { fill, unoptimized, quality, sizes, ...rest } = props;
    void fill; void quality;
    return (
      // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- next/image 的测试替身，alt 由被测组件传入
      <img
        {...(rest as React.ImgHTMLAttributes<HTMLImageElement>)}
        data-unoptimized={unoptimized ? 'true' : undefined}
        data-sizes={typeof sizes === 'string' ? sizes : undefined}
      />
    );
  },
}));

vi.mock('@/lib/api', () => ({
  apiClient: {
    uploadFile: uploadFileMock,
    deleteFile: deleteFileMock,
  },
}));

import FileUpload, { type FileUploadRef } from './FileUpload';

const makeFile = (name: string) => new File(['x'], name, { type: 'image/png' });

beforeEach(() => {
  // jsdom 没有实现 Blob URL 工厂，预览图路径需要它不报错。
  Object.defineProperty(URL, 'createObjectURL', { writable: true, value: vi.fn(() => 'blob:preview') });
  Object.defineProperty(URL, 'revokeObjectURL', { writable: true, value: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('FileUpload', () => {
  it('blob 预览在上传前后都跳过优化，并按 2/3/4 列给出 sizes', async () => {
    uploadFileMock.mockResolvedValue({ id: 1, fileUrl: 'https://oss.example.com/a.png', originalName: 'a.png' });
    const ref = createRef<FileUploadRef>();
    render(
      <FileUpload ref={ref} businessType="product" autoUpload={false} onUploadSuccess={vi.fn()} onUploadError={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('upload.clickToUpload'), {
      target: { files: [makeFile('a.png')] },
    });

    const before = await screen.findByRole('img', { name: 'a.png' });
    expect(before.getAttribute('src')).toBe('blob:preview');
    expect(before.getAttribute('data-unoptimized')).toBe('true');
    expect(before.getAttribute('data-sizes')).toBe('(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw');

    await ref.current!.uploadFiles();
    await waitFor(() => expect(screen.getByText('upload.uploadSuccess')).toBeTruthy());

    // 上传成功后预览仍用本地 blob，不能改走 /_next/image。
    const after = screen.getByRole('img', { name: 'a.png' });
    expect(after.getAttribute('src')).toBe('blob:preview');
    expect(after.getAttribute('data-unoptimized')).toBe('true');
  });

  it('超出 maxFiles 时拒掉多出的文件，只接收上限内的一批', async () => {
    const onUploadError = vi.fn();
    uploadFileMock.mockResolvedValue({ id: 1, fileUrl: '/upload/a.png', originalName: 'a.png' });

    render(<FileUpload businessType="product" maxFiles={1} onUploadError={onUploadError} onUploadSuccess={vi.fn()} />);
    const input = screen.getByLabelText('upload.clickToUpload');

    fireEvent.change(input, { target: { files: [makeFile('a.png'), makeFile('b.png')] } });

    // 上限内的那一张被接收，第二张被明确拒绝（而不是静默丢弃）。
    await waitFor(() => expect(screen.getByText('a.png')).toBeTruthy());
    expect(screen.queryByText('b.png')).toBeNull();
    expect(onUploadError).toHaveBeenCalledWith(expect.stringContaining('upload.maxFiles'));
  });

  it('上传失败时 uploadFiles 返回失败清单，且不触发成功回调', async () => {
    const ref = createRef<FileUploadRef>();
    const onUploadSuccess = vi.fn();
    uploadFileMock.mockRejectedValue(new Error('boom'));

    render(
      <FileUpload ref={ref} businessType="product" autoUpload={false} onUploadSuccess={onUploadSuccess} onUploadError={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('upload.clickToUpload'), {
      target: { files: [makeFile('a.png')] },
    });
    await waitFor(() => expect(screen.getByText('a.png')).toBeTruthy());

    const result = await ref.current!.uploadFiles();

    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]).toMatchObject({ fileName: 'a.png' });
    expect(onUploadSuccess).not.toHaveBeenCalled();
  });

  it('删除服务端文件失败时保留条目并回传原因', async () => {
    const onUploadError = vi.fn();
    uploadFileMock.mockResolvedValue({ id: 7, fileUrl: '/upload/a.png', originalName: 'a.png' });
    deleteFileMock.mockRejectedValue(new Error('server down'));

    render(<FileUpload businessType="product" onUploadError={onUploadError} onUploadSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('upload.clickToUpload'), {
      target: { files: [makeFile('a.png')] },
    });
    await waitFor(() => expect(screen.getByText('upload.uploadSuccess')).toBeTruthy());

    fireEvent.click(screen.getByLabelText('upload.delete a.png'));

    await waitFor(() => expect(onUploadError).toHaveBeenCalledWith(expect.stringContaining('删除文件失败')));
    // 条目没有被移走——服务端仍可能引用它，界面上不能假装删成功了。
    expect(screen.getByText('a.png')).toBeTruthy();
  });
});
