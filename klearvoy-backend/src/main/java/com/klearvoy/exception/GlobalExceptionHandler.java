package com.klearvoy.exception;

import com.klearvoy.common.ErrorCode;
import com.klearvoy.common.RegistrationReview;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.RegistrationAck;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    /**
     * 注册唯一键漏网时，用它读当前审核开关。
     *
     * <p>可以为空：切片测试（例如 {@code @WebMvcTest}）不装这个 bean，单元测试也直接
     * {@code new} 本类。没有开关、请求上也没有快照时按需审核。完整应用里这个 bean 存在，
     * 漏网路径与服务层读到的是同一次解析。请求上若已有服务层盖的快照，优先用快照。
     */
    private final RegistrationReview registrationReview;

    public GlobalExceptionHandler() {
        this(null);
    }

    /**
     * {@code required = false}：切片测试没有 {@link RegistrationReview} 时仍能起来。
     * 完整上下文里这个 bean 在，会注入进来。
     */
    @Autowired
    public GlobalExceptionHandler(@Autowired(required = false) RegistrationReview registrationReview) {
        this.registrationReview = registrationReview;
    }

    // ==================== 4xx — Client Errors ====================

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ApiResponse<Object>> handleResourceNotFound(
            ResourceNotFoundException ex, HttpServletRequest request) {
        // KV-15：具体 id / 资源名的英文模板只进日志，响应统一用 ErrorCode 文案。
        log.warn("Resource not found: {} [{} {}]", ex.getMessage(), request.getMethod(), request.getRequestURI());
        return build(ErrorCode.NOT_FOUND, HttpStatus.NOT_FOUND, request);
    }

    /**
     * 未映射路径 / 找不到的静态资源 → **404 NOT_FOUND**（OP-91）。
     *
     * <p>此前没有这一条，异常落到兜底的 {@code Exception} 分支 → **500 + log.error**。
     * 症状很隐蔽，**只有已登录用户才看得见**：不带 token 时 {@code anyRequest().authenticated()}
     * 在映射解析**之前**就把请求拦成 401；带上 token 才真正走到 DispatcherServlet 的映射解析，
     * 于是"地址打错了"被当成"服务器故障"（实测 {@code GET /api/definitely-not-a-real-path} + 有效 token → 500）。
     *
     * <p>为什么是 404 而不是 500：地址写错是**客户端**问题，不该进错误日志、更不该进错误率与告警
     * （任何人都能凭构造 URL 灌 5xx 噪声，把真实的 500 淹掉）。日志用 {@code warn}，
     * 且**只记 method + URI**——查询串里的值可能是凭据类参数，口径与同文件
     * {@link #handleTypeMismatch}（OP-85）一致（{@code getRequestURI()} 不含查询串）。
     *
     * <p><b>两个异常名的关系（别误以为两个都在生效）</b>：当前默认配置下抛的是
     * {@code NoResourceFoundException}——Spring 6.1+ 的静态资源解析器，**未映射路径**与
     * **找不到的静态资源**（如 {@code /favicon.ico}、{@code /_next/static/...}）都走它，
     * 这两类都改判 404 本就是正确的（找不到就是找不到）。{@code NoHandlerFoundException}
     * 只有在显式打开 {@code spring.mvc.throw-exception-if-no-handler-found=true}
     * （并关掉静态资源映射）时才会抛，而本仓**没有**打开那个开关，所以后者目前**不会被触发**，
     * 这里一并登记只是**兼容位**：将来有人打开开关时不会退化成 500。
     */
    @ExceptionHandler({NoResourceFoundException.class, NoHandlerFoundException.class})
    public ResponseEntity<ApiResponse<Object>> handleNoResourceFound(
            Exception ex, HttpServletRequest request) {
        // 只记 method + URI，不记查询串里的值：查询串的值可能是凭据类参数（与 handleTypeMismatch 同口径）。
        log.warn("No handler for [{} {}]", request.getMethod(), request.getRequestURI());
        return build(ErrorCode.NOT_FOUND, HttpStatus.NOT_FOUND, request);
    }

    @ExceptionHandler(BusinessException.class)
    public ResponseEntity<ApiResponse<Object>> handleBusiness(
            BusinessException ex, HttpServletRequest request) {
        log.warn("Business error: {} [{} {}]", ex.getMessage(), request.getMethod(), request.getRequestURI());
        // OP-47：message 保持原样（前端按它做 i18n 翻译），description 语义修正——
        // 此前固定取 BAD_REQUEST 的中文，"EMAIL_ALREADY_EXISTS" 会配上"请求格式错误"。
        // message 恰为 ErrorCode 枚举名 → description 用该枚举文案；自由文本 → description 即该文案。
        ErrorCode matched = matchErrorCode(ex.getMessage());
        String description = matched != null ? matched.getZh() : ex.getMessage();
        return build(ErrorCode.BAD_REQUEST, HttpStatus.BAD_REQUEST, ex.getMessage(), description, request);
    }

    /**
     * 乐观锁冲突（OP-49 遗留）：客户端提交的版本号落后于库中记录 → 409。
     *
     * <p>单独映射成 409 而不是 400：这不是"参数写错了"，而是"数据在你编辑期间变了"，
     * 前端要提示用户刷新重取，而不是让用户去改输入。
     */
    @ExceptionHandler(OptimisticLockConflictException.class)
    public ResponseEntity<ApiResponse<Object>> handleOptimisticLockConflict(
            OptimisticLockConflictException ex, HttpServletRequest request) {
        log.warn("Optimistic lock conflict: {} [{} {}]", ex.getMessage(), request.getMethod(), request.getRequestURI());
        ErrorCode matched = matchErrorCode(ex.getMessage());
        ErrorCode code = matched != null ? matched : ErrorCode.CONFLICT;
        return build(code, HttpStatus.CONFLICT, ex.getMessage(), code.getZh(), request);
    }

    /**
     * Hibernate 自己在 UPDATE 时发现的版本不一致（两个事务在同一窗口交错）。
     * Spring 会把 JPA 的 OptimisticLockException 翻译成这个类型，若不接管就会落到 500。
     */
    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    public ResponseEntity<ApiResponse<Object>> handleSpringOptimisticLockFailure(
            ObjectOptimisticLockingFailureException ex, HttpServletRequest request) {
        log.warn("Optimistic lock failure [{} {}]: {}", request.getMethod(), request.getRequestURI(), ex.getMessage());
        return build(ErrorCode.CONFLICT, HttpStatus.CONFLICT, request);
    }

    private ErrorCode matchErrorCode(String message) {
        if (message == null) return null;
        try {
            return ErrorCode.valueOf(message);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    // ==================== 机翻子系统（T05）====================

    /**
     * 机翻未启用 / 未配置 → **503 TRANSLATION_NOT_CONFIGURED**。
     *
     * <p>503（而非 200/500）：这是"服务端前置条件缺失"，前端应提示"机翻未启用"，
     * 而不是把它当成服务器故障去重试，更不能假装成功（否则后台会显示"已生成"却什么都没落库）。
     */
    @ExceptionHandler(TranslationNotConfiguredException.class)
    public ResponseEntity<ApiResponse<Object>> handleTranslationNotConfigured(
            TranslationNotConfiguredException ex, HttpServletRequest request) {
        log.warn("Translation not configured [{} {}]: {}", request.getMethod(), request.getRequestURI(), ex.getMessage());
        return build(ErrorCode.TRANSLATION_NOT_CONFIGURED, HttpStatus.SERVICE_UNAVAILABLE,
                ErrorCode.TRANSLATION_NOT_CONFIGURED.getCode(), ex.getMessage(), request);
    }

    /**
     * 上游翻译服务不可用（超时/5xx 重试后仍失败、4xx、或返回不可用输出）→ **502**。
     *
     * <p>description 用 {@code ex.getMessage()}：这样 401（key 不对）/ 429（限流）的上游文案
     * **原样透出**，运营/运维一眼看出原因，而不是被压成一句"服务器内部错误"。
     */
    @ExceptionHandler(TranslationProviderException.class)
    public ResponseEntity<ApiResponse<Object>> handleTranslationProvider(
            TranslationProviderException ex, HttpServletRequest request) {
        log.warn("Translation provider failure (upstream={}) [{} {}]: {}",
                ex.getUpstreamStatus(), request.getMethod(), request.getRequestURI(), ex.getMessage());
        return build(ErrorCode.TRANSLATION_UNAVAILABLE, HttpStatus.BAD_GATEWAY,
                ErrorCode.TRANSLATION_UNAVAILABLE.getCode(), ex.getMessage(), request);
    }

    /** 同一实体已有在途机翻任务 → **409**（per-entity 在途锁），前端提示"正在生成中"。 */
    @ExceptionHandler(TranslationInProgressException.class)
    public ResponseEntity<ApiResponse<Object>> handleTranslationInProgress(
            TranslationInProgressException ex, HttpServletRequest request) {
        log.warn("Translation in progress [{} {}]: {}", request.getMethod(), request.getRequestURI(), ex.getMessage());
        return build(ErrorCode.TRANSLATION_IN_PROGRESS, HttpStatus.CONFLICT,
                ErrorCode.TRANSLATION_IN_PROGRESS.getCode(), ex.getMessage(), request);
    }

    @ExceptionHandler(BadCredentialsException.class)
    public ResponseEntity<ApiResponse<Object>> handleBadCredentials(
            BadCredentialsException ex, HttpServletRequest request) {
        log.warn("Bad credentials [{} {}]", request.getMethod(), request.getRequestURI());
        return build(ErrorCode.INVALID_CREDENTIALS, HttpStatus.UNAUTHORIZED, request);
    }

    @ExceptionHandler(DisabledException.class)
    public ResponseEntity<ApiResponse<Object>> handleDisabled(
            DisabledException ex, HttpServletRequest request) {
        log.warn("Disabled account login attempt [{} {}]", request.getMethod(), request.getRequestURI());
        return build(ErrorCode.ACCOUNT_DISABLED, HttpStatus.FORBIDDEN, request);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ApiResponse<Object>> handleAccessDenied(
            AccessDeniedException ex, HttpServletRequest request) {
        // R-04：这里必须把 ex.getMessage() 记下来。响应体只能是 ACCESS_DENIED 这个错误码
        // （10 个语言包共用一份译文），所以服务层写在异常里的具体原因——「不能移除最后一个
        // 可用的管理员」「不能重置同级管理员的密码」——只有日志这一条出口。
        // 丢掉它，运维看到的就只是「无权限」，无从判断该先加一个 ADMIN 还是该让本人自己改密码。
        log.warn("Access denied [{} {}]: {}", request.getMethod(), request.getRequestURI(), ex.getMessage());
        return build(ErrorCode.ACCESS_DENIED, HttpStatus.FORBIDDEN, request);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiResponse<Object>> handleMessageNotReadable(
            HttpMessageNotReadableException ex, HttpServletRequest request) {
        log.warn("Malformed request body [{} {}]", request.getMethod(), request.getRequestURI());
        return build(ErrorCode.BAD_REQUEST, HttpStatus.BAD_REQUEST, request);
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ApiResponse<Object>> handleMissingParam(
            MissingServletRequestParameterException ex, HttpServletRequest request) {
        log.warn("Missing param '{}' [{} {}]", ex.getParameterName(), request.getMethod(), request.getRequestURI());
        return build(ErrorCode.BAD_REQUEST, HttpStatus.BAD_REQUEST, request);
    }

    /**
     * 路径变量 / 查询参数的**类型**不匹配（`/api/products/abc`、`?page=abc`）→ 400。
     *
     * <p>此前没有这一条，异常落到兜底的 {@code Exception} 分支 → **500 且 log.error**。
     * 实测（本地真实后端，2026-09-17）13 处参数都能被一串非数字打成 500：
     * `/api/products/{id}`、`/api/products?page|size|seriesId=`、`/api/products/admin/{id}`、
     * `/api/files/{id}/download-url`、`/api/admin/{cases,news}/{id}`、
     * `PUT /api/{series,materials,installation-methods}/{id}`、`/api/admin/users/{id}/status`。
     *
     * <p>两个后果：① 调用方看到的是"服务器内部错误，请稍后重试"——**误导**，这明明是请求形状不对；
     * ② 5xx 是错误率与告警的输入，任何人都能凭构造 URL 灌噪声，真实的 500 会被淹掉。
     * 类型转换失败属于客户端错误，一律 4xx。
     */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiResponse<Object>> handleTypeMismatch(
            MethodArgumentTypeMismatchException ex, HttpServletRequest request) {
        // 只记参数名，不记取值：查询串里的值可能是凭据类参数，而路径变量的值本就在 URI 里。
        log.warn("Type mismatch for '{}' [{} {}]", ex.getName(), request.getMethod(), request.getRequestURI());
        return build(ErrorCode.BAD_REQUEST, HttpStatus.BAD_REQUEST, request);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiResponse<Object>> handleMethodNotSupported(
            HttpRequestMethodNotSupportedException ex, HttpServletRequest request) {
        log.warn("Method {} not allowed [{} {}]", ex.getMethod(), request.getMethod(), request.getRequestURI());
        return build(ErrorCode.METHOD_NOT_ALLOWED, HttpStatus.METHOD_NOT_ALLOWED, request);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Map<String, String>>> handleValidation(
            MethodArgumentNotValidException ex, HttpServletRequest request) {
        Map<String, String> errors = new HashMap<>();
        for (var error : ex.getBindingResult().getAllErrors()) {
            String field = ((FieldError) error).getField();
            errors.put(field, error.getDefaultMessage());
        }
        log.warn("Validation failed [{} {}]: {}", request.getMethod(), request.getRequestURI(), errors);
        return validationError(errors, request);
    }

    /**
     * 口令 UTF-8 超过 72 字节。这不是 Bean Validation 能表达的规则（字符数仍可能合法），
     * 但响应必须与 {@link #handleValidation} 同一形状：400 + {@code VALIDATION_ERROR} + 字段错误。
     * 不在这里接 {@code IllegalArgumentException}——那会把别的编程错误也收成 400。
     */
    @ExceptionHandler(PasswordTooLongException.class)
    public ResponseEntity<ApiResponse<Map<String, String>>> handlePasswordTooLong(
            PasswordTooLongException ex, HttpServletRequest request) {
        Map<String, String> errors = Map.of(ex.getField(), ex.getMessage());
        log.warn("Password exceeds 72-byte bcrypt limit on '{}' [{} {}]",
                ex.getField(), request.getMethod(), request.getRequestURI());
        return validationError(errors, request);
    }

    private ResponseEntity<ApiResponse<Map<String, String>>> validationError(
            Map<String, String> errors, HttpServletRequest request) {
        ApiResponse<Map<String, String>> resp = new ApiResponse<>();
        resp.setSuccess(false);
        resp.setMessage(ErrorCode.VALIDATION_ERROR.getCode());
        resp.setDescription(ErrorCode.VALIDATION_ERROR.getZh());
        resp.setData(errors);
        resp.setTimestamp(java.time.Instant.now().toString());
        resp.setPath(request.getRequestURI());
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(resp);
    }

    // ==================== JWT Errors ====================

    @ExceptionHandler(ExpiredJwtException.class)
    public ResponseEntity<ApiResponse<Object>> handleExpiredJwt(
            ExpiredJwtException ex, HttpServletRequest request) {
        log.warn("Expired JWT [{} {}]", request.getMethod(), request.getRequestURI());
        return build(ErrorCode.TOKEN_EXPIRED, HttpStatus.UNAUTHORIZED, request);
    }

    @ExceptionHandler(JwtException.class)
    public ResponseEntity<ApiResponse<Object>> handleJwt(
            JwtException ex, HttpServletRequest request) {
        log.warn("Invalid JWT [{} {}]: {}", request.getMethod(), request.getRequestURI(), ex.getMessage());
        return build(ErrorCode.INVALID_TOKEN, HttpStatus.UNAUTHORIZED, request);
    }

    // ==================== Rate Limit ====================

    @ExceptionHandler(RateLimitException.class)
    public ResponseEntity<ApiResponse<Object>> handleRateLimit(
            RateLimitException ex, HttpServletRequest request) {
        // R-05：把 ex.getMessage() 一起记下来。响应体受错误码契约约束只能回 RATE_LIMITED +
        // 一句通用的「请求过于频繁」，具体是哪个配额用尽（机翻 20 次/分？导出 3 次/分？）、
        // 上限是多少，只有这行日志能说清。丢掉它，运维看到 429 时无从判断该调阈值还是该查盗号。
        log.warn("Rate limit exceeded [{} {}]: {}s remaining — {}",
                request.getMethod(), request.getRequestURI(), ex.getRetryAfterSeconds(), ex.getMessage());
        ApiResponse<Object> body = new ApiResponse<>();
        body.setSuccess(false);
        body.setMessage("RATE_LIMITED");
        body.setDescription("请求过于频繁，请 " + ex.getRetryAfterSeconds() + " 秒后重试");
        body.setTimestamp(java.time.Instant.now().toString());
        body.setPath(request.getRequestURI());
        return ResponseEntity.status(429)
                .header("Retry-After", String.valueOf(ex.getRetryAfterSeconds()))
                .body(body);
    }

    // ==================== Data Integrity ====================

    /**
     * 公司编码唯一约束的几种写法：生产库是 {@code uk_products_active_company_code}，
     * 旧库 / H2（{@code ddl-auto}）可能仍报 {@code company_code} 列上的唯一索引。
     * 只认键名或索引列清单，不认冲突值本身——值里碰巧含有 company_code 不能算。
     */
    private static final Pattern COMPANY_CODE_UNIQUE_KEY = Pattern.compile(
            "for key ['`\"](?:[a-z0-9_]+\\.)?(?:uk_products_active_company_code|company_code)['`\"]"
                    + "|\\((?:active_)?company_code\\b",
            Pattern.CASE_INSENSITIVE);

    /**
     * users.email 唯一键：MySQL 8 报 {@code for key 'users.email'}，旧版本报 {@code for key 'email'}；
     * H2（{@code ddl-auto} 生成的索引）报 {@code ... ON PUBLIC.USERS(EMAIL)}，
     * 有时还带 {@code NULLS FIRST}：{@code (EMAIL NULLS FIRST)}。
     * 判据只看键名 / 列清单，不看冲突值——与公司编码那条同口径。
     */
    private static final Pattern USER_EMAIL_UNIQUE_KEY = Pattern.compile(
            "for key ['`\"](?:[a-z0-9_]+\\.)?email['`\"]"
                    + "|\\(email(?:\\s+nulls\\s+first)?\\)",
            Pattern.CASE_INSENSITIVE);

    /** 字典 code 唯一键：类目/风格/表面处理/材质/安装方式（V1 与 V13 的 {@code UNIQUE KEY code}）。 */
    private static final Pattern TAXONOMY_CODE_UNIQUE_KEY = Pattern.compile(
            "for key ['`\"](?:[a-z0-9_]+\\.)?"
                    + "(?:uk_product_categories_code|uk_product_styles_code|uk_surface_finishes_code|code)['`\"]"
                    + "|\\(code\\)",
            Pattern.CASE_INSENSITIVE);

    /** 译文唯一键（{@code (parent_id, lang)}）。H2 报列清单，MySQL 报 {@code uk_*_translations_*_lang}。 */
    private static final Pattern TRANSLATION_UNIQUE_KEY = Pattern.compile(
            "for key ['`\"](?:[a-z0-9_]+\\.)?uk_[a-z0-9_]*translations_[a-z0-9_]*lang['`\"]"
                    + "|\\([a-z0-9_]+_id\\s*,\\s*lang\\)",
            Pattern.CASE_INSENSITIVE);

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiResponse<Object>> handleDataIntegrity(
            DataIntegrityViolationException ex, HttpServletRequest request) {
        log.warn("Data integrity violation [{} {}]: {}", request.getMethod(), request.getRequestURI(), ex.getMostSpecificCause().getMessage());
        if (isCompanyCodeUniqueViolation(ex)) {
            // existsByCompanyCode 与插入之间仍可能撞上活跃编码唯一键（并发复制最常见）。
            // 这条不是「关联数据删不掉」，跟泛化的数据冲突拆开，文案与创建时的预检查一致。
            // description 也写同一句：前端翻译表没有这条自由文本时，展示的是 description。
            return build(ErrorCode.BAD_REQUEST, HttpStatus.BAD_REQUEST,
                    "产品编码已存在", "产品编码已存在", request);
        }
        if (isUserEmailUniqueViolation(ex)) {
            // 注册预检查挡不住并发插入。若这里仍回 EMAIL_ALREADY_EXISTS，
            // 公开注册接口就能被用来枚举邮箱。服务层通常已经接住并回了受理体；
            // 漏网时也要同一状态码和同一文案，不能改走 400。
            if (isAuthRegister(request)) {
                log.warn("注册邮箱唯一键冲突，按统一成功响应返回，避免邮箱枚举 [{} {}]",
                        request.getMethod(), request.getRequestURI());
                // pendingReview 与服务层同一快照：漏网这一支若再查一次开关，
                // 中途改设置会让并发的两份受理体形状不一样。
                Boolean lookedUp = registrationReview == null ? null : registrationReview.pendingReview();
                boolean pending = RegistrationAck.pendingReview(request, lookedUp);
                return ResponseEntity.status(HttpStatus.CREATED)
                        .body(ApiResponse.<Object>success(
                                RegistrationAck.MESSAGE, RegistrationAck.user(pending)));
            }
            log.warn("users.email 唯一键冲突（非注册接口）[{} {}]",
                    request.getMethod(), request.getRequestURI());
            return build(ErrorCode.BAD_REQUEST, HttpStatus.BAD_REQUEST,
                    "数据冲突，可能存在关联数据无法删除", request);
        }
        if (isTaxonomyCodeUniqueViolation(ex)) {
            return build(ErrorCode.BAD_REQUEST, HttpStatus.BAD_REQUEST,
                    "字典编码已存在", "字典编码已存在，请换一个", request);
        }
        if (isTranslationUniqueViolation(ex)) {
            return build(ErrorCode.BAD_REQUEST, HttpStatus.BAD_REQUEST,
                    "该语言译文已存在", "该语言译文已存在，请刷新后重试", request);
        }
        if (isForeignKeyDeleteViolation(ex)) {
            // MySQL 1451 / H2 参照完整性：父行仍被子行引用。此前被压成「可能存在关联数据无法删除」，
            // 现在明确「仍被引用」，让调用方知道该先解除关联，而不是反复重试同一次删除。
            return build(ErrorCode.BAD_REQUEST, HttpStatus.BAD_REQUEST,
                    "数据仍被其他记录引用，无法删除", "数据仍被其他记录引用，无法删除", request);
        }
        return build(ErrorCode.BAD_REQUEST, HttpStatus.BAD_REQUEST, "数据冲突，可能存在关联数据无法删除", request);
    }

    static boolean isCompanyCodeUniqueViolation(Throwable error) {
        String text = violationText(error).toLowerCase(Locale.ROOT);
        boolean uniqueConflict = text.contains("duplicate") || text.contains("unique");
        return uniqueConflict && COMPANY_CODE_UNIQUE_KEY.matcher(text).find();
    }

    private static boolean isAuthRegister(HttpServletRequest request) {
        if (request == null) {
            return false;
        }
        String uri = request.getRequestURI();
        return uri != null
                && "POST".equalsIgnoreCase(request.getMethod())
                && uri.endsWith("/api/auth/register");
    }

    public static boolean isUserEmailUniqueViolation(Throwable error) {
        String text = violationText(error).toLowerCase(Locale.ROOT);
        boolean uniqueConflict = text.contains("duplicate") || text.contains("unique");
        return uniqueConflict && USER_EMAIL_UNIQUE_KEY.matcher(text).find();
    }

    static boolean isTaxonomyCodeUniqueViolation(Throwable error) {
        String text = violationText(error).toLowerCase(Locale.ROOT);
        boolean uniqueConflict = text.contains("duplicate") || text.contains("unique");
        return uniqueConflict && TAXONOMY_CODE_UNIQUE_KEY.matcher(text).find();
    }

    static boolean isTranslationUniqueViolation(Throwable error) {
        String text = violationText(error).toLowerCase(Locale.ROOT);
        boolean uniqueConflict = text.contains("duplicate") || text.contains("unique");
        return uniqueConflict && TRANSLATION_UNIQUE_KEY.matcher(text).find();
    }

    static boolean isForeignKeyDeleteViolation(Throwable error) {
        String text = violationText(error).toLowerCase(Locale.ROOT);
        return text.contains("foreign key constraint fails")
                || text.contains("referential integrity constraint violation")
                || (text.contains("foreign key") && text.contains("cannot delete"));
    }

    private static String violationText(Throwable error) {
        StringBuilder text = new StringBuilder();
        Throwable current = error;
        int depth = 0;
        while (current != null && depth++ < 8) {
            String message = current.getMessage();
            if (message != null && !message.isBlank()) {
                if (text.length() > 0) {
                    text.append('\n');
                }
                text.append(message);
            }
            current = current.getCause();
        }
        return text.toString();
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiResponse<Object>> handleConstraintViolation(
            ConstraintViolationException ex, HttpServletRequest request) {
        log.warn("Constraint violation [{} {}]", request.getMethod(), request.getRequestURI());
        return build(ErrorCode.VALIDATION_ERROR, HttpStatus.BAD_REQUEST, request);
    }

    @ExceptionHandler(org.springframework.web.HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ApiResponse<Object>> handleMediaTypeNotSupported(
            org.springframework.web.HttpMediaTypeNotSupportedException ex, HttpServletRequest request) {
        log.warn("Media type not supported [{} {}]", request.getMethod(), request.getRequestURI());
        return build(ErrorCode.BAD_REQUEST, HttpStatus.UNSUPPORTED_MEDIA_TYPE, request);
    }

    /**
     * 内容协商失败（客户端 {@code Accept} 与响应体类型不匹配）→ **406 NOT_ACCEPTABLE**（OP-92）。
     *
     * <p><b>缺陷溯源（OP-92）</b>：本后端只提供 {@code application/json} 的转换器（pom 里没有
     * {@code jackson-dataformat-xml}）。客户端发 {@code Accept: application/xml} 时，
     * {@code AbstractMessageConverterMethodProcessor#writeWithMessageConverters} 找不到可写类型，
     * 抛 {@code HttpMediaTypeNotAcceptableException}。此前**没有**这一条，异常落到兜底的
     * {@code Exception} 分支 → 返回 **500** 的 {@code ResponseEntity}；而写这个 500 响应体时
     * **同一个协商失败再次发生、二次抛出** → 异常逃出 DispatcherServlet → 容器做 error dispatch
     * 转发到 {@code /error} → 而 {@code SecurityConfig} 没有 {@code /error} 规则、落到
     * {@code anyRequest().authenticated()} → 匿名请求被拦成 **401**。客户端最终看到的不是 406、而是 401。
     *
     * <p><b>为什么"光加 handler"不够——必须显式预置 {@code Content-Type}</b>：写这条 406 响应体时，
     * 若仍按请求的 {@code Accept} 协商，就会撞上和上面 500 分支**一模一样**的二次协商失败，
     * {@code /error} 转发链照样被触发。绕开协商的机制是：
     * <ul>
     *   <li>{@code writeWithMessageConverters} 在开头取 {@code outputMessage.getHeaders().getContentType()}，
     *       若它**非 null 且 {@code isConcrete()}**，就把 {@code isContentTypePreset} 判为 true，
     *       **直接采用它、完全跳过按 {@code Accept} 协商**；</li>
     *   <li>而 {@code ServletServerHttpResponse} 的内部类 {@code ServletResponseHttpHeaders#getFirst}
     *       对 {@code Content-Type} 有一个回退：{@code super.getFirst(...)} 为空时**回退去读
     *       {@code servletResponse.getContentType()}**。</li>
     * </ul>
     * 所以在下面先 {@code response.setContentType(MediaType.APPLICATION_JSON_VALUE)}，协商就被跳过、
     * JSON 能正常写出去，{@code /error} 那条转发链从此**不会被触发**。删掉这一行，缺陷立即复发
     * （回归测试 {@code MediaTypeNotAcceptableIntegrationTest} 会红成 401）。
     *
     * <p><b>为什么复用 {@code ErrorCode.BAD_REQUEST} 的 code 而不新增枚举项</b>：与上面
     * {@link #handleMediaTypeNotSupported}（{@code BAD_REQUEST} + 415）、
     * {@link #handleMaxUploadSize}（{@code BAD_REQUEST} + 413）完全同口径——HTTP 语义已由**状态码**
     * （406）表达清楚，ErrorCode 只提供机器码 + 中文文案。新增枚举项会牵动 OpenAPI 契约快照
     * 与前端 10 个语言包，代价远大于收益；这里**不是漏了**，是有意复用。
     *
     * <p><b>description 必须自己写，不能沿用 {@code BAD_REQUEST.getZh()}</b>（"请求格式错误"）：
     * 前端 {@code lib/api.ts#handleResponse} 拿后端 {@code message}（机器码）去语言包里查，
     * **查不到就回退用 description**；而 {@code BAD_REQUEST} 这个键在语言包里**不存在**，
     * 所以下面这段中文就是调用方最终看到的字——必须让它一眼明白"本接口只返回 JSON、请改 {@code Accept} 头"。
     * <br>注意 {@code message} 仍是 {@code BAD_REQUEST}——机器码 / 契约快照用，保持不变，别为了改文案去动它。
     *
     * <p>日志用 {@code warn}（这不是服务端故障），且**只记 method + URI**——不记 {@code Accept} 头的值、
     * 也不记查询串（口径与同文件 {@link #handleTypeMismatch} 一致：查询串里的值可能是凭据类参数，
     * {@code getRequestURI()} 不含查询串）。
     */
    @ExceptionHandler(org.springframework.web.HttpMediaTypeNotAcceptableException.class)
    public ResponseEntity<ApiResponse<Object>> handleMediaTypeNotAcceptable(
            org.springframework.web.HttpMediaTypeNotAcceptableException ex,
            HttpServletRequest request, HttpServletResponse response) {
        // OP-92：显式预置 Content-Type，使 writeWithMessageConverters 走 isContentTypePreset 分支、
        // 跳过按 Accept 协商；否则写这条 406 时会二次协商失败、异常转发到 /error 被拦成 401。别删这行。
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        log.warn("Media type not acceptable [{} {}]", request.getMethod(), request.getRequestURI());
        return build(ErrorCode.BAD_REQUEST, HttpStatus.NOT_ACCEPTABLE,
                ErrorCode.BAD_REQUEST.getCode(),
                "本接口只返回 application/json，请将请求头 Accept 改为 application/json 后重试", request);
    }

    /**
     * 上传 / 请求体超限 → **413 PAYLOAD_TOO_LARGE**。
     *
     * <p>此前没有这一条，{@code MaxUploadSizeExceededException} 落到兜底的 {@code Exception} 分支 →
     * **500 + log.error**。后果与 OP-85 / OP-91 同构：明明是"你发的东西太大"（客户端错误），
     * 却被报成"服务器内部错误"，而 5xx 又是错误率与告警的输入——正常用户传了个大文件就灌噪声。
     * 单文件超 {@code spring.servlet.multipart.max-file-size} 与总请求体超 {@code max-request-size}
     * 都映射到本异常，故一条 handler 覆盖两种触发面。
     *
     * <p><b>为什么复用 {@code ErrorCode.BAD_REQUEST} 的 code 而不新增枚举项</b>：与上面
     * {@link #handleMediaTypeNotSupported}（{@code BAD_REQUEST} + 415）完全同口径——HTTP 语义已经由
     * **状态码**（413）表达清楚，ErrorCode 只提供机器码 + 中文文案。新增枚举项会牵动 OpenAPI 契约快照
     * 与前端 10 个语言包，代价远大于收益；这里**不是漏了**，是有意复用。
     *
     * <p>日志用 {@code warn}，且**只记 method + URI**——不打文件大小/文件名（可能含业务信息）。
     *
     * <p><b>description 必须自己写，不能沿用默认值</b>：默认取 {@code BAD_REQUEST.getZh()} =
     * "请求格式错误"，那是给请求格式 / 参数问题用的文案；上传超限时它会把用户引向错误的方向——
     * 以为是自己发的格式不对，反复重试同一个大文件，其实只要压一下就能过。
     * <br>前端 {@code lib/api.ts#handleResponse} 在语言包里**查不到** {@code BAD_REQUEST} 键时，
     * **会回退到这里的 description**，所以下面这段中文就是后台用户最终看到的文案。
     * 后台界面本身不走 i18n（纯中文硬编码），因此**不需要**为它去改 10 个语言包。
     * <br>注意 {@code message} 仍是 {@code BAD_REQUEST}——机器码保持不变，别为了改文案去动它。
     */
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiResponse<Object>> handleMaxUploadSize(
            MaxUploadSizeExceededException ex, HttpServletRequest request) {
        log.warn("Upload size exceeded [{} {}]", request.getMethod(), request.getRequestURI());
        return build(ErrorCode.BAD_REQUEST, HttpStatus.PAYLOAD_TOO_LARGE,
                ErrorCode.BAD_REQUEST.getCode(), "文件过大，请压缩后重试", request);
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<ApiResponse<Object>> handleAuth(
            AuthenticationException ex, HttpServletRequest request) {
        log.warn("Authentication failed [{} {}]", request.getMethod(), request.getRequestURI());
        return build(ErrorCode.INVALID_CREDENTIALS, HttpStatus.UNAUTHORIZED, request);
    }

    // ==================== 5xx ====================

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Object>> handleGeneric(
            Exception ex, HttpServletRequest request) {
        log.error("Unhandled exception [{} {}]", request.getMethod(), request.getRequestURI(), ex);
        return build(ErrorCode.INTERNAL_ERROR, HttpStatus.INTERNAL_SERVER_ERROR, request);
    }

    // ==================== Helper ====================

    /** Standard build: uses ErrorCode's code as message, zh as description. */
    private ResponseEntity<ApiResponse<Object>> build(ErrorCode code, HttpStatus status, HttpServletRequest request) {
        ApiResponse<Object> body = new ApiResponse<>();
        body.setSuccess(false);
        body.setMessage(code.getCode());
        body.setDescription(code.getZh());
        body.setTimestamp(java.time.Instant.now().toString());
        body.setPath(request.getRequestURI());
        return ResponseEntity.status(status).body(body);
    }

    /** Build with a custom message (overrides ErrorCode default). */
    private ResponseEntity<ApiResponse<Object>> build(ErrorCode code, HttpStatus status, String customMessage, HttpServletRequest request) {
        return build(code, status, customMessage, code.getZh(), request);
    }

    /** Build with a custom message and description（OP-47：BusinessException 的 description 不再固定套 BAD_REQUEST）。 */
    private ResponseEntity<ApiResponse<Object>> build(ErrorCode code, HttpStatus status, String customMessage, String customDescription, HttpServletRequest request) {
        ApiResponse<Object> body = new ApiResponse<>();
        body.setSuccess(false);
        body.setMessage(customMessage);
        body.setDescription(customDescription);
        body.setTimestamp(java.time.Instant.now().toString());
        body.setPath(request.getRequestURI());
        return ResponseEntity.status(status).body(body);
    }
}
