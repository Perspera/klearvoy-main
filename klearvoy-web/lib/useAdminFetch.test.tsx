// @vitest-environment jsdom
import { afterEach, describe, it, expect } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { useAdminFetch } from './useAdminFetch';
import { ApiError } from './api';

/**
 * `useAdminFetch` 守卫（OP-12）。
 *
 * 这个 hook 是"后台 11 处 `set-state-in-effect` 白条"的替代品，所以它自己必须被钉住：
 * - 取数成功 / 失败的 loading 与 error 终态；
 * - **竞态守卫**：翻页时先发的慢响应不能覆盖后发的快响应（旧写法没有这层保护，
 *   这正是这次重构顺手修掉的老问题，不写测试就等于没修）；
 * - `reload()` 与页面自设错误（删除失败 / 保存失败）共用同一条横幅。
 */

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function Harness({
  load,
  failureMessage = '取数失败',
}: {
  load: () => Promise<string>;
  failureMessage?: string;
}) {
  const { data, loading, error, setError, reload } = useAdminFetch(load, [], failureMessage);
  return (
    <div>
      <span data-testid="state">
        {loading ? 'loading' : error ? `error:${error}` : `data:${data ?? 'null'}`}
      </span>
      <button onClick={() => setError('手动错误')}>set-error</button>
      <button onClick={reload}>reload</button>
    </div>
  );
}

/** 翻页场景：deps 变化时后发请求先返回，先发请求后返回。 */
function PagedHarness({
  first,
  second,
}: {
  first: () => Promise<string>;
  second: () => Promise<string>;
}) {
  const [page, setPage] = useState(1);
  const { data, loading } = useAdminFetch(
    () => (page === 1 ? first() : second()),
    [page],
    '取数失败',
  );
  return (
    <div>
      <span data-testid="state">{loading ? 'loading' : `data:${data ?? 'null'}`}</span>
      <button onClick={() => setPage(2)}>next</button>
    </div>
  );
}

/** 乐观更新场景：只改一行（切换启用状态 / 改角色），不重新取整页。 */
function MutateHarness({ load }: { load: () => Promise<{ items: string[] }> }) {
  const { data, loading, mutate } = useAdminFetch(load, [], '取数失败');
  return (
    <div>
      <span data-testid="state">{loading ? 'loading' : JSON.stringify(data)}</span>
      <button onClick={() => mutate((prev) => ({ items: [...prev.items, 'patched'] }))}>patch</button>
    </div>
  );
}

/** 状态码维度：`error` 与 `errorCode` 并存，互不覆盖。 */
function CodeHarness({ load }: { load: () => Promise<string> }) {
  const { error, errorCode } = useAdminFetch(load, [], '获取列表失败');
  return (
    <span data-testid="code">
      {errorCode}|{error}
    </span>
  );
}

describe('useAdminFetch', () => {
  // vitest 没开 globals，RTL 的自动 cleanup 不会生效；不清会串场（screen 查到上一个用例的节点）。
  afterEach(cleanup);

  it('首次渲染是 loading，取数成功后落到 data', async () => {
    const d = deferred<string>();
    render(<Harness load={() => d.promise} />);
    expect(screen.getByTestId('state').textContent).toBe('loading');

    await act(async () => {
      d.resolve('ok');
    });
    expect(screen.getByTestId('state').textContent).toBe('data:ok');
  });

  it('取数失败落到 failureMessage，且不再是 loading', async () => {
    const d = deferred<string>();
    render(<Harness load={() => d.promise} failureMessage="获取列表失败" />);

    await act(async () => {
      d.reject(new Error('boom'));
    });
    expect(screen.getByTestId('state').textContent).toBe('error:获取列表失败');
  });

  it('翻页时旧请求的结果被丢弃，不会覆盖新页数据（竞态守卫）', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    render(<PagedHarness first={() => first.promise} second={() => second.promise} />);

    fireEvent.click(screen.getByText('next'));
    // deps 一变就回到 loading，不会继续显示上一页的数据
    expect(screen.getByTestId('state').textContent).toBe('loading');

    // 后发（第 2 页）先返回
    await act(async () => {
      second.resolve('page-2');
    });
    expect(screen.getByTestId('state').textContent).toBe('data:page-2');

    // 先发（第 1 页）后返回：必须被丢弃
    await act(async () => {
      first.resolve('page-1');
    });
    expect(screen.getByTestId('state').textContent).toBe('data:page-2');
  });

  it('reload 会重新取数，并先回到 loading', async () => {
    const d1 = deferred<string>();
    const d2 = deferred<string>();
    let calls = 0;
    render(<Harness load={() => (++calls === 1 ? d1.promise : d2.promise)} />);

    await act(async () => {
      d1.resolve('第一次');
    });
    expect(screen.getByTestId('state').textContent).toBe('data:第一次');

    fireEvent.click(screen.getByText('reload'));
    expect(screen.getByTestId('state').textContent).toBe('loading');

    await act(async () => {
      d2.resolve('第二次');
    });
    expect(screen.getByTestId('state').textContent).toBe('data:第二次');
  });

  it('页面自设的错误与取数错误共用同一条横幅，重新取数时清空', async () => {
    const d1 = deferred<string>();
    const d2 = deferred<string>();
    let calls = 0;
    render(<Harness load={() => (++calls === 1 ? d1.promise : d2.promise)} />);

    await act(async () => {
      d1.resolve('ok');
    });
    fireEvent.click(screen.getByText('set-error'));
    expect(screen.getByTestId('state').textContent).toBe('error:手动错误');

    // 重新取数：先清空横幅（回到 loading），成功后回到数据
    fireEvent.click(screen.getByText('reload'));
    expect(screen.getByTestId('state').textContent).toBe('loading');

    await act(async () => {
      d2.resolve('ok');
    });
    expect(screen.getByTestId('state').textContent).toBe('data:ok');
  });

  it('mutate 就地改写数据（乐观更新），数据未到位时是空操作', async () => {
    const d = deferred<{ items: string[] }>();
    render(<MutateHarness load={() => d.promise} />);

    // 数据还没到位：mutate 不该把"加载中"变成"空数据"
    fireEvent.click(screen.getByText('patch'));
    expect(screen.getByTestId('state').textContent).toBe('loading');

    await act(async () => {
      d.resolve({ items: ['a'] });
    });
    expect(screen.getByTestId('state').textContent).toBe('{"items":["a"]}');

    fireEvent.click(screen.getByText('patch'));
    expect(screen.getByTestId('state').textContent).toBe('{"items":["a","patched"]}');
  });

  it('HTTP 失败时 errorCode 带上状态码，而 error 仍是调用方给的文案', async () => {
    const d = deferred<string>();
    render(<CodeHarness load={() => d.promise} />);

    await act(async () => {
      d.reject(new ApiError('版本号缺失', 409, 'VERSION_REQUIRED'));
    });
    // 两个维度并存：状态码可用于分支（409 → 提示先刷新），文案仍是页面自己的那句。
    // 这条用例的存在意义是钉住「不许把 error 换成 err.message」——那样会破坏
    // `error` 的既有契约，并让 10 语言站点显示后端英文原文。
    expect(screen.getByTestId('code').textContent).toBe('409|获取列表失败');
  });

  it('非 HTTP 失败（网络中断）的 errorCode 是 0，不冒充某个状态码', async () => {
    const d = deferred<string>();
    render(<CodeHarness load={() => d.promise} />);

    await act(async () => {
      d.reject(new TypeError('Failed to fetch'));
    });
    expect(screen.getByTestId('code').textContent).toBe('0|获取列表失败');
  });
});
