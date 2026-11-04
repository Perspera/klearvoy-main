'use client';

import { useState, useEffect } from 'react';
import { apiClient, type UserResponse } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { PASSWORD_MAX_CHARS, PASSWORD_MIN_CHARS, passwordExceedsBcryptLimit } from '@/lib/password-policy';
import {
  adminErrorStyle,
  adminInputStyle,
  adminSuccessStyle,
  adminText,
  adminTextMuted,
  adminTextSecondary,
} from '@/lib/admin-theme';
import AdminDialog from '@/components/admin/AdminDialog';
import { AdminNarrow, AdminRecordCard, AdminWide, adminCardActionClass } from '@/components/admin/AdminRecordList';
import { MagnifyingGlass } from '@/components/icons';

export default function AdminUsers() {
  const { message: successMsg, show: showSuccess } = useFlashMessage();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(0);
  // 只看待审核走服务端 status=pending。若只滤当前页，已启用用户占满这一页时
  // 会变成「这一页没有待审核的」——那是静默错答案，直接调 API 也能绕过。
  const [pendingOnly, setPendingOnly] = useState(false);
  // 重置密码弹窗（OP-18）：此前用 window.prompt 收新密码——原生弹窗不可样式化、做不了
  // "两次输入一致"的校验，还可能被浏览器当垃圾弹窗拦掉。
  const [resetTarget, setResetTarget] = useState<UserResponse | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');
  const [statusUpdating, setStatusUpdating] = useState<number | null>(null);
  const [roleUpdating, setRoleUpdating] = useState<number | null>(null);

  // OP-127：待审核总数。这是整条"注册 → 审核"链路上**唯一会主动提示管理员**的数字：
  // 没有它，待审核用户只存在于那张需要主动翻页的列表里，注册量一多就会被忘掉——
  // 而这条链路的终点是用户登不进来，且注册页对他们明示承诺过要审核。
  // 刻意与列表取数分开：改审核状态后列表会 mutate 重取，这个计数也得跟着刷新，
  // 但不能因为"翻页/搜索"就重新拉一次（那是两件不同的事）。
  const {
    data: pendingData,
    error: pendingError,
    reload: reloadPending,
  } = useAdminFetch(
    async () => {
      const res = await apiClient.getPendingUserCount();
      // C8：失败必须**抛**，不能静默折成 0 —— 那会让徽标无声消失，管理员以为"没人待审核"。
      // 抛错后 useAdminFetch 只在成功时覆盖 data（见 lib/useAdminFetch.ts），所以已取到的
      // 旧计数会保留下来；下面的 `pendingError` 负责把"这次没取到"说出来。
      if (!res.success || res.data === undefined) throw new Error(res.message || '获取待审核数量失败');
      return { count: res.data };
    },
    [],
    '获取待审核数量失败',
  );
  const pendingCount = pendingData?.count ?? 0;

  // 取数走 lib/useAdminFetch（OP-12）：页码 / 关键词一变即重新取数，
  // effect 里不再直接 setState，也不需要白条 disable。
  const { data, loading, error, setError, mutate, reload: reloadUsers } = useAdminFetch(
    async () => {
      const res = await apiClient.getUsers(
        page,
        20,
        debouncedSearch || undefined,
        pendingOnly ? 'pending' : undefined,
      );
      if (!res.success || !res.data) throw new Error(res.message || '获取用户列表失败');
      return {
        users: res.data.content ?? [],
        totalPages: res.data.totalPages ?? 0,
        totalElements: res.data.totalElements ?? 0,
      };
    },
    [page, debouncedSearch, pendingOnly],
    '获取用户列表失败',
  );
  const users = data?.users ?? [];
  const totalPages = data?.totalPages ?? 0;
  const totalElements = data?.totalElements ?? 0;

  // 搜索下沉到服务端：分页之后若仍在前端过滤"已加载的这一页"，搜不到就等于
  // "没有这个用户"——那是静默的错答案，而不是空结果。输入停 300ms 再发请求，
  // 且新关键词一律回到第 1 页（否则会停在一个过滤后可能为空的页码上）。
  // setState 发生在定时器回调里（不是 effect 同步体），因此无需 disable。
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const toggleStatus = async (user: UserResponse) => {
    // 同一行/不同行的连续操作会互相覆盖结果，逐行上锁并禁用该行的操作按钮。
    if (statusUpdating !== null) return;
    setStatusUpdating(user.id);
    try {
      const res = await apiClient.updateUserStatus(user.id, !user.enabled);
      if (res.success) {
        // 待审核视图的成员资格变了，就地改一行会把已启用的人留在「只看待审核」里。
        // 重新向服务端要这一页，总数和翻页才跟库里的过滤一致。
        if (pendingOnly) {
          reloadUsers();
        } else {
          mutate(prev => ({
            ...prev,
            users: prev.users.map(u => u.id === user.id ? { ...u, enabled: !u.enabled } : u),
          }));
        }
        // OP-127：审核动作会改变待审核总数，必须同步刷新那个数字 ——
        // 否则"审核完了徽标还显示 3 条"，管理员会以为没生效而再点一次。
        // 后端的幂等保证了重复点击不会产生第二条审计，但界面上的假数字仍然是缺陷。
        // ⚠️ 用 reload() 而不是 mutate()：useAdminFetch 的 mutate 只做**就地改写**、
        //    不做重新取数（见 lib/useAdminFetch.ts 的接口注释），而这里需要的是
        //    向服务端重问一次真实计数。
        reloadPending();
        showSuccess(`已${user.enabled ? '禁用' : '启用'}用户 ${user.name}`);
      } else {
        // 200 + success:false 也要说出来，否则点击后界面毫无反应，管理员会以为没点中。
        setError(res.message || '操作失败');
      }
    } catch {
      setError('操作失败');
    } finally {
      setStatusUpdating(null);
    }
  };

  const changeRole = async (user: UserResponse, role: string) => {
    if (roleUpdating !== null) return;
    setRoleUpdating(user.id);
    try {
      const res = await apiClient.updateUserRole(user.id, role);
      if (res.success) {
        mutate(prev => ({
          ...prev,
          users: prev.users.map(u => u.id === user.id ? { ...u, role } : u),
        }));
        showSuccess(`已将 ${user.name} 的角色更改为 ${role}`);
      } else {
        setError(res.message || '操作失败');
      }
    } catch {
      setError('操作失败');
    } finally {
      setRoleUpdating(null);
    }
  };

  const openResetDialog = (user: UserResponse) => {
    setResetTarget(user);
    setNewPassword('');
    setConfirmPassword('');
    setResetError('');
  };

  const closeResetDialog = () => {
    setResetTarget(null);
    setNewPassword('');
    setConfirmPassword('');
    setResetError('');
  };

  /**
   * 管理员代重置密码（采购商忘记密码 / 账号被锁时的人工兜底）。
   *
   * 校验口径与后端 `AdminResetPasswordRequest` 的 `@Size(min = 12, max = 72)` 对齐，
   * 并再按 UTF-8 字节拒绝超过 72 字节的口令（汉字大约 25 个就超限，字符数挡不住）。
   * 前端只做"早失败"，真正的边界仍由后端把关（两边都写，是为了别让用户提交后才看到 400）。
   * 后端成功后会把该用户的 `tokenVersion + 1` —— 重置密码必须同时撤销已签发的会话，
   * 否则被重置的人拿着旧 token 还能继续用 24 小时。
   */
  const submitResetPassword = async () => {
    if (!resetTarget) return;
    const trimmed = newPassword.trim();
    if (trimmed.length < PASSWORD_MIN_CHARS || trimmed.length > PASSWORD_MAX_CHARS) {
      setResetError('新密码长度需在 12-72 位之间');
      return;
    }
    if (passwordExceedsBcryptLimit(trimmed)) {
      setResetError('密码按 UTF-8 计不能超过 72 字节');
      return;
    }
    if (trimmed !== confirmPassword.trim()) {
      setResetError('两次输入的密码不一致');
      return;
    }
    setResetting(true);
    setResetError('');
    try {
      const res = await apiClient.resetUserPassword(resetTarget.id, trimmed);
      if (res.success) {
        showSuccess(`已重置 ${resetTarget.name} 的密码`);
        closeResetDialog();
      } else {
        setResetError(res.message || '重置密码失败');
      }
    } catch {
      setResetError('重置密码失败');
    } finally {
      setResetting(false);
    }
  };

  const roleSelect = (user: UserResponse) => (
    <select
      value={user.role || 'USER'}
      onChange={e => changeRole(user, e.target.value)}
      disabled={roleUpdating === user.id}
      aria-label={`${user.name} 的角色`}
      className="min-h-11 px-2 rounded-2xl text-xs font-medium cursor-pointer"
      style={{
        background: user.role === 'ADMIN' ? 'var(--admin-purple-bg)' : 'var(--accent-soft)',
        color: user.role === 'ADMIN' ? 'var(--admin-purple)' : 'var(--accent-deep)',
        border: `1px solid ${user.role === 'ADMIN' ? 'var(--admin-purple)' : 'var(--accent)'}`,
      }}>
      {/* 原生下拉的选项面板由操作系统绘制，必须显式给色：此前是深色后台的
          #111118 + 浅字，在浅色后台里会变成"深底浅字"的孤岛。 */}
      <option value="USER" style={{ background: 'var(--admin-bg-card)', color: 'var(--admin-text)' }}>USER</option>
      <option value="ADMIN" style={{ background: 'var(--admin-bg-card)', color: 'var(--admin-text)' }}>ADMIN</option>
    </select>
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <div>
          <h1 className="text-h3 font-bold" style={adminText}>用户管理</h1>
          <p className="text-body-sm mt-1" style={adminTextSecondary}>
            管理注册用户，审核启用/禁用，变更角色{totalElements > 0 ? ` · 共 ${totalElements} 位` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* OP-127：待审核徽标。注册页对用户明示承诺"1 个工作日内审核"，
              这里就是兑现承诺的唯一接口 —— 数字为 0 时显示绿色，非 0 时高亮。 */}
          {/* C8：计数取数失败时不能把整个入口藏掉（旧行为会静默变 0、徽标无声消失）。
              失败态给一个可重试的红色提示；已取到的旧计数仍由下面那个徽标照常显示。 */}
          {pendingError && (
            <button
              onClick={reloadPending}
              className="px-3 py-2 rounded-2xl text-xs font-medium cursor-pointer"
              title={pendingError}
              style={{
                background: 'rgba(239,68,68,0.10)',
                color: 'var(--danger)',
                border: '1px solid rgba(239,68,68,0.35)',
              }}>
              待审核数获取失败 · 重试
            </button>
          )}
          {pendingCount > 0 && (
            <button
              onClick={() => {
                setPendingOnly(v => !v);
                setPage(0);
              }}
              className="px-3 py-2 rounded-2xl text-xs font-medium transition-all duration-200 cursor-pointer"
              title={pendingOnly ? '显示全部用户' : `只看待审核（共 ${pendingCount} 位）`}
              style={{
                background: pendingOnly ? 'rgba(234,88,12,0.18)' : 'rgba(234,88,12,0.10)',
                color: 'var(--admin-orange, #c2410c)',
                border: '1px solid rgba(234,88,12,0.35)',
              }}>
              {pendingCount} 位待审核{pendingOnly ? ' · 已筛选' : ''}
            </button>
          )}
          <div className="relative w-full sm:w-56">
            <MagnifyingGlass size={16} className="absolute start-3 top-1/2 -translate-y-1/2" style={adminTextMuted} />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索姓名、邮箱、公司..." className="w-full ps-10 pe-4 py-2.5 rounded-2xl text-sm" style={{ background: 'var(--admin-bg)', border: '1px solid var(--admin-border)', color: 'var(--admin-text)' }} />
          </div>
        </div>
      </div>

      {pendingOnly && (
        <div className="p-3 rounded-2xl text-xs" style={{ background: 'rgba(234,88,12,0.08)', color: 'var(--admin-text-secondary, #52525b)' }}>
          正在只看待审核（服务端按启用状态过滤，不限当前页）。当前结果共 {totalElements} 位，全部待审核 {pendingCount} 位。
        </div>
      )}

      {/* 反馈条颜色走 lib/admin-theme 的 token：此前这里是深色后台留下的**浅色字**
          （#fca5a5 / #6ee7b7），后台改成浅色系之后落到浅底上只有 1.66:1 / 1.39:1 ——
          等于看不见（WCAG AA 文本需 4.5:1）。token 里已换成深色字，全后台同批生效。 */}
      {error && (
        <div className="p-4 rounded-2xl text-sm flex items-center gap-2" style={adminErrorStyle}>
          {error}
          <button onClick={() => setError('')} className="ms-auto text-xs underline cursor-pointer">关闭</button>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-2xl text-sm" style={adminSuccessStyle}>
          {successMsg}
        </div>
      )}

      <div className="admin-card overflow-hidden">
        {/* 加载态只遮列表区：整页换成骨架屏会把头部与搜索框一起卸载 ——
            输入框丢焦点、用户打了半截的搜索词也会随组件消失。 */}
        {loading ? (
          <div className="p-6 space-y-3" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 rounded-2xl animate-pulse" style={{ background: 'var(--admin-bg-hover)' }} />
            ))}
          </div>
        ) : (
        <>
        <AdminWide>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--admin-border)', background: 'var(--admin-bg-hover)' }}>
                {['姓名', '邮箱', '公司', '国家', '角色', '状态', '注册时间', '操作'].map(h => (
                  <th key={h} className="text-start py-3 px-4 text-xs font-semibold uppercase tracking-wider" style={adminTextSecondary}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map(user => (
                <tr key={user.id}
                  className="transition-colors"
                  style={{ borderBottom: '1px solid var(--admin-border)' }}>
                  <td className="py-3 px-4 text-sm font-medium" style={adminText}>{user.name}</td>
                  <td className="py-3 px-4 text-sm" style={adminTextSecondary}>{user.email}</td>
                  <td className="py-3 px-4 text-sm" style={adminTextSecondary}>{user.company || '-'}</td>
                  <td className="py-3 px-4 text-sm" style={adminTextSecondary}>{user.country || '-'}</td>
                  <td className="py-3 px-4">{roleSelect(user)}</td>
                  <td className="py-3 px-4">
                    <button
                      onClick={() => toggleStatus(user)}
                      disabled={statusUpdating === user.id}
                      className="px-2.5 py-1 rounded-full text-xs font-medium transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-default"
                      style={user.enabled ? adminSuccessStyle : adminErrorStyle}>
                      {user.enabled ? '已启用' : '待审核'}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-xs" style={adminTextMuted}>
                    {user.createdAt ? new Date(user.createdAt).toLocaleDateString('zh-CN') : '-'}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => openResetDialog(user)}
                        className="text-xs font-medium transition-colors cursor-pointer"
                        style={{ color: 'var(--admin-cyan)' }}>
                        重置密码
                      </button>
                      <button
                        onClick={() => toggleStatus(user)}
                        disabled={statusUpdating === user.id}
                        className="text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default"
                        style={{ color: user.enabled ? 'var(--danger)' : 'var(--success)' }}>
                        {user.enabled ? '禁用' : '启用'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-16" style={adminTextMuted}>
                    {debouncedSearch
                      ? `没有匹配「${debouncedSearch}」的${pendingOnly ? '待审核' : ''}用户`
                      : pendingOnly ? '没有待审核用户' : '暂无注册用户'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        </AdminWide>
        <AdminNarrow>
          {users.length === 0 ? (
            <li className="px-4 py-16 text-center text-sm" style={adminTextMuted}>
              {debouncedSearch
                ? `没有匹配「${debouncedSearch}」的${pendingOnly ? '待审核' : ''}用户`
                : pendingOnly ? '没有待审核用户' : '暂无注册用户'}
            </li>
          ) : users.map(user => (
            <AdminRecordCard
              key={user.id}
              title={user.name}
              subtitle={user.email}
              badge={(
                <button
                  type="button"
                  onClick={() => toggleStatus(user)}
                  disabled={statusUpdating === user.id}
                  className="rounded-full px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-50"
                  style={user.enabled ? adminSuccessStyle : adminErrorStyle}>
                  {user.enabled ? '已启用' : '待审核'}
                </button>
              )}
              fields={[
                { label: '公司', value: user.company || '-' },
                { label: '国家', value: user.country || '-' },
                { label: '注册时间', value: user.createdAt ? new Date(user.createdAt).toLocaleDateString('zh-CN') : '-' },
              ]}
              actions={<>
                {roleSelect(user)}
                <button type="button" onClick={() => openResetDialog(user)} className={adminCardActionClass} style={{ background: 'var(--admin-bg-hover)', color: 'var(--accent-deep)' }}>重置密码</button>
                <button
                  type="button"
                  onClick={() => toggleStatus(user)}
                  disabled={statusUpdating === user.id}
                  className={`${adminCardActionClass} disabled:opacity-50`}
                  style={{ background: 'var(--admin-bg-hover)', color: user.enabled ? 'var(--danger)' : 'var(--success)' }}>
                  {user.enabled ? '禁用' : '启用'}
                </button>
              </>}
            />
          ))}
        </AdminNarrow>
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3" style={{ borderTop: '1px solid var(--admin-border)' }}>
            <span className="text-sm" style={adminTextMuted}>第 {page + 1}/{totalPages} 页</span>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage(page - 1)} disabled={page === 0} className="px-3 py-1.5 text-sm rounded-2xl disabled:opacity-30 cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>上一页</button>
              <button onClick={() => setPage(page + 1)} disabled={page >= totalPages - 1} className="px-3 py-1.5 text-sm rounded-2xl disabled:opacity-30 cursor-pointer" style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>下一页</button>
            </div>
          </div>
        )}
        </>
        )}
      </div>

      {/* 重置密码弹窗（OP-18）。管理员代重置是采购商忘记密码/账号被锁时的**人工兜底**：
          自助重置（邮件验证码）需要引入邮件服务与可发信域名，属业务决策，暂不做。 */}
      <AdminDialog
        open={resetTarget !== null}
        title="重置密码"
        busy={resetting}
        onClose={closeResetDialog}
        footer={
          <>
            <button
              type="button"
              onClick={closeResetDialog}
              disabled={resetting}
              className="cursor-pointer rounded-2xl px-4 py-2.5 text-sm disabled:cursor-default disabled:opacity-50"
              style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text-secondary)' }}>
              取消
            </button>
            <button
              type="button"
              onClick={submitResetPassword}
              disabled={resetting}
              className="cursor-pointer rounded-2xl px-4 py-2.5 text-sm font-medium text-white active:scale-[0.98] disabled:cursor-default disabled:opacity-50"
              style={{ background: 'var(--ink)' }}>
              {resetting ? '重置中...' : '确认重置'}
            </button>
          </>
        }>
        <p className="mb-4 text-sm" style={adminTextSecondary}>
          为 <span className="font-medium" style={adminText}>{resetTarget?.name}</span>
          （{resetTarget?.email}）设置新密码。12-72 位，且按 UTF-8 计不超过 72 字节。重置后该用户的登录状态会立即失效。
        </p>
        <div className="space-y-4">
          <div>
            <label htmlFor="reset-new-password" className="mb-1.5 block text-xs" style={adminTextMuted}>
              新密码（12-72 位）
            </label>
            <input
              id="reset-new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              className="w-full rounded-2xl px-3 py-2.5 text-sm"
              style={adminInputStyle}
            />
          </div>
          <div>
            <label htmlFor="reset-confirm-password" className="mb-1.5 block text-xs" style={adminTextMuted}>
              确认新密码
            </label>
            <input
              id="reset-confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              className="w-full rounded-2xl px-3 py-2.5 text-sm"
              style={adminInputStyle}
            />
          </div>
          {resetError && (
            <p className="rounded-2xl p-3 text-sm" style={adminErrorStyle}>
              {resetError}
            </p>
          )}
        </div>
      </AdminDialog>
    </div>
  );
}
