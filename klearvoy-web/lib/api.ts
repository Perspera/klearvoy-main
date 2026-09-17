import i18n from '../i18n';
import { resolveLocalAuthMode } from './authMode';
import type { ContactFormData } from './contact-form';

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

interface ApiResponse<T> {
  success: boolean;
  message: string;
  data?: T;
}

interface LoginRequest {
  email: string;
  password: string;
}

interface RegisterRequest {
  email: string;
  password: string;
  name: string;
  phone?: string;
  company?: string;
  country?: string;
  position?: string;
  source?: string;
}

interface UserResponse {
  id: number;
  email: string;
  name: string;
  phone?: string;
  company?: string;
  country?: string;
  position?: string;
  role: string;
  enabled?: boolean;
  createdAt: string;
}

interface ProductResponse {
  id: number;
  companyCode: string;
  nameCn: string;
  nameEn: string;
  installationMethod: string;
  installationMethodName?: string;
  material: string;
  materialName?: string;
  seriesId: number;
  seriesName: string;
  /**
   * 系列的英文名与 slug（OP-06 起后端 `ProductResponse` 就返回了，这里此前漏声明）。
   *
   * 漏声明的代价不是报错而是**绕过类型**：调用方想按 slug 过滤/拼链接时编译不过，
   * 只能写 `as unknown as` 双重断言（`getSeries` 那处就发生过），于是类型系统在最需要
   * 它的地方被关掉了。两者都可空——旧数据没有 slug，取值一律走 `lib/catalog.ts` 的
   * `seriesKeyFromProduct` / `seriesLabelFromProduct`（内部已 `?? ''` 兜底）。
   */
  seriesNameEn?: string | null;
  seriesSlug?: string | null;
  subtype: string;
  /** 内部字段：仅管理端接口返回（公开接口不包含） */
  status?: string;
  creator?: string;
  remark?: string;
  imagePath: string;
  images?: string[];
  createdAt: string;
  updatedAt: string;
  /** 乐观锁版本号（仅管理端接口返回）：更新时必须原样回传，见 ProductUpdateRequest.version */
  version?: number;
}

interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
  first: boolean;
  last: boolean;
  empty: boolean;
}

interface ProductCreateRequest {
  companyCode: string;
  nameCn: string;
  nameEn: string;
  installationMethod: string;
  material: string;
  seriesId: number;
  subtype: string;
  status?: string;
  creator?: string;
  remark?: string;
  imagePath?: string;
  imagePaths?: string[];
}

interface ProductUpdateRequest {
  /** 读取该产品时响应里的 version，必填（后端缺失或不一致一律 409） */
  version: number;
  companyCode?: string;
  nameCn?: string;
  nameEn?: string;
  installationMethod?: string;
  material?: string;
  seriesId?: number;
  subtype?: string;
  status?: string;
  remark?: string;
  imagePath?: string;
  imagePaths?: string[];
}

interface ContactResponse {
  id: number;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  subject?: string;
  message: string;
  status: string;
  adminReply?: string;
  createdAt: string;
  updatedAt: string;
}

interface ContactCreateRequest {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  subject?: string;
  message: string;
}

interface ContactReplyRequest {
  adminReply?: string;
  status?: string;
}

interface FileResponse {
  id: number;
  originalName: string;
  fileName: string;
  /** 敏感文件为 null——它存私有区，只能通过 `getDownloadUrl` 换取限时链接。 */
  fileUrl: string | null;
  filePath: string;
  fileType: string;
  businessType: string;
  businessId?: string;
  fileSize: number;
  suffix: string;
  uploaderId?: number;
  uploaderName?: string;
  /** 是否敏感（含密钥/凭据的文档）。 */
  sensitive?: boolean;
  createdAt: string;
  updatedAt?: string;
}

interface DownloadUrlResponse {
  url: string;
  /** true = 限时预签名链接，过期即失效。 */
  presigned: boolean;
  expiresInSeconds?: number;
}

interface BatchUploadResponse {
  successCount: number;
  failCount: number;
  successFiles: FileResponse[];
  failFiles: string[];
}

interface SettingsResponse {
  groups: Record<string, SettingItem[]>;
}

interface SettingItem {
  key: string;
  value: string;
  type: string;
  group: string;
  label: string;
  description: string;
  updatedAt: string;
}

interface LoginResponse {
  accessToken: string;
  tokenType: string;
  user: UserResponse;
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
