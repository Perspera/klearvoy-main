package com.klearvoy.common;

/**
 * Centralized error codes with Chinese / English descriptions.
 * Use {@code ErrorCode.XXX.getCode()} to get the machine-readable code,
 * {@code .getZh()} / {@code .getEn()} for human-readable descriptions.
 */
public enum ErrorCode {

    // ── Authentication ──
    INVALID_CREDENTIALS  ("邮箱或密码错误",          "Invalid email or password"),
    ACCOUNT_DISABLED     ("账户审核中，请等待管理员审核", "Account pending review, please wait for approval"),
    UNAUTHORIZED         ("请先登录",                "Authentication required"),
    TOKEN_EXPIRED        ("登录已过期，请重新登录",    "Session expired, please log in again"),
    INVALID_TOKEN        ("无效的身份认证",           "Invalid authentication"),
    ACCESS_DENIED        ("权限不足",                "Access denied"),

    // ── Business ──
    /**
     * 历史机器码，留给 {@code BusinessException} 映射和前端错误表对齐。
     * 公开 {@code POST /api/auth/register} 不再返回它：用这个码区分「邮箱已注册」
     * 就能未登录批量探测账号。新的注册路径不要再抛。
     */
    EMAIL_ALREADY_EXISTS ("该邮箱已被注册",           "This email is already registered"),
    /** 乐观锁冲突（OP-49 遗留）：提交的表单版本落后于库中记录。 */
    CONFLICT             ("内容已被他人修改，请刷新后重试", "Content was modified by someone else, please refresh and retry"),

    // ── Validation ──
    VALIDATION_ERROR     ("参数校验失败",             "Validation failed"),
    /** 更新请求必须回传读取时的版本号，否则并发保护形同虚设。 */
    VERSION_REQUIRED     ("缺少版本号，请刷新页面后重试", "Missing version, please refresh the page and retry"),
    EMAIL_REQUIRED       ("邮箱不能为空",             "Email is required"),
    EMAIL_INVALID        ("邮箱格式不正确",           "Invalid email format"),
    PASSWORD_REQUIRED    ("密码不能为空",             "Password is required"),
    PASSWORD_TOO_SHORT   ("密码至少需要12位",          "Password must be at least 12 characters"),
    /** 口令 UTF-8 字节数超过 BCrypt 的 72 字节上限。字符数仍可能落在 12–72 之间。 */
    PASSWORD_TOO_LONG    ("密码按 UTF-8 计不能超过 72 字节", "Password must be at most 72 bytes in UTF-8"),
    NAME_REQUIRED        ("姓名不能为空",             "Name is required"),
    NAME_TOO_LONG        ("姓名长度不能超过100位",     "Name must be at most 100 characters"),
    EMAIL_TOO_LONG       ("邮箱长度不能超过255位",     "Email must be at most 255 characters"),
    PHONE_TOO_LONG       ("电话长度不能超过20位",       "Phone must be at most 20 characters"),
    COMPANY_TOO_LONG     ("公司名称不能超过255位",     "Company must be at most 255 characters"),
    COUNTRY_TOO_LONG     ("国家或地区不能超过100位",   "Country must be at most 100 characters"),
    POSITION_TOO_LONG    ("职位不能超过100位",         "Position must be at most 100 characters"),
    SOURCE_TOO_LONG      ("了解渠道不能超过100位",     "Source must be at most 100 characters"),

    // ── Translation（机翻子系统）──
    /**
     * 机翻未启用 / 未配置：`translation.enabled=false`（或缺失）时，生成端点返回 **503**，
     * 明确告知"没配"而不是假装成功（loud 优于 silent）。**不是** 500、也**不是** 200。
     */
    TRANSLATION_NOT_CONFIGURED ("机翻功能未启用或未配置",   "Machine translation is not enabled or configured"),
    /** 翻译服务（上游 LLM）返回不可用：超时/5xx 重试后仍失败、或模型返回不可用输出 → **502**。 */
    TRANSLATION_UNAVAILABLE    ("翻译服务暂时不可用，请稍后重试", "Translation service is unavailable, please retry later"),
    /** 同一实体已有在途生成任务（per-entity 在途锁）→ **409**，避免并发重复调用烧钱/覆盖。 */
    TRANSLATION_IN_PROGRESS    ("该内容的翻译任务正在进行中", "A translation task for this item is already in progress"),

    // ── Generic ──
    BAD_REQUEST          ("请求格式错误",             "Bad request"),
    NOT_FOUND            ("资源不存在",               "Not found"),
    METHOD_NOT_ALLOWED   ("不支持的请求方法",          "Method not allowed"),
    INTERNAL_ERROR       ("服务器内部错误，请稍后重试", "Internal server error, please try again later"),
    ;

    private final String zh;
    private final String en;

    ErrorCode(String zh, String en) {
        this.zh = zh;
        this.en = en;
    }

    public String getCode() { return name(); }
    public String getZh()  { return zh; }
    public String getEn()  { return en; }
}
