'use client';

import { useState, useEffect } from 'react';
import { apiClient, type UserResponse } from '@/lib/api';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useFlashMessage } from '@/lib/useFlashMessage';
import { PASSWORD_MAX_CHARS, PASSWORD_MIN_CHARS, passwordExceedsBcryptLimit } from '@/lib/password-policy';
import {
  adminText,
  adminTextMuted,
  adminTextSecondary,
} from '@/lib/admin-theme';
import { useAdminNarrow } from '@/lib/useAdminNarrow';
import AdminDialog from '@/components/admin/AdminDialog';
import { AdminPageHead } from '@/components/admin/AdminPageHead';
import {
  AdminBanner,
  AdminEmpty,
  AdminPager,
  AdminPill,
  AdminViewSeg,
  type AdminListView,
} from '@/components/admin/AdminListChrome';
import { ListLoading } from '@/components/admin/ListState';
import { Clock, MagnifyingGlass, Users } from '@/components/icons';

/** 对齐 users.email / users.company 的 varchar(255)。按输入原文长度计，不先 trim。 */
const USER_SEARCH_MAX_LENGTH = 255;

export default function AdminUsers() {
  const narrow = useAdminNarrow();
  const [view, setView] = useState<AdminListView>('table');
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
  const [roleTarget, setRoleTarget] = useState<{ user: UserResponse; role: string } | null>(null);
  const [roleError, setRoleError] = useState('');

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
  const showTable = !narrow && view === 'table';

  // 搜索下沉到服务端：分页之后若仍在前端过滤"已加载的这一页"，搜不到就等于
  // "没有这个用户"——那是静默的错答案，而不是空结果。输入停 300ms 再发请求，
  // 且新关键词一律回到第 1 页（否则会停在一个过滤后可能为空的页码上）。
  // setState 发生在定时器回调里（不是 effect 同步体），因此无需 disable。
  useEffect(() => {
    const t = setTimeout(() => {
      // 按原文长度拦。先 trim 会把两端空格垫出的超长关键字当成短词放行。不截断、不发请求。
      if (search.length > USER_SEARCH_MAX_LENGTH) return;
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
        // 启用当前页最后一条且不是第一页时退回上一页（page 变化会触发 refetch），
        // 否则重新向服务端要这一页，避免「空列表 + 页码 N」。禁用仍留在待审核里，不退页。
        if (pendingOnly && !user.enabled && users.length <= 1 && page > 0) setPage(page - 1);
        else if (pendingOnly) reloadUsers();
        else {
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

  /**
   * KV-18：角色下拉误选一次就会生效。先弹确认框，服务端拒绝时把原因留在框内
   * （与自己/最后一名管理员相关的拒绝都靠这条文案说明）。
   */
  const openRoleDialog = (user: UserResponse, role: string) => {
    if (roleUpdating !== null || role === (user.role || 'USER')) return;
    setRoleError('');
    setRoleTarget({ user, role });
  };

  const closeRoleDialog = () => {
    if (roleUpdating !== null) return;
    setRoleTarget(null);
    setRoleError('');
  };

  const submitRoleChange = async () => {
    if (!roleTarget || roleUpdating !== null) return;
    setRoleUpdating(roleTarget.user.id);
    setRoleError('');
    try {
      const res = await apiClient.updateUserRole(roleTarget.user.id, roleTarget.role);
      if (res.success) {
        const { user, role } = roleTarget;
        mutate(prev => ({
          ...prev,
          users: prev.users.map(u => u.id === user.id ? { ...u, role } : u),
        }));
        showSuccess(`已将 ${user.name} 的角色更改为 ${role}`);
        setRoleTarget(null);
      } else {
        setRoleError(res.message || '操作失败');
      }
    } catch {
      setRoleError('操作失败');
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
   * 长度、两次确认和提交都看原始输入：注册和登录提交的也是未去掉首尾空白的口令，
   * 这里先 trim 再存会让带空白的口令变成另一套密码。
   * 前端只做"早失败"，真正的边界仍由后端把关（两边都写，是为了别让用户提交后才看到 400）。
   * 后端成功后会把该用户的 `tokenVersion + 1` —— 重置密码必须同时撤销已签发的会话，
   * 否则被重置的人拿着旧 token 还能继续用 24 小时。
   */
  const submitResetPassword = async () => {
    if (!resetTarget) return;
    if (newPassword.length < PASSWORD_MIN_CHARS || newPassword.length > PASSWORD_MAX_CHARS) {
      setResetError('新密码长度需在 12-72 位之间');
      return;
    }
    if (passwordExceedsBcryptLimit(newPassword)) {
      setResetError('密码按 UTF-8 计不能超过 72 字节');
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetError('两次输入的密码不一致');
      return;
    }
    setResetting(true);
    setResetError('');
    try {
      const res = await apiClient.resetUserPassword(resetTarget.id, newPassword);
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
      onChange={e => openRoleDialog(user, e.target.value)}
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

  const emptyCopy = debouncedSearch
    ? `没有匹配「${debouncedSearch}」的${pendingOnly ? '待审核' : ''}用户`
    : pendingOnly ? '没有待审核用户' : '暂无注册用户';

  const renderActions = (user: UserResponse) => (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {roleSelect(user)}
      <button type="button" onClick={() => openResetDialog(user)} className="admin-btn-ghost cursor-pointer text-xs">重置密码</button>
      <button
        type="button"
        onClick={() => toggleStatus(user)}
        disabled={statusUpdating === user.id}
        className="admin-btn-ghost cursor-pointer text-xs disabled:cursor-default disabled:opacity-50">
        {user.enabled ? '禁用' : '启用'}
      </button>
    </div>
  );

  return (
    <div>
      {error && <AdminBanner tone="err" onClose={() => setError('')}>{error}</AdminBanner>}
      {successMsg && <AdminBanner tone="ok">{successMsg}</AdminBanner>}

      <AdminPageHead
        eyebrow="用户"
        title="用户管理"
        count={totalElements}
        meta="审核启用、变更角色、重置密码。搜索在服务端。"
        actions={pendingError ? (
          <button type="button" onClick={reloadPending} className="admin-btn-ghost cursor-pointer text-sm" title={pendingError}>
            待审核数获取失败 · 重试
          </button>
        ) : null}
      />

      <div className="admin-paper">
        <div className="admin-metrics" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }} aria-label="用户筛选">
          <button type="button" className="admin-metric cursor-pointer" aria-pressed={!pendingOnly} onClick={() => { setPendingOnly(false); setPage(0); }}>
            <span className="admin-metric-ico" aria-hidden><Users size={18} /></span>
            <span className="admin-metric-copy">
              <span className="admin-metric-k">全部用户</span>
              <span className="admin-metric-v">{pendingOnly ? '—' : totalElements}</span>
              <span className="admin-metric-d is-muted">{pendingOnly ? '已切到待审核' : '当前结果'}</span>
            </span>
          </button>
          <button type="button" className="admin-metric cursor-pointer" aria-pressed={pendingOnly} onClick={() => { setPendingOnly(true); setPage(0); }}>
            <span className="admin-metric-ico" aria-hidden><Clock size={18} /></span>
            <span className="admin-metric-copy">
              <span className="admin-metric-k">待审核</span>
              <span className="admin-metric-v">{pendingData ? pendingCount : '—'}</span>
              <span className="admin-metric-d is-muted">{pendingError ? '计数失败' : '服务端按启用状态过滤'}</span>
            </span>
          </button>
        </div>

        <div className="admin-toolbar" role="toolbar" aria-label="用户工具条">
          <div className="admin-search">
            <MagnifyingGlass size={16} />
            <input
              className="search"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              maxLength={USER_SEARCH_MAX_LENGTH}
              placeholder="搜索姓名、邮箱、公司..."
              aria-label="搜索用户"
            />
          </div>
          <span className="flex-1" />
          <AdminViewSeg view={view} narrow={narrow} onChange={setView} />
        </div>

        {pendingOnly && (
          <p className="px-3 py-2 text-caption" style={{ color: 'var(--muted)' }}>
            正在只看待审核（服务端按启用状态过滤，不限当前页）。当前结果共 {totalElements} 位，全部待审核 {pendingCount} 位。
          </p>
        )}

        {/* 加载态只遮列表区：整页换成骨架屏会把搜索框一起卸载。 */}
        {loading ? <ListLoading rows={5} /> : users.length === 0 ? (
          <AdminEmpty icon={<Users size={20} />} title={emptyCopy} />
        ) : showTable ? (
          <div className="admin-list-table">
            <table>
              <thead>
                <tr>
                  {['姓名', '邮箱', '公司', '国家', '状态', '注册时间', '操作'].map(h => (
                    <th key={h} className={h === '操作' ? 'text-end' : undefined}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {users.map(user => (
                  <tr key={user.id}>
                    <td><span className="block truncate font-semibold">{user.name}</span></td>
                    <td>{user.email}</td>
                    <td>{user.company || '-'}</td>
                    <td>{user.country || '-'}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => toggleStatus(user)}
                        disabled={statusUpdating === user.id}
                        className="cursor-pointer disabled:cursor-default disabled:opacity-50">
                        <AdminPill tone={user.enabled ? 'on' : 'draft'}>{user.enabled ? '已启用' : '待审核'}</AdminPill>
                      </button>
                    </td>
                    <td style={adminTextMuted}>{user.createdAt ? new Date(user.createdAt).toLocaleDateString('zh-CN') : '-'}</td>
                    <td>{renderActions(user)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-cards">
            {users.map(user => (
              <article key={user.id} className="admin-list-card">
                <div className="min-w-0">
                  <span className="block truncate font-semibold">{user.name}</span>
                  <span className="mt-1 block truncate text-body-sm" style={adminTextMuted}>{user.email}</span>
                  <span className="mt-1 block truncate text-body-sm" style={adminTextSecondary}>
                    {user.company || '-'} · {user.country || '-'} · {user.createdAt ? new Date(user.createdAt).toLocaleDateString('zh-CN') : '-'}
                  </span>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <button
                    type="button"
                    onClick={() => toggleStatus(user)}
                    disabled={statusUpdating === user.id}
                    className="cursor-pointer disabled:cursor-default disabled:opacity-50">
                    <AdminPill tone={user.enabled ? 'on' : 'draft'}>{user.enabled ? '已启用' : '待审核'}</AdminPill>
                  </button>
                  {renderActions(user)}
                </div>
              </article>
            ))}
          </div>
        )}

        <AdminPager page={page} totalPages={totalPages} totalElements={totalElements} pageSize={20} onPage={setPage} />
      </div>

      <AdminDialog
        open={roleTarget !== null}
        title="变更用户角色"
        busy={roleUpdating !== null}
        error={roleError}
        onClose={closeRoleDialog}
        footer={
          <>
            <button
              type="button"
              onClick={closeRoleDialog}
              disabled={roleUpdating !== null}
              className="admin-btn-ghost cursor-pointer text-sm disabled:cursor-default disabled:opacity-50">
              取消
            </button>
            <button
              type="button"
              onClick={submitRoleChange}
              disabled={roleUpdating !== null}
              className="admin-btn-primary cursor-pointer text-sm disabled:cursor-default disabled:opacity-50">
              {roleUpdating !== null ? '变更中...' : '确认变更'}
            </button>
          </>
        }>
        <p className="text-sm" style={adminTextSecondary}>
          将 <span className="font-medium" style={adminText}>{roleTarget?.user.name}</span> 的角色从
          <span className="font-medium" style={adminText}>{roleTarget?.user.role || 'USER'}</span> 改为
          <span className="font-medium" style={adminText}>{roleTarget?.role}</span>。ADMIN 可进入后台；服务端会拒绝拆掉最后一名管理员。
        </p>
      </AdminDialog>

      {/* 重置密码弹窗（OP-18）。管理员代重置是采购商忘记密码/账号被锁时的**人工兜底**：
          自助重置（邮件验证码）需要引入邮件服务与可发信域名，属业务决策，暂不做。 */}
      <AdminDialog
        open={resetTarget !== null}
        title="重置密码"
        busy={resetting}
        error={resetError}
        onClose={closeResetDialog}
        footer={
          <>
            <button
              type="button"
              onClick={closeResetDialog}
              disabled={resetting}
              className="admin-btn-ghost cursor-pointer text-sm disabled:cursor-default disabled:opacity-50">
              取消
            </button>
            <button
              type="button"
              onClick={submitResetPassword}
              disabled={resetting}
              className="admin-btn-primary cursor-pointer text-sm disabled:cursor-default disabled:opacity-50">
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
              className="admin-input text-sm"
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
              className="admin-input text-sm"
            />
          </div>
        </div>
      </AdminDialog>
    </div>
  );
}
