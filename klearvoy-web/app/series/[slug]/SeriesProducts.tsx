'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import type { ProductResponse } from '@/lib/api';
import { productDisplayName } from '@/lib/catalog';
import ProductCard from '@/components/products/ProductCard';

/**
 * 系列落地页的产品网格（客户端层）。
 *
 * 为什么需要这一层而不是在服务端页面里直接渲染 `ProductCard`：卡片上的「定制」要跳转
 * 联系页并把产品名与编码预填进正文，这需要 `useRouter`；`ProductCard` 自己不管导航，
 * 只接受一个 `onCustomize` 回调。回调里的口径与 `/products` 页的 `handleCustomize`
 * **必须一致**（同样显式带 `type=custom`，同样用 `products.customizeMessage` 拼正文），
 * 否则同一个产品从列表页点"定制"和从系列页点"定制"，落到联系页的结果会不一样。
 *
 * 网格版式与 `/products` 相同（单列 → lg 双列）：卡片本身是"图 + 文字"横排，
 * md（768px）下每卡只有约 330px 会被挤成一团。
 */
export default function SeriesProducts({
  products,
  lang,
}: {
  products: ProductResponse[];
  lang: string;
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
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {products.map((product) => (
        <ProductCard
          key={product.id}
          product={product}
          lang={lang}
          onCustomize={handleCustomize}
        />
      ))}
    </div>
  );
}
