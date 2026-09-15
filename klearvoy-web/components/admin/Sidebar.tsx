'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';

const menuItems = [
  { label: '仪表盘', href: '/admin',
    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg> },
  { label: '产品管理', href: '/admin/products',
    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg> },
  { label: '联系表单', href: '/admin/contacts', hasBadge: true,
    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg> },
  { label: '用户管理', href: '/admin/users',
    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg> },
  { label: '字典管理', href: '/admin/dict',
    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" /></svg> },
  { label: '系统设置', href: '/admin/settings',
    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg> },
  { label: '操作日志', href: '/admin/logs',
    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg> },
  { label: '案例管理', href: '/admin/cases',
    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg> },
  { label: '新闻管理', href: '/admin/news',
    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg> },
  { label: '文件库', href: '/admin/files',
    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg> },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export default function AdminSidebar({ isOpen, onClose }: Props) {
  const pathname = usePathname();
  const { user } = useAuth();
  const [hovering, setHovering] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    const fetchCount = async () => {
      try {
        const { apiClient } = await import('@/lib/api');
        const res = await apiClient.getContacts(0, 1);
        if (res.success && res.data) {
          const d = res.data as { totalElements?: number };
          const total = d.totalElements ?? 0;
          if (total > 0) {
            const r2 = await apiClient.getContacts(0, Math.min(total, 200));
            if (r2.success && r2.data) {
              const content = (r2.data as { content?: { status?: string }[] }).content ?? [];
              setPendingCount(content.filter((c) => c.status === 'PENDING').length);
            }
          }
        }
      } catch {}
    };
    fetchCount();
  }, []);

  const expanded = isOpen || hovering;

  const sidebar = (
    <aside
      className="flex flex-col h-full transition-all duration-300 ease-out shrink-0"
      style={{
        width: expanded ? '240px' : '64px',
        background: 'var(--admin-bg-card)',
        // 逻辑属性：RTL 下侧栏在右侧，分隔线须落在"内联方向末端"而不是物理右边
        borderInlineEnd: '1px solid var(--admin-border)',
      }}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}>

      {/* Logo */}
      <div className={`flex items-center gap-3 ${expanded ? 'px-5 py-5' : 'px-4 py-5 justify-center'}`}>
        <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
          style={{ background: '#1e1b18' }}>
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
        </div>
        {expanded && (
          <div className="overflow-hidden whitespace-nowrap">
            <p className="text-sm font-bold leading-tight" style={{ color: 'var(--admin-text)' }}>KLEARVOY</p>
            <p className="text-[10px] tracking-widest uppercase" style={{ color: 'var(--admin-text-muted)' }}>Console</p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className={`flex-1 ${expanded ? 'px-3 py-2' : 'px-2 py-2'}`}>
        {expanded && <p className="px-3 mb-2 text-[10px] font-medium uppercase tracking-widest" style={{ color: 'var(--admin-text-muted)' }}>Menu</p>}
        <ul className="space-y-1">
          {menuItems.map((item) => {
            const isActive = pathname === item.href || (item.href !== '/admin' && pathname.startsWith(item.href));
            return (
              <li key={item.href}>
                <Link href={item.href} onClick={onClose}
                  className={`flex items-center gap-3 text-sm rounded-xl transition-all duration-200 ${expanded ? 'px-3 py-2.5' : 'px-2 py-2.5 justify-center'}`}
                  style={isActive
                    ? { background: 'var(--admin-bg-hover)', color: 'var(--admin-blue)', fontWeight: 500 }
                    : { color: 'var(--admin-text-secondary)' }}>
                  <span>{item.icon}</span>
                  {expanded && <span>{item.label}</span>}
                  {expanded && (item as { hasBadge?: boolean }).hasBadge && pendingCount > 0 && (
                    <span className="ms-auto px-1.5 py-0.5 text-[10px] font-bold rounded-full" style={{ background: '#ef4444', color: '#fff' }}>{pendingCount}</span>
                  )}
                  {!expanded && (item as { hasBadge?: boolean }).hasBadge && pendingCount > 0 && (
                    <span className="absolute top-1 end-1 w-2 h-2 rounded-full" style={{ background: '#ef4444' }} />
                  )}
                  {isActive && !expanded && <span className="absolute w-1 h-1 rounded-full" style={{ background: 'var(--admin-blue)' }} />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* User footer */}
      <div className={`${expanded ? 'p-3' : 'p-1.5'}`} style={{ borderTop: '1px solid var(--admin-border)' }}>
        <div className={`flex items-center gap-3 rounded-xl ${expanded ? 'px-3 py-2.5' : 'p-1.5 justify-center'}`}>
          <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
            style={{ background: 'var(--admin-bg-hover)', color: 'var(--admin-text)' }}>
            {(user?.name || 'A')[0].toUpperCase()}
          </div>
          {expanded && (
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate" style={{ color: 'var(--admin-text)' }}>{user?.name || '管理员'}</p>
              <p className="text-[11px] truncate" style={{ color: 'var(--admin-text-muted)' }}>{user?.email}</p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );

  return sidebar;
}
