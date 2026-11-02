/**
 * JSON-LD 结构化数据组件
 * 用于在页面中注入 Schema.org 结构化数据，提升搜索引擎理解和展示效果。
 *
 * 脚本正文一律经 `serializeJsonLd`：页面不要自己 `JSON.stringify` 再塞进
 * `<script type="application/ld+json">`，否则正文里的 `</script>` 会把元素提前闭合。
 */

import { serializeJsonLd } from '@/lib/jsonld';

/** 唯一的 JSON-LD script 出口。新页面把数据传进来，不要再内联 script。 */
export function JsonLdScript({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}

interface BaseJsonLdProps {
  /** 覆盖默认的 @context */
  context?: string;
}

// ===== Organization =====
interface OrganizationJsonLdProps extends BaseJsonLdProps {
  type: 'Organization';
  name: string;
  url: string;
  logo?: string;
  description?: string;
  sameAs?: string[];
  contactPoint?: {
    telephone: string;
    contactType: string;
    email: string;
    availableLanguage?: string[];
  };
  address?: {
    streetAddress: string;
    addressLocality: string;
    addressRegion: string;
    addressCountry: string;
    postalCode?: string;
  };
}

// ===== Product =====
interface ProductJsonLdProps extends BaseJsonLdProps {
  type: 'Product';
  name: string;
  description: string;
  image?: string;
  sku?: string;
  brand?: { name: string };
  offers?: {
    price?: string;
    priceCurrency?: string;
    availability?: string;
    url?: string;
  };
}

// ===== BreadcrumbList =====
interface BreadcrumbJsonLdProps extends BaseJsonLdProps {
  type: 'BreadcrumbList';
  items: { name: string; url: string }[];
}

// ===== Article / News =====
interface ArticleJsonLdProps extends BaseJsonLdProps {
  type: 'Article';
  headline: string;
  description: string;
  image?: string;
  datePublished: string;
  dateModified?: string;
  author?: { name: string };
  publisher?: { name: string; logo?: string };
}

// ===== FAQ =====
interface FaqJsonLdProps extends BaseJsonLdProps {
  type: 'FAQPage';
  questions: { question: string; answer: string }[];
}

type JsonLdProps =
  | OrganizationJsonLdProps
  | ProductJsonLdProps
  | BreadcrumbJsonLdProps
  | ArticleJsonLdProps
  | FaqJsonLdProps;

export default function JsonLd(props: JsonLdProps) {
  let structuredData: Record<string, unknown>;

  switch (props.type) {
    case 'Organization': {
      structuredData = {
        '@type': 'Organization',
        name: props.name,
        url: props.url,
        ...(props.logo && { logo: props.logo }),
        ...(props.description && { description: props.description }),
        ...(props.sameAs && { sameAs: props.sameAs }),
        ...(props.contactPoint && {
          contactPoint: {
            '@type': 'ContactPoint',
            ...props.contactPoint,
          },
        }),
        ...(props.address && {
          address: {
            '@type': 'PostalAddress',
            ...props.address,
          },
        }),
      };
      break;
    }

    case 'Product': {
      structuredData = {
        '@type': 'Product',
        name: props.name,
        description: props.description,
        ...(props.image && { image: props.image }),
        ...(props.sku && { sku: props.sku }),
        ...(props.brand && {
          brand: { '@type': 'Brand', ...props.brand },
        }),
        ...(props.offers && {
          offers: {
            '@type': 'Offer',
            ...props.offers,
          },
        }),
      };
      break;
    }

    case 'BreadcrumbList': {
      structuredData = {
        '@type': 'BreadcrumbList',
        itemListElement: props.items.map((item, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: item.name,
          item: item.url,
        })),
      };
      break;
    }

    case 'Article': {
      structuredData = {
        '@type': 'Article',
        headline: props.headline,
        description: props.description,
        ...(props.image && { image: props.image }),
        datePublished: props.datePublished,
        ...(props.dateModified && { dateModified: props.dateModified }),
        ...(props.author && {
          author: { '@type': 'Person', ...props.author },
        }),
        ...(props.publisher && {
          publisher: {
            '@type': 'Organization',
            ...props.publisher,
          },
        }),
      };
      break;
    }

    case 'FAQPage': {
      structuredData = {
        '@type': 'FAQPage',
        mainEntity: props.questions.map((q) => ({
          '@type': 'Question',
          name: q.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: q.answer,
          },
        })),
      };
      break;
    }

    default:
      return null;
  }

  return (
    <JsonLdScript
      data={{
        '@context': props.context || 'https://schema.org',
        ...structuredData,
      }}
    />
  );
}
