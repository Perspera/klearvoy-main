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
 * 240px 的 Ink 侧栏（样卡 v4）。导航仍是现有的「内容 / 系统」，不按样卡英文项删减。
 * 不再悬停展开/收起：那会让壳看起来像一块单独的浮板。
 */
export default function AdminSidebar({ isOpen, onClose }: Props) {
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
        <p className="admin-brand">Klearvoy</p>
        <p className="admin-brand-sub">管理后台</p>
      </div>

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
                      className={`admin-nav-link rounded-2xl${isActive ? ' admin-nav-current' : ''}`}>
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
        <Link href="/">返回网站</Link>
      </div>
    </aside>
  );
}
