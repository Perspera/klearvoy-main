'use client';

import type { ReactNode } from 'react';
import LanguageSwitcher from '@/components/LanguageSwitcher';

interface TradeAuthShellProps {
  /** 左栏眉题，同时作为品牌区的可访问名。 */
  eyebrow: string;
  /** 右栏标题。 */
  title: string;
  /** 右栏标题下的一句说明。 */
  description: string;
  /** 左栏品牌名下面的说明。 */
  subtitle: string;
  /** 注册表单比一屏高，内容从顶部排，避免被垂直居中裁切。 */
  align?: 'center' | 'start';
  children: ReactNode;
}

/**
 * 采购商登录 / 注册共用的浅色工作台分栏。
 * 左栏浅青雾面，右栏白底表单。文案由调用方传入，不在这里写后台用语。
 */
export default function TradeAuthShell({
  eyebrow,
  title,
  description,
  subtitle,
  align = 'center',
  children,
}: TradeAuthShellProps) {
  return (
    <div className="trade-login">
      <section className="trade-login-brand" aria-label={eyebrow}>
        <div className="trade-login-brand-inner">
          <div className="trade-login-mark" aria-hidden="true" />
          <p className="eyebrow">{eyebrow}</p>
          <h1>KLEARVOY</h1>
          <p>{subtitle}</p>
        </div>
      </section>
      <section className={`trade-login-pane${align === 'start' ? ' is-start' : ''}`}>
        <div className="trade-login-lang">
          <LanguageSwitcher variant="light" />
        </div>
        <h2>{title}</h2>
        <p className="sub">{description}</p>
        {children}
      </section>
    </div>
  );
}
