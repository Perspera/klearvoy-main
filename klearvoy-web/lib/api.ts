// ⚠️ 这里用的是 i18n 的**模块单例**（default export），它是**浏览器端专用**的：
// 本模块本身也是浏览器端（相对路径 /api，见下），服务端取数走 `lib/server-api.ts`。
// SSR 渲染文案**不经过**这个单例 —— 那里由 `components/Providers.tsx` 用请求级实例
// （`i18n#createRequestI18n`）经 I18nextProvider 下发。因此单例上可变的 `language`
// 只被"本标签页的一个用户"改写，不存在跨请求串语言（详见 i18n/index.ts 文件头）。
import i18n from '../i18n';
import { resolveLocalAuthMode } from './authMode';
import type { ContactFormData } from './contact-form';
// 类型来源：后端 OpenAPI 契约的生成产物（OP-77）。改契约后跑 `npm run contract:pull`
// 再 `npm run contract:gen`；`lib/api-contract.test.ts` 会拦住"改了快照忘了重生成"。
// `Schemas`/`Contract` 这些公共原语在 `lib/contract.ts`（那个模块**只有类型**，
// 见其文件头：三份 DTO 镜像也要用，而它们不能被拖进本模块的运行时副作用里）。
import type {
  AdminProductItem,
  AssertTrue,
  CaseItem,
  Contract,
  IsAssignable,
  NewsItem,
  OperationLogEntry,
  ProductCategoryItem,
  ProductFinishItem,
  ProductImageItem,
  ProductMaterialItem,
  ProductStyleItem,
  ProductVariantItem,
  Schemas,
  SurfaceFinishTranslationEntry,
} from './contract';
// 仅类型引用（`import type` 会被 `tsc` 擦除，不产生运行时耦合）：系列字典的形状与前台
// `lib/catalog.ts#SeriesItem` 是同一份，复用而不重抄。管理端还要用 `version`（乐观锁令牌），
// 故用 `AdminSeriesItem`（= SeriesItem + version）。
import type { AdminSeriesItem } from './catalog';

// 生产环境通过 Nginx 同域代理，使用相对路径；本地开发用环境变量或 fallback localhost。
// **本模块是浏览器端的**（相对路径正是浏览器需要的）；服务端组件取数请用
// `lib/server-api.ts` —— 服务端 `fetch()` 不接受相对 URL（空 base 下会抛 "Failed to parse URL"）。
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';

/**
 * 是否“localStorage Bearer 模式”：仅当 API 为绝对地址（本地跨端口开发，localhost:3000 → :8080）时使用；
 * 生产同域（相对路径）以 httpOnly Cookie 认证，不在 localStorage 存放/读取 token，缩小 XSS 窃取面。
 */
export function isLocalAuthMode(): boolean {
  return resolveLocalAuthMode(API_BASE_URL, typeof window !== 'undefined');
}

/**
 * 以下这些类型**不再手写**：字段名与字段类型全部来自后端 OpenAPI 契约
 * （`contract/openapi.json` → `lib/api-types.ts`，由 `npm run contract:gen` 生成）。
 *
 * 换来的东西是**漂移变成编译错误**：后端改名或删字段时 `tsc` 会红，而不是运行时读到
 * `undefined`，也不再需要调用方写 `as unknown as` 把类型系统关掉（`getSeries` 那处就发生过）。
 *
 * 但契约**表达不了全部约束**，所以下面还做一件本地的事：
 *
 * **补必填**（`Contract` 的第二个参数）：springdoc 的 `required` 来自 Jakarta 校验注解，
 * 而"运行时一定在"与"服务层才会拒绝"的字段它都表达不了——例如
 * `ProductUpdateRequest.version` 在契约里是可选的，但后端缺了它一律 409
 * （`common/VersionGuard`）。这类字段逐个列出并就地写明理由。
 *
 * 取舍：宁可在这里显式声明"契约没说清的那几处"，也不要把整个接口手抄一遍——
 * 手抄一遍就会漂移，而漂移是静默的。
 *
 * 契约原语（`Schemas`/`Contract`/`AssertTrue`/`IsAssignable`）已抽到 `lib/contract.ts`，
 * 因为 `lib/news.ts` / `lib/cases.ts` / `lib/catalog.ts` 三份 DTO 镜像也要用它们
 * ——那些模块被服务端组件 import，不能反过来依赖本模块（本模块顶层 `import i18n`
 * 并 `new ApiClient()`，有运行时副作用）。
 *
 * ⚠️ **可空性一律由契约表达**（2026-09-19 收口，2026-09-20 补齐最后一张）：后端已按
 * **数据库列约束**给 `NewsResponse`/`CaseResponse`/`DictResponse`/`ProductResponse`、
 * `UserResponse`/`ContactResponse` 与 `FileResponse` 都标了 `@Schema(nullable = true)`，
 * 前端不再为它们手写 `| null`——契约能表达的就不在本地再声明一遍（两层口径迟早会打架）。
 *
 * `FileResponse` 是最后补齐的一张：它的 `fileUrl` 曾被本地重包成 `string | null`，
 * 理由写的是"契约表达不了"。**那个理由站不住**——`V5` 已把 `files.file_url` 放开成 NULL，
 * 按同一条判据（只看 DDL）后端本来就该标注解，是漏标。现在本地重包已删，
 * 唯一改的是把 `fileUrl` 挪进必填名单（实测：值为 null 时**键依然在**，
 * `FileResponse` 上没有 `@JsonInclude(NON_NULL)`，与 `ProductResponse` 的隐藏字段不同）。
 */

/**
 * 统一响应信封。字段取自契约里的 `ApiResponse*`（除 `success`/`message` 外还有
 * `description`/`timestamp`/`path`，它们确实在响应里）。
 *
 * `data` 保持可选：后端在 `data` 为 null 时不会输出该字段。
 *
 * ⚠️ **只取元数据字段，绝不带 `data`**：契约里每个 `ApiResponse*` 都自带一条
 * `data?: 具体实体`（例如 `ApiResponseProductResponse.data?: ProductResponse`，
 * 见 `lib/api-types.ts`）。若把整张 `ApiResponseProductResponse` 拿来交叉，
 * 两边的 `data` 会被**交叉**成 `ProductResponse & T` —— 对 `T = PageResponse<...>`
 * 这类不同形状的 `T` 恒不相容，于是每个调用点都被迫写
 * `res.data as unknown as PageResponse<X>` 才能过编译（`app/admin/page.tsx`
 * 与 `app/admin/products/page.tsx` 共 6 处就是这么来的）。
 *
 * 所以先用 `Omit<..., 'data'>` 把契约里那条具体 `data` 摘掉，再由本类型独占声明 `data?: T`。
 */
type ApiResponse<T> = Contract<Omit<Schemas['ApiResponseProductResponse'], 'data'>, 'success' | 'message'> & {
  data?: T;
};

/**
 * 批量删除产品的返回数据（后端 `BatchDeleteResponse`）。
 *
 * 直接复用契约生成类型（`npm run contract:pull` / `contract:gen` 后已包含
 * `BatchDeleteResponse`），不再手写镜像——手写的那份会与契约漂移，而漂移是静默的。
 *
 * 后端实际端点是 `DELETE /api/products/batch`（**不是** `batch-delete`）。`deletedCount`
 * 是**真正删掉的条数**，`missingIds` 是请求里"本来就不存在 / 已被别人删掉"的 id，
 * 两者是不同的数，页面不能再用"选中的条数"当删除数。
 *
 * 契约没给这两个字段标 `required`（后端 DTO 上没有 `@NotNull`），所以生成类型里是可选；
 * 调用方按"缺省 = 没拿到结果"处理（`deletedCount ?? 选中数`），不要假设一定有值。
 */
export type BatchDeleteResult = Schemas['BatchDeleteResponse'];

/** 契约里 `email`/`password` 已是必填（`@NotBlank` + `@Email`），直接用。 */
type LoginRequest = Schemas['LoginRequest'];

type RegisterRequest = Schemas['RegisterRequest'];

type UserResponse = Contract<
  Schemas['UserResponse'],
  'id' | 'email' | 'name' | 'role' | 'createdAt'
>;

/**
 * 管理端产品条目。
 *
 * 类型本体与全部字段理由都在 `lib/contract.ts#ProductItem` / `#AdminProductItem` ——
 * 那份是**唯一收窄点**，`lib/catalog.ts#CatalogProduct` 也从同一处派生。
 *
 * ⚠️ 不要再把字段清单抄回来。历史上这里是 38 行镜像、`lib/catalog.ts` 是 41 行镜像，
 * 靠两段注释互相叮嘱"必须与另一边保持一致"：给契约加一个聚合字段要改 4 处，漏改一处
 * 只在"某次重构恰好跨边传对象"时才报错，潜伏期可以很长。同一个 `category` 可空性坑
 * 也被解释了两遍、措辞还不一样。
 */
type ProductResponse = AdminProductItem;

/**
 * Spring `Page<T>` 的通用形状。
 *
 * **契约给不了泛型**：springdoc 会为每个被分页的类型各生成一个 `PageXxxResponse`
 * （`PageProductResponse` / `PageUserResponse` / …），没有"泛型 Page"。所以这里手写，
 * 并用下面两条编译期断言把它钉在契约上——契约改了分页字段（改名/改类型/删字段）就会红。
 */
type PageResponse<T> = {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
  first: boolean;
  last: boolean;
  empty: boolean;
};

/**
 * 分页口径的**编译期锚点**。
 *
 * `tsc --noEmit` 会检查这两个断言（⚠️ **`vitest run` 不做类型检查**，所以这类断言不能只写在
 * 测试文件里 —— 那里跑绿不代表类型对）。两条各守一个方向：
 *
 *   [0] 我们依赖的分页字段确实还在契约里（契约删字段/改类型 → 红）
 *   [1] 我们**只**用契约里有的分页字段（契约改名 → 红，而不是悄悄变成 `undefined`）
 *
 * 之所以 `export`：类型断言需要一个引用点，否则 ESLint 的 `no-unused-vars` 会把它当垃圾。
 * 业务代码**不需要** import 它。
 */
export type PaginationContractAnchor = [
  AssertTrue<IsAssignable<PageResponse<ProductResponse>, Schemas['PageProductResponse']>>,
  AssertTrue<
    IsAssignable<keyof PageResponse<ProductResponse>, keyof Schemas['PageProductResponse']>
  >,
];

/** 契约已标出 `companyCode`/`nameCn`/`nameEn`/`installationMethod`/`material`/`seriesId`/`creator` 必填。 */
type ProductCreateRequest = Schemas['ProductCreateRequest'];

/**
 * `version` 在契约里是**可选**的（它不是校验注解能表达的约束，服务层才判），但后端缺了它一律
 * 409 `VERSION_REQUIRED` —— 照抄契约会让"忘了回传版本号"重新变成静默失败，正是 OP-49 要消灭的东西。
 */
type ProductUpdateRequest = Contract<Schemas['ProductUpdateRequest'], 'version'>;

/**
 * 系列创建 / 更新请求。
 *
 * `SeriesCreateRequest` 契约已标 `slug` 必填（`@NotBlank`）；`SeriesUpdateRequest` 的
 * `version` 契约可选、但服务层缺了它一律 409（`VersionGuard`），故补必填——照抄契约会让
 * "忘了回传版本号"重新变成静默失败。
 */
type SeriesCreateRequest = Schemas['SeriesCreateRequest'];
type SeriesUpdateRequest = Contract<Schemas['SeriesUpdateRequest'], 'version'>;

/**
 * 类目 / 风格系列 / 表面处理三个字典的写入请求（`TaxonomyDictRequest`，创建与更新共用）。
 *
 * 契约里字段全可选（DTO 上只有 `@Size`，没有 `@NotBlank`，springdoc 推不出 `required`），
 * 但两处约束是**服务层才会拒绝**、契约表达不了的，故在这里补必填（照抄契约会让它们变成静默失败）：
 *
 * - **创建**：`code` 必填（`ProductCategoryService.create` 里 `normalizeCode` 空串即 400）；
 *   `translations` 必含 `zh`（`validateForCreate` 要求 `translations.zh.name` 非空，否则 400）。
 * - **更新**：`version` 必填（`VersionGuard.requireMatch`，缺失或不一致一律 409——乐观锁 OP-49）。
 *
 * `translations` 的值类型沿用契约里的 `TaxonomyTranslationRequest`（全可选，与实际相符），
 * 不重包（它没有"运行时一定在"的字段，无从收窄）。
 */
type TaxonomyDictCreateRequest = Contract<Schemas['TaxonomyDictRequest'], 'code' | 'translations'>;
type TaxonomyDictUpdateRequest = Contract<Schemas['TaxonomyDictRequest'], 'version'>;

/**
 * 材质 / 安装方式字典项（`DictResponse` 收窄）。
 *
 * 契约里 `DictResponse` 的字段都是可选的（DTO 上没有 Jakarta 校验注解，springdoc 推不出
 * `required`），但 DB 约束里 `id`/`code`/`name` 都是 NOT NULL——收窄为必填，调用方（后台字典页）
 * 才不必为了取 `id` 去写 `as unknown as`。`getMaterials`/`getInstallationMethods` 此前手写
 * 成 `{ code; name }[]`（**丢了 `id`**），后台只能靠断言把 `id` 捞回来——正是本次要消灭的形态。
 */
type DictItemResponse = Contract<Schemas['DictResponse'], 'id' | 'code' | 'name'>;

/**
 * 表面处理/颜色字典项（`GET /api/surface-finishes`）。
 *
 * 与 `ProductCategoryItem`/`ProductStyleItem` 同范式（主表 `code` + `translations` 多语言），
 * 但**不能**复用 `ProductFinishItem`：后者是产品↔表面处理的多对多条目（含 `finishId`/`sourceToken`），
 * 与本字典项（`id`/`sortOrder`/`version`）不是同一个 schema。名称恒在 `translations`（主表无名称列）。
 */
type SurfaceFinishDictItem = Omit<
  Contract<Schemas['SurfaceFinishResponse'], 'id' | 'code' | 'sortOrder' | 'version'>,
  'translations'
> & {
  translations: Record<string, SurfaceFinishTranslationEntry>;
};

type ContactResponse = Contract<
  Schemas['ContactResponse'],
  'id' | 'name' | 'email' | 'message' | 'status' | 'createdAt' | 'updatedAt'
>;

/** 含蜜罐字段 `website`（OP-50）——此前手写类型漏声明，调用方只能绕过类型传它。 */
type ContactCreateRequest = Schemas['ContactCreateRequest'];

/** 契约已标 `status` 必填（后端 `@Pattern` 三态）；两个调用点本就都传了它。 */
type ContactReplyRequest = Schemas['ContactReplyRequest'];

/**
 * 可空性全部来自契约（`fileUrl` / `businessId` / `suffix` / `uploaderId` /
 * `uploaderName` / `updatedAt` 都带 `| null`），本地只补必填。
 *
 * `fileUrl` 进必填名单：值为 null 时**键依然在**（`FileResponse` 没有 `@JsonInclude(NON_NULL)`），
 * 实测 `GET /api/files/admin/list` 的每一条都带这个键（敏感文档的值是 null）。
 */
type FileResponse = Contract<
  Schemas['FileResponse'],
  | 'id'
  | 'originalName'
  | 'fileName'
  | 'fileUrl'
  | 'filePath'
  | 'fileType'
  | 'businessType'
  | 'fileSize'
  | 'suffix'
  | 'createdAt'
>;

type DownloadUrlResponse = Contract<Schemas['DownloadUrlResponse'], 'url' | 'presigned'>;

type SettingItem = Contract<
  Schemas['SettingItem'],
  'key' | 'value' | 'type' | 'group' | 'label' | 'description' | 'updatedAt'
>;

/**
 * ⚠️ **嵌套引用必须显式换成本地的严格版**：生成产物里嵌套位置写的是
 * `components["schemas"]["UserResponse"]`，指向**原始 schema**（全可选）——直接沿用的话，
 * "必填"只在外层生效、**嵌套一层就静默退化成可选**。
 *
 * 这种"一半严一半松"比"全可选"更难发现：全可选会立刻炸一片，而它只在你真去用那个字段时才炸
 * （`admin/settings` 页是在 `item.key` 被当索引用时才暴露的，报错信息也指向索引而不是类型）。
 *
 * 判据很简单：**凡是 `$ref` 到我们收窄过的类型的位置，都要覆盖一次**。当前共三处。
 */
type SettingsResponse = Omit<Schemas['SettingsResponse'], 'groups'> & {
  groups: Record<string, SettingItem[]>;
};

type BatchUploadResponse = Omit<
  Contract<Schemas['BatchUploadResponse'], 'successCount' | 'failCount' | 'failFiles'>,
  'successFiles'
> & {
  successFiles: FileResponse[];
};

/**
 * 登录响应（`POST /api/auth/login` 的 `data`）。
 *
 * <p>OP-125：`accessToken` **在生产下不存在**（后端 `app.jwt.cookie-secure=true` 时返回 null，
 * 并被 `@JsonInclude(NON_EMPTY)` 整键省略）。契约里它本来就是可选的，但「可选」表达不了
 * 「按环境决定在不在」——所以这里显式声明成 `accessToken?: string`，并让调用方必须处理
 * 缺席的情况（`lib/auth.tsx` 的 `login()` 已放宽为接受 `string | null`）。
 *
 * <p>别把它改成必填：生产下拿到的就是 `undefined`，改成必填只是把 a 运行时事实藏进类型断言里。
 */
type LoginResponse = Omit<
  Contract<Schemas['LoginResponse'], 'accessToken' | 'tokenType'>,
  'user'
> & {
  /** 仅 dev（`app.jwt.cookie-secure=false`）下发；生产为 `undefined`。 */
  accessToken?: string;
  user: UserResponse;
};

/**
 * 机翻 provider 概览（`GET /api/admin/translations/providers`）。
 *
 * <p>契约里这个端点的 `data` 是 `Map<String,Object>`（springdoc 退化成
 * `Record<string, unknown>`），拿不到字段名。这里就地把实际下发的四个键收窄——
 * 后端 `TranslationAdminController#providers()` 是唯一来源，字段名与它逐字对齐。
 * `enabled=false` 时后台必须禁用生成按钮（否则用户点了才吃到 503）。
 */
export interface TranslationProviders {
  /** 机翻是否启用（`translation.enabled`）。 */
  enabled: boolean;
  /** 配置里声明的 provider 名。 */
  configuredProvider?: string | null;
  /** 运行时实际生效的 provider 名。 */
  activeProvider?: string | null;
  /** 当前使用的模型名。 */
  model?: string | null;
}

/**
 * 机翻配置（`GET /api/admin/translations/config`）。
 *
 * ⚠️ **没有明文 apiKey 字段**，只有 {@link apiKeyMasked}。后端有意不下发明文：
 * 一旦它进了响应体，就会出现在 devtools、代理日志、前端错误上报里。
 * 页面要做的只是"确认 key 还在、前缀对不对"，不需要读回来。
 */
export interface TranslationConfig {
  enabled: boolean;
  /** 配置里声明的 provider（`openai-compatible` / `mock`）。 */
  provider?: string | null;
  /** 运行时实际生效的 provider。 */
  activeProvider?: string | null;
  model?: string | null;
  baseUrl?: string | null;
  hasApiKey: boolean;
  /** 掩码后的 key（如 `sk-abc…wxyz`）；没有 key 时为空串。 */
  apiKeyMasked: string;
  /** key 的来源：`file`（后台保存）/ `env`（环境变量）/ `none`。 */
  apiKeySource: string;
  /** 配置文件绝对路径（保存写到这里）。 */
  settingsFile: string;
  settingsFileExists: boolean;
  /** 进程是否可写该文件——false 时保存必然失败，UI 应提前提示。 */
  settingsFileWritable: boolean;
  /** 是否在用 mock provider（假数据）。生产必须为 false。 */
  mockProvider: boolean;
}

/**
 * 修改机翻配置的请求体（`PUT /api/admin/translations/config`）。
 *
 * 全部字段可选 = **部分更新**：没给的字段保持原值。
 * ⚠️ `apiKey` 缺省或空串表示"不改"；真删除必须显式 `clearApiKey: true`，
 * 且后端要求同时 `enabled: false`（启用状态下没 key，重启会起不来）。
 */
export interface TranslationConfigUpdate {
  enabled?: boolean;
  apiKey?: string;
  clearApiKey?: boolean;
  model?: string;
  baseUrl?: string;
}

/**
 * 审核邮件配置（`GET /api/admin/mail/config`）。
 *
 * 没有明文密码。`passwordMasked` 在已设置时固定是 8 个星号。
 * `dispatchIntervalMs` / `dispatchInitialDelayMs` 只读，改环境变量后要重启。
 */
export interface MailConfig {
  enabled: boolean;
  host: string;
  port: number;
  username: string;
  hasPassword: boolean;
  passwordMasked: string;
  /** `file` / `env` / `none` */
  passwordSource: string;
  from: string;
  starttls: boolean;
  adminRecipients: string;
  maxAttempts: number;
  batchSize: number;
  dispatchIntervalMs: number;
  dispatchInitialDelayMs: number;
  settingsFile: string;
  settingsFileExists: boolean;
  settingsFileWritable: boolean;
}

/**
 * 修改审核邮件配置。`null` 不改。密码留空不改；清除要 `clearPassword: true`。
 */
export interface MailConfigUpdate {
  enabled?: boolean;
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  clearPassword?: boolean;
  from?: string;
  starttls?: boolean;
  adminRecipients?: string;
  maxAttempts?: number;
  batchSize?: number;
}

/** 连通性自检结果。失败也是 HTTP 200，`ok=false` + 上游原文。 */
export interface TranslationConfigTestResult {
  ok: boolean;
  message: string;
  latencyMs: number;
}

/**
 * 机翻生成结果（`POST .../generate` 的 `data`）。字段全部来自契约 schema。
 *
 * <p>`skippedReviewed` 必须**完整展示**：它说明"这些语言已有已校对译文、未被覆盖"——
 * 只显示"生成成功"会让运营误以为全都翻了。
 */
export type TranslationGenerationResult = Schemas['TranslationGenerationResponse'];

/** 四实体类型（与后端 `TranslationEntityType` 的 code 对齐）。 */
export type TranslationEntityType = 'product' | 'series' | 'news' | 'case';

/**
 * 带 HTTP 状态码的 API 错误。
 *
 * ⚠️ 存在的理由：`handleResponse` 已经把后端错误码翻成当前语言、再 `throw new Error(message)`，
 * 但裸 `Error` **不携带状态码**，于是调用方无法区分「会话过期（401）」「乐观锁冲突（409）」
 * 「字段校验失败（400）」。`lib/useAdminFetch.ts` 接住后只能统一换成一句"获取某某失败"，
 * 全站因此**没有一处 401 分支**：cookie 到期后用户看到的是"获取失败"，而不是"登录已过期，
 * 请重新登录"——他得自己想到刷新页面才会被踢到 `/admin/login`。
 *
 * 只**加维度**、不改语义：`message` 仍是那条已翻译的文案（保持 `Error` 的既有契约），
 * 状态码另走 `status`。这样 10 语言站点不会因为后端 `description` 是英文而语言回退，
 * 也不必去改 `useAdminFetch` 那条"`error` 由调用方给文案"的正确契约。
 *
 * `code` 是后端返回的**原始错误码**（如 `VERSION_REQUIRED`），未翻译——要做分支判断时
 * 用它比拿 `message` 做字符串比对可靠（后者会随译文改字而静默失效）。
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * KV-41：会话过期（401）的全局信号。API 层只负责广播，清理登录态由 AuthProvider 接住
 * （AdminRoute 见 isAuthenticated=false 会自动跳 /admin/login）。集中在一处，避免每个页面各写一遍。
 */
export const UNAUTHORIZED_EVENT = 'kv:unauthorized';

/** KV-20：仪表盘聚合（总数 + 近 6 个月趋势，全部由服务端 count 得出）。 */
export interface DashboardMonthPoint {
  month: string;
  products: number;
  contacts: number;
  users: number;
}

export interface DashboardSummary {
  products: number;
  contacts: number;
  users: number;
  series: number;
  productsThisMonth: number;
  contactsThisMonth: number;
  usersThisMonth: number;
  trend: DashboardMonthPoint[];
}

class ApiClient {
  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {};
    if (isLocalAuthMode()) {
      const token = typeof window !== 'undefined' ? localStorage.getItem('authToken') : null;
      if (token) headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  /** getHeaders() + Content-Type: application/json for POST/PUT with JSON body */
  private getJsonHeaders(): Record<string, string> {
    return { ...this.getHeaders(), 'Content-Type': 'application/json' };
  }

  /** Fetch with credentials so httpOnly cookies (JWT) are sent cross-origin */
  private async request(url: string, options: RequestInit = {}): Promise<Response> {
    return fetch(url, { ...options, credentials: 'include' });
  }

  private translateErrorCode(code: string): string {
    // Try to translate the error code using i18n auth.errors namespace
    const translated = i18n.t(`auth.errors.${code}`);
    // If the translation key doesn't exist, i18next returns the key itself
    if (translated.startsWith('auth.errors.')) {
      return code;
    }
    return translated;
  }

  private async handleResponse<T>(response: Response): Promise<ApiResponse<T>> {
    const newToken = response.headers.get('X-New-Token');
    // 仅开发跨端口模式落 localStorage；生产同域由服务端通过 Cookie 续期
    if (newToken && isLocalAuthMode()) {
      localStorage.setItem('authToken', newToken);
    }
    // 后端响应体是"外部输入"，这里按 unknown 收下再逐步判定形状：
    // 以前写成 `let data: any`，等于把整条错误处理链的类型检查关掉了。
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      // 非 JSON 响应（网关错误页、反向代理 502 HTML…）也要带上状态码：
      // 否则调用方连"这是 500"都拿不到，只能显示一句通用文案。
      throw new ApiError(this.translateErrorCode('INVALID_RESPONSE'), response.status);
    }
    if (!response.ok) {
      // KV-41：401 = 会话过期 / 令牌失效。广播给 AuthProvider 清理状态，
      // 否则长驻标签页只会看到"获取 XX 失败"，必须手动刷新才会被踢回登录页。
      if (response.status === 401 && typeof window !== 'undefined') {
        window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
      }
      const body = (data ?? {}) as { message?: string; description?: string; data?: Record<string, string> };
      // 顺序：i18n 译文 → 后端 description → 原样 message → REQUEST_FAILED 兜底。
      //
      // ⚠️ 曾经这里写的是 `translateErrorCode(body.message ?? '')`：后端不带 message 时
      // （例如 nginx/网关直接回的错误页）传入的是**空串**，而 `t('auth.errors.')` 恰好
      // 返回字面量 `'auth.errors.'`，于是 `translateErrorCode('')` 走进
      // `startsWith('auth.errors.')` 分支返回 `code`（即 `''`）；接着
      // `isUntranslated` 用 `''` 去比对，既不等于 `body.message`（undefined）也不带前缀，
      // 判定为"已翻译"，最终 `throw new Error('')` —— 用户看到一条空白的错误提示，
      // 而后面的 REQUEST_FAILED 兜底永远走不到。所以**必须先确认 message 是非空字符串**，
      // 再决定要不要翻译。
      const rawMessage = typeof body.message === 'string' && body.message.length > 0 ? body.message : null;
      const translated = rawMessage ? this.translateErrorCode(rawMessage) : null;
      const isUntranslated = !translated || translated === rawMessage || translated.startsWith('auth.errors.');
      const message = !isUntranslated ? translated : body.description || rawMessage || this.translateErrorCode('REQUEST_FAILED');
      // Translate field-level validation errors if present
      if (body.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
        const translatedData: Record<string, string> = {};
        for (const [field, errorCode] of Object.entries(body.data)) {
          translatedData[field] = this.translateErrorCode(errorCode as string);
        }
        body.data = translatedData;
      }
      throw new ApiError(message, response.status, rawMessage ?? undefined);
    }
    return data as ApiResponse<T>;
  }

  async register(request: RegisterRequest): Promise<ApiResponse<UserResponse>> {
    const response = await this.request(`${API_BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: this.getJsonHeaders(),
      body: JSON.stringify(request),
    });
    return this.handleResponse<UserResponse>(response);
  }

  async login(request: LoginRequest): Promise<ApiResponse<LoginResponse>> {
    const response = await this.request(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: this.getJsonHeaders(),
      body: JSON.stringify(request),
    });
    return this.handleResponse<LoginResponse>(response);
  }

  async logout(): Promise<void> {
    await this.request(`${API_BASE_URL}/api/auth/logout`, {
      method: 'POST',
      headers: this.getHeaders(),
    });
  }

  async getCurrentUser(): Promise<ApiResponse<UserResponse>> {
    const response = await this.request(`${API_BASE_URL}/api/auth/me`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<UserResponse>(response);
  }

  async sendContactForm(formData: ContactFormData): Promise<ApiResponse<ContactResponse>> {
    const response = await this.request(`${API_BASE_URL}/api/contacts`, {
      method: 'POST',
      headers: this.getJsonHeaders(),
      body: JSON.stringify(formData),
    });
    return this.handleResponse<ContactResponse>(response);
  }

  async getProducts(
    page: number = 0,
    size: number = 20,
    search?: string,
    category?: string,
    sortBy?: string,
    sortDir?: string,
  ): Promise<ApiResponse<PageResponse<ProductResponse>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (search) params.append('search', search);
    if (category && category !== 'all') params.append('category', category);
    if (sortBy) params.append('sortBy', sortBy);
    if (sortDir) params.append('sortDir', sortDir);
    const response = await this.request(`${API_BASE_URL}/api/products?${params.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<PageResponse<ProductResponse>>(response);
  }

  async getProductById(id: number): Promise<ApiResponse<ProductResponse>> {
    const response = await this.request(`${API_BASE_URL}/api/products/${id}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<ProductResponse>(response);
  }

  /**
   * 管理端：产品分页列表（返回含 status/creator/remark 的完整字段）。
   * `seriesId` / `categoryId` 是列表接口里已经有的查询参数，这里只是补上调用方。
   */
  async getAdminProducts(
    page: number = 0,
    size: number = 20,
    search?: string,
    category?: string,
    sortBy: string = 'createdAt',
    sortDir: string = 'desc',
    seriesId?: number,
    categoryId?: number,
    status?: string,
  ): Promise<ApiResponse<PageResponse<ProductResponse>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size), sortBy, sortDir });
    if (search) params.append('search', search);
    if (category && category !== 'all') params.append('category', category);
    if (seriesId) params.append('seriesId', String(seriesId));
    if (categoryId) params.append('categoryId', String(categoryId));
    if (status && status !== 'all') params.append('status', status);
    const response = await this.request(`${API_BASE_URL}/api/products/admin/list?${params.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<PageResponse<ProductResponse>>(response);
  }

  /** KV-20：管理端仪表盘聚合。 */
  async getDashboardSummary(): Promise<ApiResponse<DashboardSummary>> {
    const response = await this.request(`${API_BASE_URL}/api/admin/dashboard/summary`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<DashboardSummary>(response);
  }

  /** 管理端：产品详情（返回完整字段） */
  async getAdminProductById(id: number): Promise<ApiResponse<ProductResponse>> {
    const response = await this.request(`${API_BASE_URL}/api/products/admin/${id}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<ProductResponse>(response);
  }

  async createProduct(request: ProductCreateRequest): Promise<ApiResponse<ProductResponse>> {
    const response = await this.request(`${API_BASE_URL}/api/products`, {
      method: 'POST',
      headers: this.getJsonHeaders(),
      body: JSON.stringify(request),
    });
    return this.handleResponse<ProductResponse>(response);
  }

  async updateProduct(id: number, request: ProductUpdateRequest): Promise<ApiResponse<ProductResponse>> {
    const response = await this.request(`${API_BASE_URL}/api/products/${id}`, {
      method: 'PUT',
      headers: this.getJsonHeaders(),
      body: JSON.stringify(request),
    });
    return this.handleResponse<ProductResponse>(response);
  }

  async deleteProduct(id: number): Promise<ApiResponse<void>> {
    const response = await this.request(`${API_BASE_URL}/api/products/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    return this.handleResponse<void>(response);
  }

  /** 管理端回收站：只含已软删除的产品（`GET /api/products/admin/deleted`）。 */
  async getDeletedProducts(
    page: number = 0,
    size: number = 20,
  ): Promise<ApiResponse<PageResponse<ProductResponse>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    const response = await this.request(`${API_BASE_URL}/api/products/admin/deleted?${params.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<PageResponse<ProductResponse>>(response);
  }

  /** 从回收站恢复（`POST /api/products/admin/{id}/restore`）。 */
  async restoreProduct(id: number): Promise<ApiResponse<void>> {
    const response = await this.request(`${API_BASE_URL}/api/products/admin/${id}/restore`, {
      method: 'POST',
      headers: this.getHeaders(),
    });
    return this.handleResponse<void>(response);
  }

  /**
   * 彻底清除（`DELETE /api/products/admin/{id}/purge?confirm=true`）。
   * 后端拒绝不带 confirm 的请求；页面上的确认框是给运营看的，这里把确认传给接口。
   */
  async purgeProduct(id: number): Promise<ApiResponse<void>> {
    const response = await this.request(`${API_BASE_URL}/api/products/admin/${id}/purge?confirm=true`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    return this.handleResponse<void>(response);
  }

  // Contact Form APIs
  /**
   * 联系记录分页。
   *
   * `status` 走后端**已有的子资源** `GET /api/contacts/status/{status}`：`/api/contacts`
   * 本身不接受 `status` 查询参数，在前端对当前页做过滤会把"本页没有"显示成"全局没有"。
   * 传 `undefined` 仍是全量列表。
   */
  async getContacts(
    page: number = 0,
    size: number = 20,
    status?: string,
    search?: string,
  ): Promise<ApiResponse<PageResponse<ContactResponse>>> {
    const base = status
      ? `${API_BASE_URL}/api/contacts/status/${encodeURIComponent(status)}`
      : `${API_BASE_URL}/api/contacts`;
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (search) params.append('search', search);
    const response = await this.request(`${base}?${params.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<PageResponse<ContactResponse>>(response);
  }

  async getContactById(id: number): Promise<ApiResponse<ContactResponse>> {
    const response = await this.request(`${API_BASE_URL}/api/contacts/${id}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<ContactResponse>(response);
  }

  async updateContact(id: number, data: ContactReplyRequest): Promise<ApiResponse<ContactResponse>> {
    const response = await this.request(`${API_BASE_URL}/api/contacts/${id}`, {
      method: 'PUT',
      headers: this.getJsonHeaders(),
      body: JSON.stringify(data),
    });
    return this.handleResponse<ContactResponse>(response);
  }

  async deleteContact(id: number): Promise<ApiResponse<void>> {
    const response = await this.request(`${API_BASE_URL}/api/contacts/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    return this.handleResponse<void>(response);
  }

  async submitContact(formData: ContactCreateRequest): Promise<ApiResponse<ContactResponse>> {
    // B6：走统一请求头封装（本地认证模式补 Bearer），不再自己拼 `Content-Type`。
    // 漏掉 Authorization 时：本地开发模式直接 401；生产模式靠 cookie 侥幸能过，于是问题只在开发期出现。
    const response = await this.request(`${API_BASE_URL}/api/contacts`, {
      method: 'POST',
      headers: this.getJsonHeaders(),
      body: JSON.stringify(formData),
    });
    return this.handleResponse<ContactResponse>(response);
  }

  // File Upload APIs：presigned-url / confirm 的客户端封装此前是零调用方的死代码，
  // 且这两个后端端点已删除——直传链路彻底移除，上传统一走下方 uploadFile（服务端转存 OSS）。
  async uploadFile(file: File, businessType: string, businessId?: string, onProgress?: (progress: number) => void, sensitive = false): Promise<FileResponse> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('businessType', businessType);
    if (businessId) {
      formData.append('businessId', businessId);
    }
    if (sensitive) {
      // 含密钥/凭据的文档：后端会写入私有 bucket 且不回传 URL
      formData.append('sensitive', 'true');
    }

    const { data: fileData } = await new Promise<ApiResponse<FileResponse>>((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          const progress = Math.round((event.loaded / event.total) * 100);
          onProgress(progress);
        }
      };

      xhr.onload = () => {
        // B5：与 handleResponse 对齐 —— 服务端续期时用 `X-New-Token` 下发新令牌，
        // 这里同样**只在本地认证模式**回写 localStorage（生产模式靠 Set-Cookie，不该碰 storage）。
        const newToken = xhr.getResponseHeader('X-New-Token');
        if (newToken && isLocalAuthMode()) {
          localStorage.setItem('authToken', newToken);
        }
        try {
          const response = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(response);
          } else {
            reject(new Error(response.message || `Upload failed with status ${xhr.status}`));
          }
        } catch (e) {
          reject(new Error(`Upload failed with status ${xhr.status}`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error'));

      xhr.open('POST', `${API_BASE_URL}/api/files/upload`);
      xhr.withCredentials = true;
      // B5：与 `getHeaders()` / `handleResponse` 同一套认证策略 —— 只有本地（跨端口开发）模式
      // 才从 localStorage 取 Bearer。生产模式用户名下可能残留一个过期 token，无条件带上会让
      // 一个本该由 cookie 正常认证的请求变成 401。
      if (isLocalAuthMode()) {
        const token = typeof window !== 'undefined' ? localStorage.getItem('authToken') : null;
        if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.send(formData);
    });

    if (!fileData) {
      throw new Error('Failed to upload file');
    }

    return fileData;
  }

  /**
   * 按业务类型查文件（**注意：后端最多返回最近 200 条**）。
   *
   * 后端对 `GET /api/files?businessType=...` 的结果做了封顶：超过 200 条的部分会被
   * **静默截断**，响应仍是数组、没有"还有更多"的标志。本函数当前**无调用方**；
   * 将来接入 UI 时，拿到 200 条（或接近 200 条）就必须提示「仅显示最近 200 条」，
   * 否则用户会以为看到的就是全部。需要完整列表请走分页端点（`getAllFiles` →
   * `/api/files/admin/list`，不受此封顶限制）。
   */
  async getFilesByBusinessType(businessType: string, businessId?: string): Promise<ApiResponse<FileResponse[]>> {
    let url = `${API_BASE_URL}/api/files?businessType=${encodeURIComponent(businessType)}`;
    if (businessId) {
      url += `&businessId=${encodeURIComponent(businessId)}`;
    }
    const response = await this.request(url, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<FileResponse[]>(response);
  }

  async deleteFile(id: number): Promise<ApiResponse<void>> {
    const response = await this.request(`${API_BASE_URL}/api/files/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    return this.handleResponse<void>(response);
  }

  /**
   * 取文件下载链接（ADMIN）。
   *
   * 非敏感文件返回公开地址；敏感文档（含密钥/凭据）返回**限时**预签名地址——私有 bucket
   * 里的对象没有可直接访问的地址，这里是唯一的读取入口，所以每次都要现取、不要缓存。
   */
  async getFileDownloadUrl(id: number): Promise<ApiResponse<DownloadUrlResponse>> {
    const response = await this.request(`${API_BASE_URL}/api/files/${id}/download-url`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<DownloadUrlResponse>(response);
  }

  // 系列字典（GET /api/series）返回 `SeriesResponse`（V9 起 series 的名称迁到 `series_translations`，
  // 与材质/安装方式的 `DictResponse` 拆开）。形状与前台 `lib/catalog.ts#SeriesItem` 一致
  // （`id`/`slug`/`translations`），故**直接复用那个类型**，避免这里再手抄一份"字段名对不上
  // 却不报错"的镜像——旧版就是手抄的 `{ id; name; nameEn?; slug?; description? }`，
  // 系列改名后它会静默返回 undefined。
  //
  // ⚠️ 返回类型用 `AdminSeriesItem`（= `SeriesItem` + `version`）：后台字典页编辑系列时要回传
  // `version`（乐观锁），而前台 `SeriesItem` 刻意丢掉了它（前台不编辑字典）。两者同形，
  // 只是管理端多一个令牌字段。
  async getSeries(): Promise<ApiResponse<AdminSeriesItem[]>> {
    const response = await this.request(`${API_BASE_URL}/api/series`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<AdminSeriesItem[]>(response);
  }

  /**
   * 管理端：系列列表（**含 draft 译文**，供翻译管理页校对）。
   *
   * <p>G1：公开 `GET /api/series` 恒过滤掉 draft，运营读不到草稿内容也就无法校对。
   * 本方法打 `GET /api/series/admin/list`（ADMIN、不过滤、不缓存）。
   */
  async getSeriesAdmin(): Promise<ApiResponse<AdminSeriesItem[]>> {
    const response = await this.request(`${API_BASE_URL}/api/series/admin/list`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<AdminSeriesItem[]>(response);
  }

  async getMaterials(): Promise<ApiResponse<DictItemResponse[]>> {
    const response = await this.request(`${API_BASE_URL}/api/materials`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<DictItemResponse[]>(response);
  }

  /**
   * 管理端：材质列表（含 draft 译文，且带回 `version`）。
   *
   * 公开 `GET /api/materials` 会抹掉乐观锁版本。字典页更新必须回传读取时的 version，
   * 缺了后端一律 409，所以编辑入口打 `GET /api/materials/admin/list`。
   */
  async getMaterialsAdmin(): Promise<ApiResponse<DictItemResponse[]>> {
    const response = await this.request(`${API_BASE_URL}/api/materials/admin/list`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<DictItemResponse[]>(response);
  }

  async getInstallationMethods(): Promise<ApiResponse<DictItemResponse[]>> {
    const response = await this.request(`${API_BASE_URL}/api/installation-methods`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<DictItemResponse[]>(response);
  }

  /**
   * 管理端：安装方式列表（含 draft 译文，且带回 `version`）。
   *
   * 与 `getMaterialsAdmin` 同因：公开读不再下发 version，字典页不能靠它做乐观锁。
   */
  async getInstallationMethodsAdmin(): Promise<ApiResponse<DictItemResponse[]>> {
    const response = await this.request(`${API_BASE_URL}/api/installation-methods/admin/list`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<DictItemResponse[]>(response);
  }

  // T03/T04：类目 / 风格系列 / 表面处理三个新字典（公开读，只回 reviewed 译文）。
  // 与 `getSeries`/`getMaterials` 同取向——形状直接复用契约收窄类型，不手抄。
  async getProductCategories(): Promise<ApiResponse<ProductCategoryItem[]>> {
    const response = await this.request(`${API_BASE_URL}/api/product-categories`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<ProductCategoryItem[]>(response);
  }

  async getProductStyles(): Promise<ApiResponse<ProductStyleItem[]>> {
    const response = await this.request(`${API_BASE_URL}/api/product-styles`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<ProductStyleItem[]>(response);
  }

  async getSurfaceFinishes(): Promise<ApiResponse<SurfaceFinishDictItem[]>> {
    const response = await this.request(`${API_BASE_URL}/api/surface-finishes`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<SurfaceFinishDictItem[]>(response);
  }

  // T05-B：三个字典的**管理端**读（`GET /admin/list`，含 draft 译文，不缓存）。
  //
  // 为什么字典页要用它而不是公开读：公开 `GET /api/product-categories`（及 styles/finishes）
  // 在控制器里 `stripUnreviewedTranslations`，只回 `review_status='reviewed'` 的译文行；
  // 运营在字典页要编辑的正是"还没校对/刚建"的条目，用公开读会**看不见草稿、改不动它**
  // （与 `getSeriesAdmin` 同因，见其注释）。`/admin/list` 回全部译文且带 `version`（乐观锁）。
  async getProductCategoriesAdmin(): Promise<ApiResponse<ProductCategoryItem[]>> {
    const response = await this.request(`${API_BASE_URL}/api/product-categories/admin/list`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<ProductCategoryItem[]>(response);
  }

  async getProductStylesAdmin(): Promise<ApiResponse<ProductStyleItem[]>> {
    const response = await this.request(`${API_BASE_URL}/api/product-styles/admin/list`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<ProductStyleItem[]>(response);
  }

  async getSurfaceFinishesAdmin(): Promise<ApiResponse<SurfaceFinishDictItem[]>> {
    const response = await this.request(`${API_BASE_URL}/api/surface-finishes/admin/list`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<SurfaceFinishDictItem[]>(response);
  }

  async checkCompanyCodeExists(companyCode: string): Promise<ApiResponse<boolean>> {
    const response = await this.request(`${API_BASE_URL}/api/products/check-code/${encodeURIComponent(companyCode)}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<boolean>(response);
  }

  async batchDeleteProducts(ids: number[]): Promise<ApiResponse<BatchDeleteResult>> {
    const response = await this.request(`${API_BASE_URL}/api/products/batch`, {
      method: 'DELETE',
      headers: this.getJsonHeaders(),
      body: JSON.stringify({ ids }),
    });
    return this.handleResponse<BatchDeleteResult>(response);
  }

  getExportUrl(search?: string, category?: string, seriesId?: number, categoryId?: number): string {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (category && category !== 'all') params.append('category', category);
    // KV-26：导出必须与页面筛选同一口径，否则「按系列/类目筛选后导出」拿到的是别的集合。
    if (seriesId) params.append('seriesId', String(seriesId));
    if (categoryId) params.append('categoryId', String(categoryId));
    return `${API_BASE_URL}/api/products/export?${params.toString()}`;
  }

  /**
   * 带鉴权把导出文件取成 blob。
   *
   * `window.open(url)` 不会带 Bearer 头，而导出端点是 ADMIN：本地鉴权模式下会直接
   * 401 并开出一个空白标签页（没有任何可见提示）。统一走这里：
   * Bearer 由 `getHeaders()` 补，Cookie 由 `request()` 的 `credentials: 'include'` 补。
   */
  private async downloadFile(url: string, fallbackName: string): Promise<{ blob: Blob; filename: string }> {
    const response = await this.request(url, { method: 'GET', headers: this.getHeaders() });
    if (!response.ok) {
      // 错误体是统一的 ApiResponse JSON；解析失败也要给出可见文案（不能静默）。
      const body = await response.json().catch(() => null) as { message?: string; code?: string } | null;
      throw new ApiError(body?.message || '导出失败', response.status, body?.code);
    }
    // 文件名优先取后端 `Content-Disposition`（含 RFC 5987 的 filename*），否则用约定名。
    const disposition = response.headers.get('Content-Disposition') ?? '';
    const matched = /filename\*=UTF-8''([^;]+)/i.exec(disposition)
      ?? /filename=["']?([^"';]+)["']?/i.exec(disposition);
    let filename = fallbackName;
    if (matched?.[1]) {
      const raw = matched[1].trim();
      try { filename = decodeURIComponent(raw); } catch { filename = raw; }
    }
    return { blob: await response.blob(), filename };
  }

  downloadProductsCsv(search?: string, category?: string, seriesId?: number, categoryId?: number): Promise<{ blob: Blob; filename: string }> {
    return this.downloadFile(this.getExportUrl(search, category, seriesId, categoryId), 'products.csv');
  }

  downloadContactsCsv(status?: string): Promise<{ blob: Blob; filename: string }> {
    // KV-26：导出跟随当前状态标签；'all' / 空值仍导出全量。
    const params = new URLSearchParams();
    if (status && status !== 'all') params.append('status', status);
    // 查询串统一拼在 "?" 之后（与产品导出同一形态）：契约守卫会从源码抽取端点字面量，
    // 把插值紧贴在路径后面会被抽成一个不存在的假端点（注释里也不要写这种模板）。
    return this.downloadFile(
      `${API_BASE_URL}/api/contacts/export?${params.toString()}`,
      'contacts.csv',
    );
  }

  // ====== 字典管理 ======

  async createSeries(data: SeriesCreateRequest): Promise<ApiResponse<AdminSeriesItem>> {
    const r = await this.request(`${API_BASE_URL}/api/series`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<AdminSeriesItem>(r);
  }
  async updateSeries(id: number, data: SeriesUpdateRequest): Promise<ApiResponse<AdminSeriesItem>> {
    const r = await this.request(`${API_BASE_URL}/api/series/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<AdminSeriesItem>(r);
  }
  async deleteSeries(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/series/${id}`, { method: 'DELETE', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  async createMaterial(data: Record<string, string>): Promise<ApiResponse<DictItemResponse>> {
    const r = await this.request(`${API_BASE_URL}/api/materials`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<DictItemResponse>(r);
  }
  async updateMaterial(id: number, data: Record<string, string | number>): Promise<ApiResponse<DictItemResponse>> {
    const r = await this.request(`${API_BASE_URL}/api/materials/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<DictItemResponse>(r);
  }
  async deleteMaterial(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/materials/${id}`, { method: 'DELETE', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  async createInstallMethod(data: Record<string, string>): Promise<ApiResponse<DictItemResponse>> {
    const r = await this.request(`${API_BASE_URL}/api/installation-methods`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<DictItemResponse>(r);
  }
  async updateInstallMethod(id: number, data: Record<string, string | number>): Promise<ApiResponse<DictItemResponse>> {
    const r = await this.request(`${API_BASE_URL}/api/installation-methods/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<DictItemResponse>(r);
  }
  async deleteInstallMethod(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/installation-methods/${id}`, { method: 'DELETE', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  // ====== T05-B：类目 / 风格系列 / 表面处理三个新字典的写接口 ======
  //
  // 三者共用 `TaxonomyDictRequest`（`code` 单列 + `translations` 多语言表），端点前缀不同。
  // 创建返回 201 + 该条目；更新需回传 `version`（乐观锁）；删除返回 200。

  async createProductCategory(data: TaxonomyDictCreateRequest): Promise<ApiResponse<ProductCategoryItem>> {
    const r = await this.request(`${API_BASE_URL}/api/product-categories`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<ProductCategoryItem>(r);
  }
  async updateProductCategory(id: number, data: TaxonomyDictUpdateRequest): Promise<ApiResponse<ProductCategoryItem>> {
    const r = await this.request(`${API_BASE_URL}/api/product-categories/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<ProductCategoryItem>(r);
  }
  async deleteProductCategory(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/product-categories/${id}`, { method: 'DELETE', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  async createProductStyle(data: TaxonomyDictCreateRequest): Promise<ApiResponse<ProductStyleItem>> {
    const r = await this.request(`${API_BASE_URL}/api/product-styles`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<ProductStyleItem>(r);
  }
  async updateProductStyle(id: number, data: TaxonomyDictUpdateRequest): Promise<ApiResponse<ProductStyleItem>> {
    const r = await this.request(`${API_BASE_URL}/api/product-styles/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<ProductStyleItem>(r);
  }
  async deleteProductStyle(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/product-styles/${id}`, { method: 'DELETE', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  async createSurfaceFinish(data: TaxonomyDictCreateRequest): Promise<ApiResponse<SurfaceFinishDictItem>> {
    const r = await this.request(`${API_BASE_URL}/api/surface-finishes`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<SurfaceFinishDictItem>(r);
  }
  async updateSurfaceFinish(id: number, data: TaxonomyDictUpdateRequest): Promise<ApiResponse<SurfaceFinishDictItem>> {
    const r = await this.request(`${API_BASE_URL}/api/surface-finishes/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<SurfaceFinishDictItem>(r);
  }
  async deleteSurfaceFinish(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/surface-finishes/${id}`, { method: 'DELETE', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  async copyProduct(id: number): Promise<ApiResponse<ProductResponse>> {
    const r = await this.request(`${API_BASE_URL}/api/products/${id}/copy`, { method: 'POST', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  // ====== 用户管理 ======

  /**
   * @param status 审核状态。`pending` 只看待审核，`enabled` 只看已启用，省略为全部。
   *               过滤在服务端完成；不要再对当前页的 `enabled` 做本地筛选。
   */
  async getUsers(page: number = 0, size: number = 20, search?: string, status?: 'pending' | 'enabled' | 'all'): Promise<ApiResponse<PageResponse<UserResponse>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    const r = await this.request(`${API_BASE_URL}/api/admin/users?${params.toString()}`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse(r);
  }
  async updateUserStatus(id: number, enabled: boolean): Promise<ApiResponse<UserResponse>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/users/${id}/status`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify({ enabled }) });
    return this.handleResponse(r);
  }
  /**
   * 待审核用户数（OP-127）。
   *
   * ⚠️ 路径是 `/pending-count` 而**不是** `/pending`：控制器里同时存在 `/{id}`，
   * 单段字面量与之并存要赌 Spring 的路径匹配优先级，而 `/pending` 看起来完全像个合法 id。
   */
  async getPendingUserCount(): Promise<ApiResponse<number>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/users/pending-count`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse(r);
  }
  async updateUserRole(id: number, role: string): Promise<ApiResponse<UserResponse>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/users/${id}/role`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify({ role }) });
    return this.handleResponse(r);
  }
  async resetUserPassword(id: number, newPassword: string): Promise<ApiResponse<UserResponse>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/users/${id}/password`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify({ newPassword }) });
    return this.handleResponse(r);
  }

  // ====== 系统设置 ======

  async getSettings(group?: string): Promise<ApiResponse<SettingsResponse>> {
    const params = group ? `?group=${encodeURIComponent(group)}` : '';
    const r = await this.request(`${API_BASE_URL}/api/admin/settings${params}`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  async updateSettings(settings: Record<string, string>): Promise<ApiResponse<SettingsResponse>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/settings`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify({ settings }) });
    return this.handleResponse(r);
  }

  async getPublicSettings(): Promise<ApiResponse<SettingsResponse>> {
    const r = await this.request(`${API_BASE_URL}/api/public/settings`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  /**
   * 审核邮件配置。密码只回掩码，不会带回明文。
   * 同时回配置文件是否可写，页面据此提前提示保存会失败。
   */
  async getMailConfig(): Promise<ApiResponse<MailConfig>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/mail/config`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<MailConfig>(r);
  }

  /** 写入本机配置文件并立即进入内存。空白密码不会被当成新密码。 */
  async updateMailConfig(body: MailConfigUpdate): Promise<ApiResponse<MailConfig>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/mail/config`, {
      method: 'PUT',
      headers: this.getJsonHeaders(),
      body: JSON.stringify(body),
    });
    return this.handleResponse<MailConfig>(r);
  }

  // ====== 操作日志 ======

  async getOperationLogs(page: number = 0, size: number = 20, action?: string, targetType?: string): Promise<ApiResponse<PageResponse<OperationLogEntry>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (action) params.append('action', action);
    if (targetType) params.append('targetType', targetType);
    const r = await this.request(`${API_BASE_URL}/api/admin/logs?${params.toString()}`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse<PageResponse<OperationLogEntry>>(r);
  }

  // ====== 案例/新闻 CMS ======
  //
  // ⚠️ 这 7 个方法的返回/入参此前是 `unknown`，页面靠 `as CaseItem[]` 把断点补回来 ——
  //    后端 `CaseResponse` 改字段名时 `tsc` 全绿、运营看到空白列。现在形状来自
  //    `lib/contract.ts` 的 `CaseItem` / `NewsItem` / `OperationLogEntry`。
  //
  // ⚠️ 写请求**直接**用契约的 `CaseRequest` / `NewsRequest`：新建与更新共用同一个 schema，
  //    `version` 在其中是可选。这里不像 `ProductUpdateRequest` 那样把它补成必填 —— 列表响应
  //    里的 `version` 本身也是可选的，补成必填只会把一处断言推进每个调用方；而漏传时后端
  //    `VersionGuard` 一律 409 并把原因写在 `message` 里（页面如实显示），失败是响亮的。

  async getCases(page: number = 0, size: number = 20, search?: string): Promise<ApiResponse<PageResponse<CaseItem>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (search) params.append('search', search);
    const r = await this.request(`${API_BASE_URL}/api/admin/cases?${params.toString()}`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse<PageResponse<CaseItem>>(r);
  }
  async createCase(data: Schemas['CaseRequest']): Promise<ApiResponse<CaseItem>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/cases`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<CaseItem>(r);
  }
  async updateCase(id: number, data: Schemas['CaseRequest']): Promise<ApiResponse<CaseItem>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/cases/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<CaseItem>(r);
  }
  async deleteCase(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/cases/${id}`, { method: 'DELETE', headers: this.getHeaders() });
    return this.handleResponse(r);
  }
  /** 管理端「已删除」列表（`GET /api/admin/cases/deleted`）。 */
  async getDeletedCases(page: number = 0, size: number = 20, search?: string): Promise<ApiResponse<PageResponse<CaseItem>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (search) params.append('search', search);
    const r = await this.request(`${API_BASE_URL}/api/admin/cases/deleted?${params.toString()}`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse<PageResponse<CaseItem>>(r);
  }
  /** 从「已删除」恢复（`POST /api/admin/cases/{id}/restore`）。只清 deletedAt。 */
  async restoreCase(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/cases/${id}/restore`, { method: 'POST', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  async getNews(page: number = 0, size: number = 20, search?: string): Promise<ApiResponse<PageResponse<NewsItem>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (search) params.append('search', search);
    const r = await this.request(`${API_BASE_URL}/api/admin/news?${params.toString()}`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse<PageResponse<NewsItem>>(r);
  }
  async createNews(data: Schemas['NewsRequest']): Promise<ApiResponse<NewsItem>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/news`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<NewsItem>(r);
  }
  async updateNews(id: number, data: Schemas['NewsRequest']): Promise<ApiResponse<NewsItem>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/news/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse<NewsItem>(r);
  }
  async deleteNews(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/news/${id}`, { method: 'DELETE', headers: this.getHeaders() });
    return this.handleResponse(r);
  }
  /** 管理端「已删除」列表（`GET /api/admin/news/deleted`）。 */
  async getDeletedNews(page: number = 0, size: number = 20, search?: string): Promise<ApiResponse<PageResponse<NewsItem>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (search) params.append('search', search);
    const r = await this.request(`${API_BASE_URL}/api/admin/news/deleted?${params.toString()}`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse<PageResponse<NewsItem>>(r);
  }
  /** 从「已删除」恢复（`POST /api/admin/news/{id}/restore`）。只清 deletedAt。 */
  async restoreNews(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/news/${id}/restore`, { method: 'POST', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  // ====== 文件库 ======

  async getAllFiles(page: number = 0, size: number = 20, search?: string, type?: string): Promise<ApiResponse<PageResponse<FileResponse>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (search) params.append('search', search);
    if (type) params.append('type', type);
    const r = await this.request(`${API_BASE_URL}/api/files/admin/list?${params.toString()}`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  // ====== 机翻 / 校对（后台翻译管理页）======

  /** 当前 provider 概览（`enabled` / `activeProvider` / `model`）。不返回 api-key。 */
  async getTranslationProviders(): Promise<ApiResponse<TranslationProviders>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/translations/providers`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<TranslationProviders>(r);
  }

  /**
   * 机翻配置（key **只回掩码**，永不下发明文）。
   *
   * 同时回 `settingsFile` / `settingsFileWritable`：页面据此提前提示"这台机器写不了配置文件"，
   * 而不是等运维填完 key 点保存才吃 400。
   */
  async getTranslationConfig(): Promise<ApiResponse<TranslationConfig>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/translations/config`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<TranslationConfig>(r);
  }

  /**
   * 修改机翻配置：后端写盘后**立即生效**（不重启后端）。
   *
   * 部分更新语义：只传改过的字段。`apiKey` 留空 = 不改；
   * 清除必须显式 `clearApiKey: true` 且 `enabled: false`，否则 400。
   */
  async updateTranslationConfig(body: TranslationConfigUpdate): Promise<ApiResponse<TranslationConfig>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/translations/config`, {
      method: 'PUT',
      headers: this.getJsonHeaders(),
      body: JSON.stringify(body),
    });
    return this.handleResponse<TranslationConfig>(r);
  }

  /**
   * 用当前配置发一次最小请求（1 字段 1 语言，约几十 token，**会真花钱**）。
   *
   * 失败也是 HTTP 200：`ok=false` + 上游原文（`401 Invalid API key` / `402 Insufficient Balance`）。
   * 别把它当业务失败去 catch——要读 `ok`。
   */
  async testTranslationConfig(): Promise<ApiResponse<TranslationConfigTestResult>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/translations/config/test`, {
      method: 'POST',
      headers: this.getHeaders(),
    });
    return this.handleResponse<TranslationConfigTestResult>(r);
  }

  /**
   * 生成机翻草稿。
   *
   * ⚠️ **`force` 不改变目标集合**：`false` 与 `true` 都会「填缺失 + 重译 draft」，
   * 已 `reviewed` 的语言一律跳过（会出现在返回的 `skippedReviewed` 里）。
   * 参数只表达调用意图——UI 用它决定「生成机翻」与「强制重译」是否二次确认。
   * 不要据此认为 `force=false` 会保留草稿：它同样会覆盖。
   *
   * <p>失败语义（前端要分文案展示，别笼统"操作失败"）：未启用 → 503
   * `TRANSLATION_NOT_CONFIGURED`；同实体并发 → 409；`lang` 不在白名单 → 400。
   */
  async generateTranslations(
    entityType: TranslationEntityType,
    id: number,
    force: boolean = false,
  ): Promise<ApiResponse<TranslationGenerationResult>> {
    const r = await this.request(
      `${API_BASE_URL}/api/admin/translations/${entityType}/${id}/generate?force=${force}`,
      { method: 'POST', headers: this.getHeaders() },
    );
    return this.handleResponse<TranslationGenerationResult>(r);
  }

  /**
   * 逐语言校对通过 / 撤销：`approved=true` → reviewed；`false` → draft。
   *
   * 返回体**随 `entityType` 变**（后端回 `fetchAdminResponse(...)`，即该实体的管理端形状），
   * 故这里写成联合而不是 `unknown`——真要读 `data` 的人必须先按 `entityType` 收窄，
   * 而不是一句断言关掉检查。当前无消费方读它（页面只判 `success` 后刷新列表）。
   */
  async reviewTranslation(
    entityType: TranslationEntityType,
    id: number,
    lang: string,
    approved: boolean,
  ): Promise<ApiResponse<AdminProductItem | AdminSeriesItem | NewsItem | CaseItem>> {
    const r = await this.request(
      `${API_BASE_URL}/api/admin/translations/${entityType}/${id}/${lang}/review`,
      { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify({ approved }) },
    );
    return this.handleResponse(r);
  }
}

export const apiClient = new ApiClient();
export type { ApiResponse, LoginRequest, RegisterRequest, UserResponse, LoginResponse, ProductResponse, ProductCreateRequest, ProductUpdateRequest, SeriesCreateRequest, SeriesUpdateRequest, DictItemResponse, ContactResponse, ContactCreateRequest, ContactReplyRequest, PageResponse, FileResponse, BatchUploadResponse, DownloadUrlResponse, SettingsResponse, SettingItem, ProductCategoryItem, ProductStyleItem, SurfaceFinishDictItem, ProductMaterialItem, ProductFinishItem, ProductVariantItem, ProductImageItem };
