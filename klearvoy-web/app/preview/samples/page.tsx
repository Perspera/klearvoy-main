import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ArticleFrame from '@/components/content/ArticleFrame';

export const metadata: Metadata = {
  title: '版式预览样例',
  robots: { index: false, follow: false },
};

/**
 * 案例 / 新闻正文的版式预览。
 *
 * 公开列表是空的，详情页打不开真实文章。这里只用本地图和标明「预览样例」的句子，
 * 方便看版式。生产环境直接 404，不把样例当成客户项目发出去。
 */
export default function ArticlePreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();

  return (
    <div className="bg-[var(--surface)]">
      <p
        role="note"
        className="border-b border-[var(--border)] bg-[var(--accent-soft)] px-6 py-4 text-center text-body-sm text-ink"
      >
        版式预览样例。不是已发布的案例或新闻，也不代表任何客户项目。
      </p>
      <div id="preview-case">
      <ArticleFrame
        breadcrumbLabel="面包屑"
        crumbs={[
          { href: '/', label: '首页' },
          { href: '/cases', label: '成功案例' },
          { label: '预览样例 · 办公空间' },
        ]}
        badge="办公空间"
        dateLabel="2026年11月26日"
        dateTime="2026-11-26"
        title="预览样例 · 案例正文"
        image={{ src: '/assets/images/hero/home-banner-bg.png', alt: '预览样例配图，不是项目照片' }}
        body={'这一段是版式预览用的样例正文，用来看字号、行长和配图镜框。\n\n公开案例列表目前是空的，所以这里不使用任何客户项目名称或摄影。'}
        relatedTitle="继续浏览"
        related={[
          { href: '/products', label: '浏览产品' },
          { href: '/contact', label: '联系我们' },
        ]}
        back={{ href: '/cases', label: '返回案例列表' }}
        primary={{ href: '/contact?type=project&subject=preview&message=preview', label: '咨询类似项目' }}
      />
      </div>
      <div id="preview-news">
      <ArticleFrame
        breadcrumbLabel="面包屑"
        crumbs={[
          { href: '/', label: '首页' },
          { href: '/news', label: '新闻动态' },
          { label: '预览样例 · 无配图' },
        ]}
        badge="公司新闻"
        dateLabel="2026年11月26日"
        dateTime="2026-11-26"
        title="预览样例 · 新闻正文"
        lede="这一句是摘要，和下面的正文不是同一段。"
        body="没有配图时不放占位照片。找不到文章时显示暂无，不放占位图，也不在这里编一篇假新闻。"
        relatedTitle="相关动态"
        related={[{ href: '/news', label: '预览样例 · 返回新闻列表' }]}
        back={{ href: '/news', label: '返回新闻列表' }}
        primary={{ href: '/contact?type=project&subject=preview&message=preview', label: '咨询详情' }}
      />
      </div>
    </div>
  );
}
