'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import type { ProductResponse } from '@/lib/api';
import { productDisplayName } from '@/lib/catalog';
import Pagination from '@/components/list/Pagination';
import ProductCard, { productCardGridClassName } from '@/components/products/ProductCard';
import { seriesPageHref } from '@/lib/series-products';

/**
 * 系列落地页的产品网格（客户端层）。
 *
 * 为什么需要这一层而不是在服务端页面里直接渲染 `ProductCard`：卡片上的「定制」要跳转
 * 联系页并把产品名与编码预填进正文，这需要 `useRouter`；`ProductCard` 自己不管导航，
 * 只接受一个 `onCustomize` 回调。回调里的口径与 `/products` 页的 `handleCustomize`
 * **必须一致**（同样显式带 `type=custom`，同样用 `products.customizeMessage` 拼正文），
 * 否则同一个产品从列表页点"定制"和从系列页点"定制"，落到联系页的结果会不一样。
 *
 * 网格与 `/products`、详情页相关推荐相同：竖卡，手机 1 列、窄屏 2 列、桌面 3 列。
 * 翻页与产品列表共用同一条分页（文案键也相同），链接回到本系列的 URL 键。
 */
export default function SeriesProducts({
  products,
  lang,
  page,
  totalPages,
  seriesKey,
}: {
  products: ProductResponse[];
  lang: string;
  /** 当前页（1 起）。 */
  page: number;
  totalPages: number;
  /** 系列 URL 键（slug 优先）。分页链接用它，不用地址栏里可能是旧中文名的那段。 */
  seriesKey: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const handleCustomize = useCallback(
    (product: ProductResponse) => {
      const name = productDisplayName(product, lang);
      // type=custom 显式声明预填类型，别退回"嗅探文案语言"（见 app/products/ProductsClient.tsx 的注释）。
      router.push(
        `/contact?type=custom&subject=${encodeURIComponent(t('contact.subjects.custom'))}&message=${encodeURIComponent(
          t('products.customizeMessage', { name, code: product.companyCode })
        )}`
      );
    },
    [lang, router, t]
  );

  return (
    <>
      <div className={productCardGridClassName}>
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            lang={lang}
            onCustomize={handleCustomize}
          />
        ))}
      </div>
      {/* 只有一页时组件自己不渲染。文案与产品列表相同（各语言都是同一组「上一页 / 第 n 页」）。 */}
      <Pagination
        page={page}
        totalPages={totalPages}
        namespace="products"
        hrefFor={(target) => seriesPageHref(seriesKey, target)}
      />
    </>
  );
}
