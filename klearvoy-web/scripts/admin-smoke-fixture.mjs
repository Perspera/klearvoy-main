// @ts-check
/**
 * `admin-smoke.mjs` 打桩模式用的 fixture：按 URL 返回后台各接口的响应形状。
 *
 * 这个文件是**被类型检查的**——`tsconfig.json` 的 `include` 点名本文件，加上顶部
 * `@ts-check` 后它就进了 `tsc --noEmit`。于是 fixture 与前端取数类型一旦不符，
 * `npm run typecheck` / `npm run build` 在**构建期**就红，而不是等人工跑联调模式
 * 才发现"页面读的字段 fixture 里根本没有"（那正是它此前被当成伪守卫的原因：
 * fixture 手写在 `.mjs` 里，而 `include` 只收 `.ts/.tsx/.mts`，`tsc` 根本看不见）。
 *
 * 为什么整体挪出来、而不是就地给 `admin-smoke.mjs` 加 `@ts-check`：那个文件还有
 * 二十来处 puppeteer 驱动的隐式 `any` 与"可能为 null"（`page.$()`、`resp.status()` 等），
 * 与 fixture 无关；改它们等于顺手重构一个本机无 Chrome、只能靠 CI 跑的脚本。
 *
 * ⚠️ 断言目标是**前端实际消费的返回类型**（`lib/api.ts` 各方法的返回类型），
 * 不是"最严的实体类型"。有一处必须知道：`getCases` / `getNews` /
 * `getOperationLogs` 的返回类型就是 `PageResponse<unknown>`（见 `lib/api.ts`），
 * 页面消费处没有类型可用。前两条改用 `CaseProject` / `NewsArticle`
 * （`lib/cases.ts` / `lib/news.ts`，详情页也在用的收窄镜像）；日志那条只做
 * `Partial<Schemas['OperationLogResponse']>`——键与字段类型对得上、不强求必填，
 * 因为本地没有也不该在这里新造一份必填口径。
 *
 * ⚠️ 改 fixture 时若被类型挡住：先确认契约是不是真的变了
 * （`contract/openapi.json` → `npm run contract:gen`），**不要**改成 `any` 绕过。
 */

/**
 * 各接口的响应形状。全部走 `import(...)` 类型查询，不产生任何运行时 import
 * （`lib/api.ts` 有顶层副作用，但类型查询会被 `tsc` 完全擦除）。
 *
 * @typedef {import('../lib/api').ContactResponse} ContactResponse
 * @typedef {import('../lib/api').FileResponse} FileResponse
 * @typedef {import('../lib/api').UserResponse} UserResponse
 * @typedef {import('../lib/api').ProductResponse} ProductResponse
 * @typedef {import('../lib/api').DictItemResponse} DictItemResponse
 * @typedef {import('../lib/api').SettingsResponse} SettingsResponse
 * @typedef {import('../lib/api').TranslationProviders} TranslationProviders
 * @typedef {import('../lib/api').ProductCategoryItem} ProductCategoryItem
 * @typedef {import('../lib/api').ProductStyleItem} ProductStyleItem
 * @typedef {import('../lib/api').SurfaceFinishDictItem} SurfaceFinishDictItem
 * @typedef {import('../lib/cases').CaseProject} CaseProject
 * @typedef {import('../lib/news').NewsArticle} NewsArticle
 * @typedef {import('../lib/catalog').AdminSeriesItem} AdminSeriesItem
 * @typedef {import('../lib/contract').Schemas} Schemas
 */

/** 所有 fixture 共用的时间戳（页面对它唯一的期望是"是个字符串"）。 */
const NOW = '2026-09-01T10:00:00';

/**
 * 分页信封。
 *
 * 只给 `content` / `totalElements` / `totalPages`：后台各页实际只读这三个
 * （`app/admin/` 下各页的 `page.tsx` 全部只取 `.content` 与 `.totalPages`/`.totalElements`）。
 * 完整 `PageResponse<T>` 还有 `size`/`number`/`first`/`last`/`empty` 五个字段，它们与契约
 * 的一致性已由 `lib/api.ts#PaginationContractAnchor` 在编译期钉住，这里不必抄第二遍。
 *
 * @template T
 * @param {T[]} content
 * @returns {{ content: T[], totalElements: number, totalPages: number }}
 */
function paged(content) {
  return { content, totalElements: content.length * 3, totalPages: 3 };
}

/**
 * 按 URL 返回对应接口的响应 `data`。
 *
 * 列表项都带页码标记（P1/P2），用来断言"翻页后换了一批数据"。
 *
 * @param {string} url
 */
export function fixtureFor(url) {
  const page = Number(new URL(url).searchParams.get('page') || 0) + 1;
  /** @type {(name: string) => string} */
  const t = (name) => `P${page}-${name}`;

  if (url.includes('/api/contacts')) {
    /** @type {ContactResponse[]} */
    const rows = [{ id: 1, name: t('张三'), email: 'a@b.com', phone: '1', company: 'ACME', subject: '询价', message: 'm', status: 'PENDING', createdAt: NOW, updatedAt: NOW }];
    return paged(rows);
  }
  if (url.includes('/api/admin/cases')) {
    /** @type {CaseProject[]} */
    const rows = [{ id: 1, sector: 'office', image: '', status: 'PUBLISHED', sortOrder: 1, createdAt: NOW, version: 0, translations: { zh: { title: t('案例'), description: 'd', reviewStatus: 'reviewed' }, en: { title: 'case', description: 'd', reviewStatus: 'reviewed' } } }];
    return paged(rows);
  }
  if (url.includes('/api/admin/news')) {
    /** @type {NewsArticle[]} */
    const rows = [{ id: 1, category: 'product', image: '', status: 'PUBLISHED', featured: true, sortOrder: 1, publishedAt: NOW, createdAt: NOW, version: 0, translations: { zh: { title: t('新闻'), summary: 's', content: 'c', reviewStatus: 'reviewed' }, en: { title: 'news', summary: 's', content: 'c', reviewStatus: 'reviewed' } } }];
    return paged(rows);
  }
  if (url.includes('/api/files/admin/list')) {
    /** @type {FileResponse[]} */
    const rows = [{ id: 1, originalName: t('文档.pdf'), fileName: 'stored.pdf', fileUrl: null, filePath: 'p', fileType: 'application/pdf', businessType: 'document', fileSize: 2048, suffix: 'pdf', createdAt: NOW, sensitive: true }];
    return paged(rows);
  }
  if (url.includes('/api/admin/logs')) {
    // `getOperationLogs` 返回 `PageResponse<unknown>`，没有收窄类型可依 —— 只断言
    // "键都是契约里有的、字段类型对得上"，不强求必填（见文件头）。
    /** @type {Partial<Schemas['OperationLogResponse']>[]} */
    const rows = [{ id: 1, operatorId: 1, operatorName: '管理员', action: 'CREATE', targetType: 'PRODUCT', targetId: 1, targetName: t('产品'), detail: 'd', ip: '127.0.0.1', createdAt: NOW }];
    return paged(rows);
  }
  if (url.includes('/api/products/admin/list')) {
    /** @type {ProductResponse[]} */
    const rows = [{ id: 1, companyCode: 'K-001', installationMethod: 'i', installationMethodName: '安装A', material: 'm', materialName: '材质A', seriesId: 1, seriesSlug: 'series-a', seriesTranslations: { zh: { name: '系列A' } }, subtype: 's', status: '正常', imagePath: '', images: [], materials: [], finishes: [], variants: [], productImages: [], createdAt: NOW, updatedAt: NOW, version: 0, translations: { zh: { name: t('产品'), description: '' }, en: { name: 'prod', description: '' } } }];
    return paged(rows);
  }
  if (/\/api\/products\/admin\/\d+/.test(url)) {
    /** @type {ProductResponse} */
    const product = { id: 1, companyCode: 'K-001', installationMethod: 'i', installationMethodName: '安装A', material: 'm', materialName: '材质A', seriesId: 1, seriesSlug: 'series-a', seriesTranslations: { zh: { name: '系列A' } }, subtype: 's', status: '正常', imagePath: '', images: [], materials: [], finishes: [], variants: [], productImages: [], createdAt: NOW, updatedAt: NOW, version: 0, translations: { zh: { name: '产品详情', description: '' }, en: { name: 'prod', description: '' } } };
    return product;
  }
  // ⚠️ 必须排在下面的 `/api/admin/users` 之前：`pending-count` 是数值端点
  // （`getPendingUserCount(): ApiResponse<number>`），被宽匹配吞成 Page 对象后，
  // 用户页把 `{content,totalElements,totalPages}` 直接渲染成 child → React error #31。
  if (url.includes('/api/admin/users/pending-count')) {
    return 1;
  }
  if (url.includes('/api/admin/users')) {
    /** @type {UserResponse[]} */
    const rows = [{ id: 1, email: 'u@b.com', name: t('用户'), company: 'ACME', country: 'CN', role: 'USER', enabled: true, createdAt: NOW }];
    return paged(rows);
  }
  // 翻译管理页（B11 第 7 批）：provider 概览 + series 管理端读（含 draft）。
  // ⚠️ `/api/series/admin/list` 必须排在下面的 `/api/series` 之前——后者用的是 includes 匹配。
  if (url.includes('/api/admin/translations/providers')) {
    /** @type {TranslationProviders} */
    const overview = { enabled: true, configuredProvider: 'stub', activeProvider: 'stub-provider', model: 'stub-model' };
    return overview;
  }
  if (url.includes('/api/series/admin/list')) {
    /** @type {AdminSeriesItem[]} */
    // 字典页现在读 admin/list（公开读会剥未校对译文）；冒烟断言的是「系列A」，
    // 管理端 fixture 的 zh 名必须与之一致，否则页面渲染成功也会被判“找不到文本”。
    const rows = [{ id: 1, slug: 'series-a', version: 0, translations: { zh: { name: '系列A', description: 'd', reviewStatus: 'reviewed' }, ru: { name: 'Серия', description: 'd', reviewStatus: 'draft' } } }];
    return rows;
  }
  if (url.includes('/api/series')) {
    /** @type {AdminSeriesItem[]} */
    const rows = [{ id: 1, slug: 'series-a', version: 0, translations: { zh: { name: '系列A', description: 'd' } } }];
    return rows;
  }
  if (url.includes('/api/materials')) {
    /** @type {DictItemResponse[]} */
    const rows = [{ id: 1, code: 'm', name: '材质A' }];
    return rows;
  }
  if (url.includes('/api/installation-methods')) {
    /** @type {DictItemResponse[]} */
    const rows = [{ id: 1, code: 'i', name: '安装A' }];
    return rows;
  }
  // 三个分类字典：产品表单页会拉它们，缺了会 `data.map is not a function`
  // （落到函数末尾的 `return {}`，而前端期望的是数组）。
  // 顺序要求：admin/list 必须排在公开读之前，否则 includes 会误命中。
  if (url.includes('/api/product-categories/admin/list')) {
    /** @type {ProductCategoryItem[]} */
    const rows = [{ id: 1, code: 'wardrobe', sortOrder: 1, version: 0, translations: { zh: { name: t('类目'), reviewStatus: 'reviewed' } } }];
    return rows;
  }
  if (url.includes('/api/product-categories')) {
    /** @type {ProductCategoryItem[]} */
    const rows = [{ id: 1, code: 'wardrobe', sortOrder: 1, version: 0, translations: { zh: { name: '类目A', reviewStatus: 'reviewed' } } }];
    return rows;
  }
  if (url.includes('/api/product-styles/admin/list')) {
    /** @type {ProductStyleItem[]} */
    const rows = [{ id: 1, code: 'modern', sortOrder: 1, version: 0, translations: { zh: { name: t('风格'), description: 'd', reviewStatus: 'reviewed' } } }];
    return rows;
  }
  if (url.includes('/api/product-styles')) {
    /** @type {ProductStyleItem[]} */
    const rows = [{ id: 1, code: 'modern', sortOrder: 1, version: 0, translations: { zh: { name: '风格A', description: 'd', reviewStatus: 'reviewed' } } }];
    return rows;
  }
  if (url.includes('/api/surface-finishes/admin/list')) {
    /** @type {SurfaceFinishDictItem[]} */
    const rows = [{ id: 1, code: 'brushed', sortOrder: 1, version: 0, translations: { zh: { name: t('表面'), reviewStatus: 'reviewed' } } }];
    return rows;
  }
  if (url.includes('/api/surface-finishes')) {
    /** @type {SurfaceFinishDictItem[]} */
    const rows = [{ id: 1, code: 'brushed', sortOrder: 1, version: 0, translations: { zh: { name: '表面A', reviewStatus: 'reviewed' } } }];
    return rows;
  }
  if (url.includes('/api/admin/settings')) {
    /** @type {SettingsResponse} */
    const settings = {
      groups: {
        SITE: [{ key: 'site.name', value: 'Klearvoy', type: 'STRING', group: 'SITE', label: '站点名称', description: 'd', updatedAt: NOW }],
        UPLOAD: [{ key: 'upload.max', value: '10', type: 'NUMBER', group: 'UPLOAD', label: '上传上限', description: 'd', updatedAt: NOW }],
        SECURITY: [{ key: 'security.audit', value: 'true', type: 'BOOLEAN', group: 'SECURITY', label: '审计', description: 'd', updatedAt: NOW }],
      },
    };
    return settings;
  }
  return {};
}
