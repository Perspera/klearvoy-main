'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { Archive, Bolt, Clock, Cube, Database, DocumentDuplicate, Envelope, Folder, Home, Users } from '@/components/icons';

const menuItems = [
  { label: '仪表盘', href: '/admin',
    icon: <Home size={20} /> },
  { label: '产品管理', href: '/admin/products',
    icon: <Cube size={20} /> },
  { label: '联系表单', href: '/admin/contacts', hasBadge: true,
    icon: <Envelope size={20} /> },
  { label: '用户管理', href: '/admin/users',
    icon: <Users size={20} /> },
  { label: '字典管理', href: '/admin/dict',
    icon: <Database size={20} /> },
  { label: '系统设置', href: '/admin/settings',
    icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg> },
  { label: '操作日志', href: '/admin/logs',
    icon: <Clock size={20} /> },
  { label: '案例管理', href: '/admin/cases',
    icon: <Archive size={20} /> },
  { label: '新闻管理', href: '/admin/news',
    icon: <DocumentDuplicate size={20} /> },
  { label: '文件库', href: '/admin/files',
    icon: <Folder size={20} /> },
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
        <div className="w-9 h-9 rounded-2xl flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
          style={{ background: '#1e1b18' }}>
          <Bolt size={16} />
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
                  className={`flex items-center gap-3 text-sm rounded-2xl transition-all duration-200 ${expanded ? 'px-3 py-2.5' : 'px-2 py-2.5 justify-center'}`}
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
        <div className={`flex items-center gap-3 rounded-2xl ${expanded ? 'px-3 py-2.5' : 'p-1.5 justify-center'}`}>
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
