
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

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
}

interface UserResponse {
  id: number;
  email: string;
  name: string;
  phone?: string;
  company?: string;
  role: string;
  createdAt: string;
}

interface ProductResponse {
  id: number;
  companyCode: string;
  nameCn: string;
  nameEn: string;
  installationMethod: string;
  material: string;
  seriesId: number;
  seriesName: string;
  subtype: string;
  status: string;
  creator: string;
  remark: string;
  imagePath: string;
  createdAt: string;
  updatedAt: string;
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
}

interface ProductUpdateRequest {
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
}

interface LoginResponse {
  accessToken: string;
  tokenType: string;
  user: UserResponse;
}

class ApiClient {
  private getHeaders(): Record<string, string> {
    const token = typeof window !== 'undefined' ? localStorage.getItem('authToken') : null;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  private async handleResponse<T>(response: Response): Promise<ApiResponse<T>> {
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.message || 'Request failed');
    }
    return data;
  }

  async register(request: RegisterRequest): Promise<ApiResponse<UserResponse>> {
    const response = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(request),
    });
    return this.handleResponse<UserResponse>(response);
  }

  async login(request: LoginRequest): Promise<ApiResponse<LoginResponse>> {
    const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(request),
    });
    return this.handleResponse<LoginResponse>(response);
  }

  async getCurrentUser(): Promise<ApiResponse<UserResponse>> {
    const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<UserResponse>(response);
  }

  async sendContactForm(formData: any): Promise<ApiResponse<any>> {
    const response = await fetch(`${API_BASE_URL}/api/contact`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(formData),
    });
    return this.handleResponse<any>(response);
  }

  async getProducts(page: number = 0, size: number = 100): Promise<ApiResponse<PageResponse<ProductResponse>>> {
    const response = await fetch(`${API_BASE_URL}/api/products?page=${page}&size=${size}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<PageResponse<ProductResponse>>(response);
  }

  async getProductById(id: number): Promise<ApiResponse<ProductResponse>> {
    const response = await fetch(`${API_BASE_URL}/api/products/${id}`, {
      method: 'GET',
      headers: this.getHeaders(),
    });
    return this.handleResponse<ProductResponse>(response);
  }

  async createProduct(request: ProductCreateRequest): Promise<ApiResponse<ProductResponse>> {
    const response = await fetch(`${API_BASE_URL}/api/products`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(request),
    });
    return this.handleResponse<ProductResponse>(response);
  }

  async updateProduct(id: number, request: ProductUpdateRequest): Promise<ApiResponse<ProductResponse>> {
    const response = await fetch(`${API_BASE_URL}/api/products/${id}`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: JSON.stringify(request),
    });
    return this.handleResponse<ProductResponse>(response);
  }

  async deleteProduct(id: number): Promise<ApiResponse<void>> {
    const response = await fetch(`${API_BASE_URL}/api/products/${id}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    return this.handleResponse<void>(response);
  }
}

export const apiClient = new ApiClient();
export type { ApiResponse, LoginRequest, RegisterRequest, UserResponse, LoginResponse, ProductResponse, ProductCreateRequest, ProductUpdateRequest };
