'use client';

import { useEffect, useState } from 'react';
import { apiClient, type ApiResponse } from '@/lib/api';
import { translationEntry } from '@/lib/translations';

/**
 * 产品表单的 6 个下拉选项（系列 / 材质 / 安装方式 / 类目 / 风格 / 表面处理）。
 *
 * ## 为什么单独一个 hook
 *
 * 这 6 个选项是**同一件事的 6 个实例**：都是"进页面拉一次字典、转成下拉能用的形状"。
 * 原先它们以 6 个 `useState` + 一个 60 行的 `useEffect` 摊在 `ProductForm` 里，与
 * 表单本身的字段/校验/变体逻辑混在一处——结果是"加一个字典"要同时改三处（状态、effect、
 * 渲染），而漏改任何一处都不报错，只是那个下拉永远是空的。
 *
 * ## 与旧实现的差异：失败不再静默
 *
 * 旧代码每个请求都是 `.catch(err => console.error(...))`：接口挂了，运营看到的是一个
 * 空下拉框，控制台里那行日志没人会去看——他会以为"这个字典本来就没有数据"。
 * 现在失败的字典名会被收集起来，由调用方显示出来（`optionsError`）。
 *
 * ## 为什么返回 `defaultSeriesId` 而不是自己改表单
 *
 * 新建产品时需要一个非 0 的 `seriesId`（后端要求系列必填），旧实现在系列列表回来后
 * 直接 `setFormData`。本 hook 不持有表单状态，所以只把"建议的默认系列"交回去，
 * 由表单决定要不要用——只在新建时采用。编辑态（包括没有结构系列的产品）不填默认值。
 */

/** 下拉选项的统一形状：`value` 是提交用的 id 或 code，`label` 是显示名。 */
export interface ProductFormOptionSets {
  seriesOptions: { id: number; name: string }[];
  materialOptions: { code: string; name: string }[];
  installOptions: { code: string; name: string }[];
  categoryOptions: { id: number; label: string }[];
  styleOptions: { id: number; label: string }[];
  finishOptions: { code: string; label: string }[];
}

const EMPTY_OPTIONS: ProductFormOptionSets = {
  seriesOptions: [],
  materialOptions: [],
  installOptions: [],
  categoryOptions: [],
  styleOptions: [],
  finishOptions: [],
};

export interface ProductFormOptionsResult extends ProductFormOptionSets {
  /** 6 个字典全部有结论（成功或失败）之前为 true。 */
  loadingOptions: boolean;
  /**
   * 加载失败的字典名（中文，如 `材质`）；全部成功时为空串。
   * 非空时调用方**必须**显示出来——空下拉框看起来和"这个字典没数据"一模一样。
   */
  optionsError: string;
  /** 建议的默认系列 id（系列列表的第一条）；还没加载或列表为空时为 null。 */
  defaultSeriesId: number | null;
}

/**
 * `success:false` / `data` 为空一律当失败抛出去 —— 否则 `allSettled` 会把"接口报错"
 * 和"字典本来就是空的"当成同一件事，而这两件事对运营的含义完全不同。
 */
function unwrap<T>(res: ApiResponse<T[]>): T[] {
  if (!res.success || !res.data) throw new Error(res.message || '接口未返回数据');
  return res.data;
}

/**
 * 每个 loader 返回 `Partial<ProductFormOptionSets>`：**同一个类型**，于是 6 个请求可以
 * 一起交给 `Promise.allSettled` 而不用为它们各写一个分支。
 *
 * 系列 / 类目 / 风格 / 表面处理走 **admin list**（KV-06）：公开 `GET` 会剥掉未校对译文，
 * 在翻译页撤销 zh 校对后，下拉标签会退回 slug/编码，而列表筛选仍显示草稿中文名。
 * 材质与安装方式另有遗留 `name` 列，公开读仍带可用名称，维持原调用。
 */
type Loader = { label: string; load: () => Promise<Partial<ProductFormOptionSets>> };

const LOADERS: Loader[] = [
  {
    label: '系列',
    load: async () => {
      const rows = unwrap(await apiClient.getSeriesAdmin());
      // 系列名已迁到翻译表：下拉标签按数据口径取中文名（缺则回退 slug）。
      return { seriesOptions: rows.map((s) => ({ id: s.id, name: translationEntry(s.translations, 'zh')?.name || s.slug })) };
    },
  },
  {
    label: '材质',
    load: async () => ({ materialOptions: unwrap(await apiClient.getMaterials()) }),
  },
  {
    label: '安装方式',
    load: async () => ({ installOptions: unwrap(await apiClient.getInstallationMethods()) }),
  },
  {
    label: '类目',
    load: async () => {
      const rows = unwrap(await apiClient.getProductCategoriesAdmin());
      return { categoryOptions: rows.map((c) => ({ id: c.id, label: translationEntry(c.translations, 'zh')?.name || c.code })) };
    },
  },
  {
    label: '风格',
    load: async () => {
      const rows = unwrap(await apiClient.getProductStylesAdmin());
      return { styleOptions: rows.map((s) => ({ id: s.id, label: translationEntry(s.translations, 'zh')?.name || s.code })) };
    },
  },
  {
    label: '表面处理',
    load: async () => {
      const rows = unwrap(await apiClient.getSurfaceFinishesAdmin());
      return { finishOptions: rows.map((f) => ({ code: f.code, label: translationEntry(f.translations, 'zh')?.name || f.code })) };
    },
  },
];

export function useProductFormOptions(): ProductFormOptionsResult {
  const [options, setOptions] = useState<ProductFormOptionSets>(EMPTY_OPTIONS);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [failedLabels, setFailedLabels] = useState<string[]>([]);
  const [defaultSeriesId, setDefaultSeriesId] = useState<number | null>(null);

  useEffect(() => {
    // 组件在请求飞行中卸载时不再 setState（React 18 起不再报警，但留着是纯浪费）。
    let cancelled = false;

    Promise.allSettled(LOADERS.map((loader) => loader.load())).then((results) => {
      if (cancelled) return;
      const merged: ProductFormOptionSets = { ...EMPTY_OPTIONS };
      const failed: string[] = [];
      results.forEach((result, index) => {
        const loader = LOADERS[index]!;
        if (result.status === 'fulfilled') {
          Object.assign(merged, result.value);
        } else {
          failed.push(loader.label);
          console.error(`[product-form] 加载${loader.label}选项失败：`, result.reason);
        }
      });
      setOptions(merged);
      setFailedLabels(failed);
      setDefaultSeriesId(merged.seriesOptions[0]?.id ?? null);
      setLoadingOptions(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return {
    ...options,
    loadingOptions,
    optionsError: failedLabels.length > 0 ? `${failedLabels.join('、')}（${failedLabels.length} 个）` : '',
    defaultSeriesId,
  };
}
