'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient } from '@/lib/api';
import { translationEntry } from '@/lib/translations';

/** 样卡里的查找图标。必须是 SVG，不能用会落到「 p 」上的字形。 */
export function SearchGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <circle cx="6" cy="6" r="4.25" stroke="currentColor" strokeWidth="1.4" />
      <path d="M9.2 9.2L12 12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

const PAGES: { href: string; title: string; hint: string }[] = [
  { href: '/admin', title: '总览', hint: '工作台首页' },
  { href: '/admin/products', title: '产品', hint: '产品列表' },
  { href: '/admin/files', title: '文件', hint: '文件库' },
  { href: '/admin/cases', title: '案例', hint: '案例列表' },
  { href: '/admin/news', title: '新闻', hint: '新闻列表' },
  { href: '/admin/contacts', title: '联系', hint: '询盘与回复' },
  { href: '/admin/translations', title: '翻译', hint: '译文校对' },
  { href: '/admin/users', title: '用户', hint: '账号与角色' },
  { href: '/admin/dict', title: '字典', hint: '系列与分类' },
  { href: '/admin/logs', title: '日志', hint: '操作记录' },
  { href: '/admin/settings', title: '设置', hint: '系统设置' },
];

type Item = { key: string; group: string; title: string; hint: string; href: string };

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('input, textarea, select, [contenteditable="true"]');
}

export default function AdminCommandPalette({
  open,
  onOpen,
  onClose,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [remote, setRemote] = useState<Item[]>([]);
  const [active, setActive] = useState(0);

  const pages = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PAGES.filter(page => !q || page.title.toLowerCase().includes(q) || page.hint.toLowerCase().includes(q))
      .map(page => ({ key: page.href, group: '页面', title: page.title, hint: page.hint, href: page.href }));
  }, [query]);

  const items = useMemo(
    () => [...pages, ...(query.trim() ? remote : [])],
    [pages, remote, query],
  );

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const [products, contacts] = await Promise.allSettled([
        apiClient.getAdminProducts(0, 6, q),
        apiClient.getContacts(0, 6, undefined, q),
      ]);
      if (cancelled) return;
      const next: Item[] = [];
      if (products.status === 'fulfilled' && products.value.success) {
        for (const product of products.value.data?.content ?? []) {
          const name = translationEntry(product.translations, 'zh')?.name
            || translationEntry(product.translations, 'en')?.name
            || product.companyCode
            || '未命名产品';
          next.push({
            key: `product-${product.id}`,
            group: '产品',
            title: `${name}${product.companyCode ? ` · ${product.companyCode}` : ''}`,
            hint: product.status || '产品',
            href: `/admin/products?edit=${product.id}`,
          });
        }
      }
      if (contacts.status === 'fulfilled' && contacts.value.success) {
        for (const contact of contacts.value.data?.content ?? []) {
          next.push({
            key: `contact-${contact.id}`,
            group: '询盘',
            title: contact.company || contact.name || contact.email || '未命名询盘',
            hint: [contact.subject, contact.status === 'PENDING' ? '待处理' : contact.status === 'COMPLETED' ? '已完成' : '处理中'].filter(Boolean).join(' · '),
            href: `/admin/contacts?open=${contact.id}`,
          });
        }
      }
      setRemote(next);
      setActive(0);
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (open) onClose();
        else onOpen();
        return;
      }
      if (!open && event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !isTypingTarget(event.target)) {
        const field = document.querySelector<HTMLInputElement>('.admin-search input');
        if (!field) return;
        event.preventDefault();
        field.focus();
        return;
      }
      if (!open) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActive(index => Math.min(index + 1, Math.max(items.length - 1, 0)));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActive(index => Math.max(index - 1, 0));
      } else if (event.key === 'Enter') {
        const item = items[active];
        if (!item) return;
        event.preventDefault();
        onClose();
        router.push(item.href);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onOpen, onClose, router, items, active]);

  const go = (item: Item) => {
    onClose();
    router.push(item.href);
  };

  if (!open) return null;

  let lastGroup = '';
  return (
    <div className="admin-cmd-root" onClick={onClose}>
      <div
        className="admin-cmd"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={event => event.stopPropagation()}
      >
        <div className="admin-cmd-search">
          <SearchGlyph />
          <input
            ref={inputRef}
            id={titleId}
            autoFocus
            type="search"
            value={query}
            placeholder="搜索页面、产品或询盘…"
            aria-label="快速查找"
            autoComplete="off"
            onChange={event => setQuery(event.target.value)}
          />
          <span className="admin-kbd">Esc</span>
        </div>
        <div className="admin-cmd-results">
          {items.length === 0 ? <p className="admin-empty">没有匹配结果</p> : items.map((item, index) => {
            const label = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <div key={item.key}>
                {label ? <p className="admin-cmd-label">{label}</p> : null}
                <button
                  type="button"
                  className={`admin-cmd-item${index === active ? ' is-active' : ''}`}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => go(item)}
                >
                  <span className="min-w-0 flex-1">
                    <b>{item.title}</b>
                    <span>{item.hint}</span>
                  </span>
                  <span>{item.group}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
