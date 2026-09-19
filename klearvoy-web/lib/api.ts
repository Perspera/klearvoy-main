import i18n from '../i18n';
import { resolveLocalAuthMode } from './authMode';
import type { ContactFormData } from './contact-form';
// 类型来源：后端 OpenAPI 契约的生成产物（OP-77）。改契约后跑 `npm run contract:pull`
// 再 `npm run contract:gen`；`lib/api-contract.test.ts` 会拦住"改了快照忘了重生成"。
// `Schemas`/`Contract` 这些公共原语在 `lib/contract.ts`（那个模块**只有类型**，
// 见其文件头：三份 DTO 镜像也要用，而它们不能被拖进本模块的运行时副作用里）。
import type { AssertTrue, Contract, IsAssignable, Schemas } from './contract';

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
 */
type ApiResponse<T> = Contract<Schemas['ApiResponseProductResponse'], 'success' | 'message'> & {
  data?: T;
};

/** 契约里 `email`/`password` 已是必填（`@NotBlank` + `@Email`），直接用。 */
type LoginRequest = Schemas['LoginRequest'];

type RegisterRequest = Schemas['RegisterRequest'];

type UserResponse = Contract<
  Schemas['UserResponse'],
  'id' | 'email' | 'name' | 'role' | 'createdAt'
>;

/**
 * 产品条目（公开读与管理端共用）。
 *
 * 第二个类型参数列的是**"键一定在响应里"**的字段——与"值可能为 null"是两件事：
 * `subtype`/`imagePath`/`seriesNameEn`/`seriesSlug`/`updatedAt` 都在列表里，
 * 因为 `ProductResponse` 没有类级 `@JsonInclude(NON_NULL)`，它们会以 `null` 出现而不是消失。
 *
 * 依据是数据库约束（`V1__baseline.sql` 的 products 建表语句 + V2 给 series 加的两列）：
 * - NOT NULL → 一定是字符串：`companyCode`/`nameCn`/`nameEn`/`installationMethod`/`material`；
 * - `installationMethodName`/`materialName` 也一定在：`fromEntity` 查不到字典时回退成代码本身，
 *   而代码列是 NOT NULL；
 * - `images` 也一定在且恒为数组：`parseImagePaths` 把 null/空串折成 `[]`；
 * - 其余（`subtype`/`remark`/`imagePath`/`seriesNameEn`/`seriesSlug`/`updatedAt`）**可空但键在**。
 *
 * ⚠️ 这份清单与 `lib/catalog.ts` 的 `CatalogProduct` 必须一致（后者是公开读的子集，
 * 只是去掉了 `status`/`creator`/`remark`/`version` 与两个时间戳）。两边不一致的症状是
 * "同一个后端字段在管理端是必填、在前台是可空"，而且只在把一份对象传给另一边的函数时才报错，
 * 很难一眼看出根因——本轮就是靠 `tsc` 撞出来的。
 */
type ProductResponse = Contract<
  Schemas['ProductResponse'],
  | 'id'
  | 'companyCode'
  | 'nameCn'
  | 'nameEn'
  | 'installationMethod'
  | 'installationMethodName'
  | 'material'
  | 'materialName'
  | 'seriesId'
  | 'seriesName'
  | 'seriesNameEn'
  | 'seriesSlug'
  | 'subtype'
  | 'imagePath'
  | 'images'
  | 'createdAt'
  | 'updatedAt'
>;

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

type LoginResponse = Omit<
  Contract<Schemas['LoginResponse'], 'accessToken' | 'tokenType'>,
  'user'
> & {
  user: UserResponse;
};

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
      throw new Error(this.translateErrorCode('INVALID_RESPONSE'));
    }
    if (!response.ok) {
      const body = (data ?? {}) as { message?: string; description?: string; data?: Record<string, string> };
      // Try i18n translation first, then backend description, then raw code
      const translated = this.translateErrorCode(body.message ?? '');      const isUntranslated = translated === body.message || translated.startsWith('auth.errors.');
      const message = !isUntranslated ? translated : body.description || body.message || this.translateErrorCode('REQUEST_FAILED');
      // Translate field-level validation errors if present
      if (body.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
        const translatedData: Record<string, string> = {};
        for (const [field, errorCode] of Object.entries(body.data)) {
          translatedData[field] = this.translateErrorCode(errorCode as string);
        }
        body.data = translatedData;
      }
      throw new Error(message);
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

  async sendContactForm(formData: ContactFormData): Promise<ApiResponse<unknown>> {
    const response = await this.request(`${API_BASE_URL}/api/contacts`, {
      method: 'POST',
      headers: this.getJsonHeaders(),
      body: JSON.stringify(formData),
    });
    return this.handleResponse<unknown>(response);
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

  /** 管理端：产品分页列表（返回含 status/creator/remark 的完整字段） */
  async getAdminProducts(
    page: number = 0,
    size: number = 20,
    search?: string,
    category?: string,
    sortBy: string = 'createdAt',
    sortDir: string = 'desc',
  ): Promise<ApiResponse<PageResponse<ProductResponse>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size), sortBy, sortDir });
    if (search) params.append('search', search);
    if (category && category !== 'all') params.append('category', category);
    const response = await this.request(`${API_BASE_URL}/api/products/admin/list?${params.toString()}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<PageResponse<ProductResponse>>(response);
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

  // Contact Form APIs
  async getContacts(page: number = 0, size: number = 20): Promise<ApiResponse<PageResponse<ContactResponse>>> {
    const response = await this.request(`${API_BASE_URL}/api/contacts?page=${page}&size=${size}`, {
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
    const response = await this.request(`${API_BASE_URL}/api/contacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formData),
    });
    return this.handleResponse<ContactResponse>(response);
  }

  // File Upload APIs（OP-31）：presigned-url / confirm 的客户端封装此前是零调用方的死代码，
  // 且对应后端端点已收紧为 ADMIN——直传链路当前无前端使用场景，删除以免误用。上传走下方 uploadFile。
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
      const token = typeof window !== 'undefined' ? localStorage.getItem('authToken') : null;
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.send(formData);
    });

    if (!fileData) {
      throw new Error('Failed to upload file');
    }

    return fileData;
  }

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

  // nameEn/slug 来自后端 DictResponse（V2 迁移新增，OP-06）：`?series=<slug>` 过滤与
  // 多语言标签都要用它们。此前类型只声明了 id/name/description，调用方只能靠 unknown 双重断言绕过。
  async getSeries(): Promise<
    ApiResponse<{ id: number; name: string; nameEn?: string | null; slug?: string | null; description?: string }[]>
  > {
    const response = await this.request(`${API_BASE_URL}/api/series`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<{ id: number; name: string; description?: string }[]>(response);
  }

  async getMaterials(): Promise<ApiResponse<{ code: string; name: string }[]>> {
    const response = await this.request(`${API_BASE_URL}/api/materials`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<{ code: string; name: string }[]>(response);
  }

  async getInstallationMethods(): Promise<ApiResponse<{ code: string; name: string }[]>> {
        const response = await this.request(`${API_BASE_URL}/api/installation-methods`, {
            method: 'GET',
            headers: this.getHeaders(),
        });
        return this.handleResponse<{ code: string; name: string }[]>(response);
    }

    async checkCompanyCodeExists(companyCode: string): Promise<ApiResponse<boolean>> {
        const response = await this.request(`${API_BASE_URL}/api/products/check-code/${encodeURIComponent(companyCode)}`, {
            method: 'GET',
            headers: this.getHeaders(),
        });
        return this.handleResponse<boolean>(response);
    }

    async batchDeleteProducts(ids: number[]): Promise<ApiResponse<void>> {
        const response = await this.request(`${API_BASE_URL}/api/products/batch`, {
            method: 'DELETE',
            headers: this.getJsonHeaders(),
            body: JSON.stringify({ ids }),
        });
        return this.handleResponse<void>(response);
    }

    getExportUrl(search?: string, category?: string): string {
        const params = new URLSearchParams();
        if (search) params.append('search', search);
        if (category && category !== 'all') params.append('category', category);
        return `${API_BASE_URL}/api/products/export?${params.toString()}`;
    }

    // ====== 字典管理 ======

    async createSeries(data: Record<string, string>): Promise<ApiResponse<unknown>> {
        const r = await this.request(`${API_BASE_URL}/api/series`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
        return this.handleResponse(r);
    }
    async updateSeries(id: number, data: Record<string, string | number>): Promise<ApiResponse<unknown>> {
        const r = await this.request(`${API_BASE_URL}/api/series/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
        return this.handleResponse(r);
    }
    async deleteSeries(id: number): Promise<ApiResponse<void>> {
        const r = await this.request(`${API_BASE_URL}/api/series/${id}`, { method: 'DELETE', headers: this.getHeaders() });
        return this.handleResponse(r);
    }

    async createMaterial(data: Record<string, string>): Promise<ApiResponse<unknown>> {
        const r = await this.request(`${API_BASE_URL}/api/materials`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
        return this.handleResponse(r);
    }
    async updateMaterial(id: number, data: Record<string, string | number>): Promise<ApiResponse<unknown>> {
        const r = await this.request(`${API_BASE_URL}/api/materials/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
        return this.handleResponse(r);
    }
    async deleteMaterial(id: number): Promise<ApiResponse<void>> {
        const r = await this.request(`${API_BASE_URL}/api/materials/${id}`, { method: 'DELETE', headers: this.getHeaders() });
        return this.handleResponse(r);
    }

    async createInstallMethod(data: Record<string, string>): Promise<ApiResponse<unknown>> {
        const r = await this.request(`${API_BASE_URL}/api/installation-methods`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
        return this.handleResponse(r);
    }
    async updateInstallMethod(id: number, data: Record<string, string | number>): Promise<ApiResponse<unknown>> {
        const r = await this.request(`${API_BASE_URL}/api/installation-methods/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
        return this.handleResponse(r);
    }
    async deleteInstallMethod(id: number): Promise<ApiResponse<void>> {
        const r = await this.request(`${API_BASE_URL}/api/installation-methods/${id}`, { method: 'DELETE', headers: this.getHeaders() });
        return this.handleResponse(r);
    }

    async copyProduct(id: number): Promise<ApiResponse<ProductResponse>> {
    const r = await this.request(`${API_BASE_URL}/api/products/${id}/copy`, { method: 'POST', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  // ====== 用户管理 ======

    async getUsers(page: number = 0, size: number = 20, search?: string): Promise<ApiResponse<PageResponse<UserResponse>>> {
        const params = new URLSearchParams({ page: String(page), size: String(size) });
        if (search) params.set('search', search);
        const r = await this.request(`${API_BASE_URL}/api/admin/users?${params.toString()}`, { method: 'GET', headers: this.getHeaders() });
        return this.handleResponse(r);
    }
    async updateUserStatus(id: number, enabled: boolean): Promise<ApiResponse<UserResponse>> {
        const r = await this.request(`${API_BASE_URL}/api/admin/users/${id}/status`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify({ enabled }) });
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

  // ====== 操作日志 ======

  async getOperationLogs(page: number = 0, size: number = 20, action?: string, targetType?: string): Promise<ApiResponse<PageResponse<unknown>>> {
    const params = new URLSearchParams({ page: String(page), size: String(size) });
    if (action) params.append('action', action);
    if (targetType) params.append('targetType', targetType);
    const r = await this.request(`${API_BASE_URL}/api/admin/logs?${params.toString()}`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  // ====== 案例/新闻 CMS ======

  async getCases(page: number = 0, size: number = 20): Promise<ApiResponse<PageResponse<unknown>>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/cases?page=${page}&size=${size}`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse(r);
  }
  async getPublicCases(): Promise<ApiResponse<unknown[]>> {
    const r = await this.request(`${API_BASE_URL}/api/public/cases`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse(r);
  }
  async createCase(data: unknown): Promise<ApiResponse<unknown>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/cases`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse(r);
  }
  async updateCase(id: number, data: unknown): Promise<ApiResponse<unknown>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/cases/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse(r);
  }
  async deleteCase(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/cases/${id}`, { method: 'DELETE', headers: this.getHeaders() });
    return this.handleResponse(r);
  }

  async getNews(page: number = 0, size: number = 20): Promise<ApiResponse<PageResponse<unknown>>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/news?page=${page}&size=${size}`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse(r);
  }
  async getPublicNews(): Promise<ApiResponse<unknown[]>> {
    const r = await this.request(`${API_BASE_URL}/api/public/news`, { method: 'GET', headers: this.getHeaders() });
    return this.handleResponse(r);
  }
  async createNews(data: unknown): Promise<ApiResponse<unknown>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/news`, { method: 'POST', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse(r);
  }
  async updateNews(id: number, data: unknown): Promise<ApiResponse<unknown>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/news/${id}`, { method: 'PUT', headers: this.getJsonHeaders(), body: JSON.stringify(data) });
    return this.handleResponse(r);
  }
  async deleteNews(id: number): Promise<ApiResponse<void>> {
    const r = await this.request(`${API_BASE_URL}/api/admin/news/${id}`, { method: 'DELETE', headers: this.getHeaders() });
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
}

export const apiClient = new ApiClient();
export type { ApiResponse, LoginRequest, RegisterRequest, UserResponse, LoginResponse, ProductResponse, ProductCreateRequest, ProductUpdateRequest, ContactResponse, ContactCreateRequest, ContactReplyRequest, PageResponse, FileResponse, BatchUploadResponse, DownloadUrlResponse, SettingsResponse, SettingItem };
