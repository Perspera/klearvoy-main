'use client';

import { useState, useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Archive, Clock, Cube, Database, DocumentDuplicate, Envelope, Folder, Gear, Globe, Home, Users } from '@/components/icons';

interface MenuItem {
  label: string;
  href: string;
  icon: ReactNode;
  hasBadge?: boolean;
}

/** 内容是日常运营入口；系统是账号、字典、配置和审计。 */
const menuGroups: { label: string; items: MenuItem[] }[] = [
  {
    label: '内容',
    items: [
      { label: '仪表盘', href: '/admin', icon: <Home size={18} /> },
      { label: '产品管理', href: '/admin/products', icon: <Cube size={18} /> },
      { label: '案例管理', href: '/admin/cases', icon: <Archive size={18} /> },
      { label: '新闻管理', href: '/admin/news', icon: <DocumentDuplicate size={18} /> },
      { label: '联系表单', href: '/admin/contacts', hasBadge: true, icon: <Envelope size={18} /> },
      { label: '翻译管理', href: '/admin/translations', icon: <Globe size={18} /> },
      { label: '文件库', href: '/admin/files', icon: <Folder size={18} /> },
    ],
  },
  {
    label: '系统',
    items: [
      { label: '用户管理', href: '/admin/users', icon: <Users size={18} /> },
      { label: '字典管理', href: '/admin/dict', icon: <Database size={18} /> },
      { label: '系统设置', href: '/admin/settings', icon: <Gear size={18} /> },
      { label: '操作日志', href: '/admin/logs', icon: <Clock size={18} /> },
    ],
  },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * 固定 200px 的浅色侧栏，和主区同一层壳。
 * 不再悬停展开/收起：那会让壳看起来像一块单独的浮板。
 */
export default function AdminSidebar({ isOpen, onClose }: Props) {
  const pathname = usePathname();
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

  return (
    <aside className="admin-sidebar" data-open={isOpen ? 'true' : 'false'}>
      <div className="px-3 pb-2 pt-4">
        <p className="font-display text-[11px] font-bold tracking-[0.2em]" style={{ color: 'var(--ink)' }}>KLEARVOY</p>
        <div className="my-2 h-0.5 w-5 rounded-full" style={{ background: 'var(--accent)' }} aria-hidden />
        <p className="text-caption" style={{ color: 'var(--muted)' }}>管理后台</p>
      </div>

      <nav aria-label="后台导航" className="flex-1 overflow-y-auto px-2.5 py-2">
        {menuGroups.map((group, groupIndex) => (
          <div key={group.label} className={groupIndex > 0 ? 'mt-3' : undefined}>
            <p className="mb-1 px-2.5 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em]" style={{ color: 'var(--muted)' }}>
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = pathname === item.href || (item.href !== '/admin' && pathname.startsWith(item.href));
                return (
                  <li key={item.href}>
                    <Link href={item.href} onClick={onClose}
                      aria-current={isActive ? 'page' : undefined}
                      className={`relative flex min-h-9 items-center gap-2 rounded-2xl px-2.5 text-body-sm transition-colors ${isActive ? 'admin-nav-current' : ''}`}
                      style={isActive ? undefined : { color: 'var(--slate)' }}>
                      <span>{item.icon}</span>
                      <span>{item.label}</span>
                      {item.hasBadge && pendingCount > 0 && (
                        <span className="ms-auto rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ background: 'var(--danger)', color: '#fff' }}>{pendingCount}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="px-3 py-3" style={{ borderTop: '1px solid var(--border-soft)' }}>
        <Link href="/" className="text-caption" style={{ color: 'var(--muted)' }}>返回网站</Link>
      </div>
    </aside>
  );
}
