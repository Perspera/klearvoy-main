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
    PASSWORD_TOO_SHORT   ("密码至少需要6位",          "Password must be at least 6 characters"),
    NAME_REQUIRED        ("姓名不能为空",             "Name is required"),
    NAME_TOO_LONG        ("姓名长度不能超过100位",     "Name must be at most 100 characters"),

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
