'use client';

import { useState, useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Archive, Clock, Cube, Database, DocumentDuplicate, Envelope, Folder, Gear, Globe, Home, Users } from '@/components/icons';
import { SearchGlyph } from '@/components/admin/AdminCommandPalette';

interface MenuItem {
  label: string;
  href: string;
  icon: ReactNode;
  hasBadge?: boolean;
}

/** 样卡分组：内容 / 运营 / 系统。文案用短名，路由仍是现有页面。 */
const menuGroups: { label: string; items: MenuItem[] }[] = [
  {
    label: '内容',
    items: [
      { label: '总览', href: '/admin', icon: <Home size={16} /> },
      { label: '产品', href: '/admin/products', icon: <Cube size={16} /> },
      { label: '文件', href: '/admin/files', icon: <Folder size={16} /> },
      { label: '案例', href: '/admin/cases', icon: <Archive size={16} /> },
      { label: '新闻', href: '/admin/news', icon: <DocumentDuplicate size={16} /> },
    ],
  },
  {
    label: '运营',
    items: [
      { label: '联系', href: '/admin/contacts', hasBadge: true, icon: <Envelope size={16} /> },
      { label: '翻译', href: '/admin/translations', icon: <Globe size={16} /> },
      { label: '用户', href: '/admin/users', icon: <Users size={16} /> },
    ],
  },
  {
    label: '系统',
    items: [
      { label: '字典', href: '/admin/dict', icon: <Database size={16} /> },
      { label: '日志', href: '/admin/logs', icon: <Clock size={16} /> },
      { label: '设置', href: '/admin/settings', icon: <Gear size={16} /> },
    ],
  },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  userName?: string;
  roleLabel?: string;
  onLogout?: () => void;
  onOpenSearch?: () => void;
}

/**
 * 224px 的浅色侧栏（现代工作台样卡）。分组是内容 / 运营 / 系统。
 * 账号和退出在底部。不再悬停展开/收起。
 */
export default function AdminSidebar({ isOpen, onClose, userName, roleLabel, onLogout, onOpenSearch }: Props) {
  const pathname = usePathname();
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    const fetchCount = async () => {
      try {
        const { apiClient } = await import('@/lib/api');
        // 待处理数用状态子资源的 totalElements。先拉未过滤列表再在前端数，
        // 且 size 封顶 200，待处理超过 200 或不在前 200 条时会少计。
        const res = await apiClient.getContacts(0, 1, 'PENDING');
        if (res.success && res.data) {
          const d = res.data as { totalElements?: number };
          setPendingCount(d.totalElements ?? 0);
        }
      } catch {}
    };
    fetchCount();
    // KV-37：后台布局在路由间不重挂，只挂载时取一次会让待处理徽标永远停在旧数字。
    // 跟随 pathname 变化重取；联系页处理完记录后切到任何其它页都会刷新。
  }, [pathname]);

  return (
    <aside className="admin-sidebar" data-open={isOpen ? 'true' : 'false'}>
      <div className="admin-brand-block">
        <div className="admin-mark" aria-hidden="true" />
        <div>
          <p className="admin-brand">青砚</p>
          <p className="admin-brand-sub">Klearvoy 工作台</p>
        </div>
      </div>

      {onOpenSearch ? (
        <button type="button" className="admin-side-search" onClick={onOpenSearch}>
          <SearchGlyph />
          <span className="label">快速查找</span>
          <span className="admin-kbd">⌘K</span>
        </button>
      ) : null}

      <nav aria-label="后台导航" className="admin-nav">
        {menuGroups.map((group, groupIndex) => (
          <div key={group.label} className={groupIndex > 0 ? 'admin-nav-group' : undefined}>
            <p className="admin-side-label">{group.label}</p>
            <ul>
              {group.items.map((item) => {
                const isActive = pathname === item.href || (item.href !== '/admin' && pathname.startsWith(item.href));
                return (
                  <li key={item.href}>
                    <Link href={item.href} onClick={onClose}
                      aria-current={isActive ? 'page' : undefined}
                      className={`admin-nav-link${isActive ? ' admin-nav-current' : ''}`}>
                      <span className="admin-nav-ico">{item.icon}</span>
                      <span>{item.label}</span>
                      {item.hasBadge && pendingCount > 0 && (
                        <span className="admin-nav-badge">{pendingCount}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="admin-side-foot">
        <span className="admin-avatar" aria-hidden>{(userName?.[0] ?? 'A').toUpperCase()}</span>
        <div className="admin-side-who">
          <strong>{userName || '管理员'}</strong>
          <span>{roleLabel || '管理员'}</span>
        </div>
        {onLogout ? (
          <button type="button" onClick={onLogout}>退出</button>
        ) : null}
      </div>
    </aside>
  );
}
