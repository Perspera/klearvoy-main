export const LANGS = ['en', 'zh', 'ru', 'es', 'pt', 'ar', 'he', 'pl', 'sr', 'uk'] as const;

export const LANG_NAMES: Record<string, string> = {
  en: '英语',
  zh: '简体中文',
  ru: '俄语',
  es: '西班牙语',
  pt: '葡萄牙语',
  ar: '阿拉伯语',
  he: '希伯来语',
  pl: '波兰语',
  sr: '塞尔维亚语',
  uk: '乌克兰语',
};

export const LANG_SHORT: Record<string, string> = {
  en: '英',
  zh: '中',
  ru: '俄',
  es: '西',
  pt: '葡',
  ar: '阿',
  he: '希',
  pl: '波',
  sr: '塞',
  uk: '乌',
};

export const PRODUCT_STATUS_LABELS: Record<string, string> = {
  ACTIVE: '在售',
  DRAFT: '草稿',
  INACTIVE: '停产',
};

export const ARTICLE_STATUS_LABELS: Record<string, string> = {
  PUBLISHED: '已发布',
  DRAFT: '草稿',
};

export const REVIEW_STATUS_LABELS: Record<string, string> = {
  REVIEWED: '已审核',
  DRAFT: '草稿',
  EMPTY: '未翻译',
};

export const CONTACT_STATUS_LABELS: Record<string, string> = {
  NEW: '新询盘',
  PROCESSING: '处理中',
  REPLIED: '已回复',
  CLOSED: '已关闭',
};

export const USER_ROLE_LABELS: Record<string, string> = {
  ADMIN: '管理员',
  USER: '采购商',
};

export const FILE_TYPE_LABELS: Record<string, string> = {
  CATALOG: '产品目录',
  MANUAL: '安装说明书',
  DOCUMENT: '技术文档',
};

export const LOG_ACTION_LABELS: Record<string, string> = {
  CREATE: '新增',
  UPDATE: '更新',
  DELETE: '删除',
  RESTORE: '恢复',
  PURGE: '彻底清理',
  LOGIN: '登录',
  TRANSLATE: '智能翻译',
  EXPORT: '导出',
};

export const LOG_TARGET_LABELS: Record<string, string> = {
  products: '产品',
  product_variants: '产品规格',
  series: '产品系列',
  dictionaries: '字典项',
  cases: '工程案例',
  news: '企业新闻',
  contacts: '联系询盘',
  users: '用户',
  _superusers: '超级管理员',
  media_files: '资料文件',
  system_settings: '系统设置',
  mail_settings: '邮件设置',
  publish: '前台发布',
};

export const TRANSLATION_FIELD_LABELS: Record<string, string> = {
  name: '名称',
  title: '标题',
  description: '描述',
  summary: '摘要',
  content: '正文',
  style_keywords: '风格关键词',
  target_customers: '目标客户',
  price_positioning: '价格定位',
  design_features: '设计特点',
};

export const SETTING_GROUP_LABELS: Record<string, string> = {
  SITE: '站点与发布配置',
  SECURITY: '安全与注册',
  TRANSLATION: '智能翻译配置',
  MAIL: '邮件通知配置',
};

export const SETTING_KEY_META: Record<string, { label: string; desc?: string }> = {
  site_name: { label: '站点名称', desc: '前台公开显示的品牌名称' },
  site_description: { label: '站点简介', desc: '网站核心业务与定位描述' },
  contact_email: { label: '联系邮箱', desc: '前台公开展示的询盘邮箱地址' },
  contact_phone: { label: '联系电话', desc: '前台公开展示的联系电话或通讯号' },
  contact_address: { label: '工厂地址', desc: '前台公开展示的公司与工厂地址' },
  registration_approval: { label: '新用户注册审核', desc: '开启后，新注册采购商需管理员审核通过方可登录' },
  jwt_expiration_hours: { label: '登录会话有效期（小时）', desc: '旧版兼容参数，当前采用安全 Cookie 会话' },
  product_max_images: { label: '单产品最大图片数', desc: '每个产品允许上传的图片数量上限' },
  upload_allowed_types: { label: '允许上传文件格式', desc: '允许上传的图片与文档扩展名列表（英文逗号分隔）' },
  upload_max_size_mb: { label: '单文件上传上限（MB）', desc: '资料文件上传大小限制' },
  TRANSLATION_ENABLED: { label: '启用智能翻译', desc: '开启后可使用大模型接口自动翻译缺失与草稿语种' },
  TRANSLATION_BASE_URL: { label: '翻译接口地址', desc: '兼容开放接口协议的公网安全地址' },
  TRANSLATION_MODEL: { label: '翻译模型名称', desc: '调用翻译接口时使用的模型标识' },
  TRANSLATION_API_KEY: { label: '翻译接口密钥', desc: '敏感密钥，后台仅显示 ***，保留不变不会覆盖' },
  MAIL_ENABLED: { label: '启用审核邮件通知', desc: '开启后自动异步发送注册与审核结果邮件' },
  MAIL_ADMIN_RECIPIENTS: { label: '管理员通知收件箱', desc: '多个收件邮箱用英文逗号分隔' },
  GITHUB_REPO: { label: '代码仓库名称', desc: '用于一键触发前台静态站构建的仓库（所有者/仓库名）' },
  GITHUB_WORKFLOW_ID: { label: '构建工作流文件名', desc: '触发前台静态站构建的工作流文件' },
  GITHUB_WORKFLOW_REF: { label: '构建目标分支', desc: '触发工作流时使用的代码分支名称' },
  GITHUB_PUBLISH_TOKEN: { label: '发布访问令牌', desc: '仅需授予目标仓库的工作流读写权限；若服务端已配置环境变量可留空' },
};

const ERROR_CODE_LABELS: Record<string, string> = {
  INVALID_CREDENTIALS: '邮箱或密码错误',
  ACCOUNT_DISABLED: '账号待审核或已禁用，请联系管理员',
  UNAUTHORIZED: '登录已过期，请重新登录',
  ACCESS_DENIED: '没有管理员操作权限',
  LAST_ADMIN_PROTECTED: '必须至少保留一名可用管理员',
  CONFLICT: '数据已被其他人修改，请刷新后重试',
  PUBLISH_NOT_CONFIGURED: '尚未配置发布令牌，请在「系统设置」填写发布访问令牌',
};

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  enabled: boolean;
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function adminFetch<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(opts.headers as Record<string, string>),
  };
  if (!(opts.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, {
    credentials: 'include',
    ...opts,
    headers,
  });
  const json = await res.json().catch(() => ({}));
  const errCode = json?.error?.code || 'ERROR';
  const rawMsg = json?.error?.message || '';
  const hasChinese = /[\u4e00-\u9fff]/.test(rawMsg);
  const localizedMsg = hasChinese ? rawMsg : ERROR_CODE_LABELS[errCode] || rawMsg || `请求失败 (${res.status})`;
  if (res.status === 401 || res.status === 403) {
    if (!path.includes('/auth/me') && typeof window !== 'undefined') {
      window.location.href = '/admin/login/';
    }
    throw new ApiError(res.status, errCode, hasChinese ? rawMsg : ERROR_CODE_LABELS[errCode] || '请重新登录');
  }
  if (!res.ok || json.success === false) {
    throw new ApiError(res.status, errCode, localizedMsg);
  }
  return json.data as T;
}

export function formatBytes(n: number): string {
  if (!n || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
