'use client';

import { useTranslation } from 'react-i18next';

// OP-39：隐私政策此前不存在——Footer 的 privacyPolicy 是死 <span>、注册页 privacyNotice
// 不可点，而站点收集邮箱（联系表单/下载线索/注册）且受众覆盖 8 个 GDPR 相关语言市场。
// 正文本地化：en/zh 为首译，其余 8 种语言（ar/es/he/pl/pt/ru/sr/uk）已在各自 locale 文件
// 补齐 privacy.* 全 17 个节点（2026-10 实测 10/10 完整），不再依赖 fallbackLng 回退英文。
// 上线前仍建议法务复核正文（业务决策，非工程项）。
export default function PrivacyClient() {
  const { t } = useTranslation();

  const sections = [
    { title: t('privacy.collectionTitle'), body: t('privacy.collectionBody') },
    { title: t('privacy.useTitle'), body: t('privacy.useBody') },
    { title: t('privacy.cookiesTitle'), body: t('privacy.cookiesBody') },
    { title: t('privacy.shareTitle'), body: t('privacy.shareBody') },
    { title: t('privacy.retentionTitle'), body: t('privacy.retentionBody') },
    { title: t('privacy.rightsTitle'), body: t('privacy.rightsBody') },
    { title: t('privacy.contactTitle'), body: t('privacy.contactBody') },
  ];

  return (
    <div className="min-h-dvh bg-[var(--surface)]">
      {/* 顶部让位由 ClientLayout 的 <main> 统一负责（本页无深色 hero，导航栏是实底 fixed），
          这里只留底部内边距，否则会叠出两倍空隙。 */}
      <div className="mx-auto max-w-3xl px-6 pb-20 lg:pb-28">
        <span aria-hidden="true" className="mb-4 block h-[3px] w-9 rounded-full bg-accent" />
        <p className="mb-4 text-caption font-medium uppercase tracking-[0.25em] text-zinc-500">
          Klearvoy
        </p>
        <h1 className="text-h1 text-ink">
          {t('privacy.title')}
        </h1>
        <p className="mt-3 text-body-sm text-zinc-500">{t('privacy.updated')}</p>

        <div className="mt-10 rounded-2xl border border-[var(--border-soft)] bg-white p-8 md:p-10">
          <p className="leading-relaxed text-zinc-600">{t('privacy.intro')}</p>
          <div className="mt-10 space-y-10">
            {sections.map((s) => (
              <section key={s.title}>
                <h2 className="mb-3 text-h4 text-ink">{s.title}</h2>
                <p className="leading-relaxed text-zinc-600">{s.body}</p>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
