'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

/**
 * 后台「进入页面即取数」的统一取数原语（OP-12）。
 *
 * ## 为什么要有这个 hook
 *
 * 后台 11 个页面此前各自手写 `const fetchX = async () => { setLoading(true); … }` 再从
 * `useEffect(() => { fetchX() }, [deps])` 里调它，于是每处都得挂一条
 * `eslint-disable react-hooks/set-state-in-effect`。这些 disable 是**技术债的白条**：
 * 一旦成了惯例，后面新页面照抄，规则就形同不存在。
 *
 * 试过的两条"小改"都过不了规则（都用探针实测过，不是推测）：
 * ① 只把 `setLoading(true)` 挪进触发器、取数函数里留着 `setCases(...)` → 仍报错；
 * ② 把 setState 全挪到 `await` 之后 → **仍然报错**。规则看的是"effect 回调（及其同步调用到的
 *    函数）里有没有 setState 调用"，并不区分它在 `await` 前后（对 async 函数，只有
 *    `try/finally` 形态会被降级进续体函数而"看不见"——靠这个躲规则是碰运气，不是写法）。
 *
 * 所以正确做法不是"把 setState 挪个位置"，而是**让 effect 回调本身不含 setState**：
 * 取数整体放进 effect 内新建的 async 闭包里（React 官方 `useEffect` + 异步取数的形状），
 * setState 全部发生在那个闭包里。本 hook 把这套写法收敛成**唯一一份**实现。
 *
 * ## 附带修掉的老问题
 *
 * 旧写法没有请求取消：连点翻页 / 快速改筛选时，先发的慢响应会后到并**覆盖**后发的快响应，
 * 列表停在一个与页码不符的内容上（竞态）。这里用 `cancelled` 守卫，deps 一变就把上一次
 * 请求的结果整体丢弃。
 *
 * ## 用法
 *
 * ```tsx
 * const load = () => apiClient.getCases(page, 20).then(r => ({ items: …, totalPages: … }));
 * const { data, loading, error, setError, reload } = useAdminFetch(load, [page], '获取列表失败');
 * ```
 *
 * - `deps` 只放**原始值**（页码 / 筛选词 / id…）：它决定"什么时候该重新取数"，用
 *   `JSON.stringify` 折成依赖键（effect 的依赖必须是字面量数组，不能展开调用方给的数组）。
 * - `load` 允许是每次渲染新建的闭包：真正被调用的是最新那个（ref 转存），
 *   因此调用方**不必**再套 `useCallback`。
 * - `failureMessage` 是取数失败时显示给用户的文案，由调用方给出（各页文案不同）。
 * - `setError` 暴露给页面自己的操作失败复用（删除失败 / 保存失败…），与取数错误共用同一条横幅。
 * - `mutate` 用于乐观更新（改一行状态），避免为一个单元格重新取整页。
 */
export interface AdminFetchResult<T> {
  /** 取数成功的数据；尚未成功取到（加载中或失败）时为 null。 */
  data: T | null;
  loading: boolean;
  error: string;
  /**
   * 本次失败对应的 **HTTP 状态码**；`0` 表示"不是 HTTP 失败"（网络中断、超时、解析失败…）。
   *
   * ⚠️ 与 `error` 是**两个维度**，不是替代关系：`error` 仍是调用方给的本地化短句（各页文案不同），
   * 这里只多给一个可判分支的数字。要区分"会话过期（401，该给重新登录 CTA）"与
   * "乐观锁冲突（409，该提示先刷新再改）"就只能靠它——`lib/api.ts#handleResponse` 早把
   * 后端错误码翻成了文案，文案里没有状态码，也不该有。
   */
  errorCode: number;
  setError: (message: string) => void;
  /** 重新取数：删除 / 保存成功后刷新列表，或错误横幅上的「重试」。 */
  reload: () => void;
  /**
   * 就地改写已取到的数据（乐观更新：切换启用状态、改角色这类只影响一行的操作）。
   * 还没取到数据（null）时不动——否则会把"加载中"变成"空数据"。
   */
  mutate: (updater: (prev: T) => T) => void;
}

export function useAdminFetch<T>(
  load: () => Promise<T>,
  deps: readonly (string | number | boolean | null | undefined)[],
  failureMessage: string,
): AdminFetchResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);

  // 最新闭包转存：effect 只依赖 depKey，不必（也不能）把 load 列进依赖。
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  // effect 的依赖数组必须是字面量、长度恒定，所以把 deps 折成一个字符串。
  const depKey = JSON.stringify(deps);

  useEffect(() => {
    // cancelled 守卫：deps 变化或组件卸载后，上一次请求的结果（成功或失败）一律丢弃，
    // 避免"慢响应覆盖新响应"的竞态。
    let cancelled = false;

    void (async () => {
      // loading / 错误横幅的清理放在这个闭包里，而不是 effect 同步体里——
      // 这正是本 hook 存在的理由（见文件头）。每次取数都重置，行为与旧写法一致：
      // 翻页时先回到 loading 态，且旧错误横幅随新请求消失。
      setLoading(true);
      setError('');
      setErrorCode(0);
      try {
        const result = await loadRef.current();
        if (cancelled) return;
        setData(result);
      } catch (err) {
        // ⚠️ `error` 的契约不变（仍是调用方给的 failureMessage，见文件头 JSDoc）；
        //    状态码另走 errorCode —— 把 `error` 换成 `err.message` 会让 10 语言站点
        //    把后端英文 `description` 直接显示给中文用户，那是另一种缺陷。
        if (!cancelled) {
          setError(failureMessage);
          setErrorCode(err instanceof ApiError ? err.status : 0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // load 走 ref（见上），所以这里不需要（也不该）列 load。
  }, [depKey, reloadToken, failureMessage]);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  const mutate = useCallback((updater: (prev: T) => T) => {
    setData((prev) => (prev === null ? prev : updater(prev)));
  }, []);

  return { data, loading, error, errorCode, setError, reload, mutate };
}
