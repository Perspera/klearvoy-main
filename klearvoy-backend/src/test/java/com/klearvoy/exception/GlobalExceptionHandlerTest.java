package com.klearvoy.exception;

import com.klearvoy.common.ErrorCode;
import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.RegistrationAck;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import jakarta.validation.ConstraintViolationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.core.MethodParameter;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.InsufficientAuthenticationException;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 全局异常映射的"状态码 + 响应体契约"。
 *
 * <p>这个类被每条 API 的失败路径共享，改错一行影响面是全站。这里守三件事：
 * <ol>
 *   <li><b>状态码</b>：401/403/404/405/415/429/500 各自归位——尤其 403（权限）不能被
 *       混进 401（未登录），否则前端会把"没权限"当成"没登录"去刷新 token。</li>
 *   <li><b>脱敏</b>：5xx 的 message 只能是固定的 INTERNAL_ERROR，绝不能把异常原文
 *       或 SQL 细节回给客户端（这里用"响应体里不含敏感串"来守）。</li>
 *   <li><b>OP-47 的 description 语义</b>：BusinessException 的 message 恰好是 ErrorCode
 *       枚举名时，description 要用该枚举的中文，而不是无脑套 BAD_REQUEST 的"请求格式错误"。</li>
 * </ol>
 */
class GlobalExceptionHandlerTest {

    private GlobalExceptionHandler handler;
    private MockHttpServletRequest request;

    @BeforeEach
    void setUp() {
        handler = new GlobalExceptionHandler();
        request = new MockHttpServletRequest("GET", "/api/news");
    }

    /** 仅用于给 MethodParameter 提供宿主方法。 */
    @SuppressWarnings("unused")
    private void dummyEndpoint(Object body) {
    }

    private static <T> void assertEnvelope(ApiResponse<T> body, HttpStatus expected, ErrorCode code, String path) {
        assertFalse(body.isSuccess());
        assertEquals(code.getCode(), body.getMessage());
        assertEquals(code.getZh(), body.getDescription());
        assertEquals(path, body.getPath());
        assertNotNull(body.getTimestamp());
    }

    // ==================== 4xx 映射 ====================

    @Test
    @DisplayName("ResourceNotFoundException → 404 NOT_FOUND，响应只带固定文案（KV-15）")
    void resourceNotFoundMapsTo404() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleResourceNotFound(
                new ResourceNotFoundException("新闻", "id", 42L), request);

        assertEquals(HttpStatus.NOT_FOUND, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertFalse(body.isSuccess());
        assertEquals(ErrorCode.NOT_FOUND.getCode(), body.getMessage());
        assertEquals(ErrorCode.NOT_FOUND.getZh(), body.getDescription());
        assertFalse(String.valueOf(body.getMessage()).contains("新闻"), "具体资源名/英文模板不能进响应");
        assertFalse(String.valueOf(body.getMessage()).contains("42"), "具体 id 不能进响应");
        assertEquals("/api/news", body.getPath());
    }

    @Test
    @DisplayName("BusinessException（自由文本）→ 400，message 与 description 都是该文案")
    void businessExceptionFreeTextKeepsMessage() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleBusiness(
                new BusinessException("文件内容与扩展名不匹配: .jpg"), request);

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEquals("文件内容与扩展名不匹配: .jpg", body.getMessage(), "自由文本要原样透传，前端按它做 i18n");
        assertEquals("文件内容与扩展名不匹配: .jpg", body.getDescription());
        assertEquals(ErrorCode.BAD_REQUEST.getCode(), "BAD_REQUEST");
    }

    @Test
    @DisplayName("BusinessException 的 message 恰为 ErrorCode 名 → description 用该枚举文案（OP-47）")
    void businessExceptionErrorCodeNameGetsMatchingDescription() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleBusiness(
                new BusinessException("EMAIL_ALREADY_EXISTS"), request);

        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEquals("EMAIL_ALREADY_EXISTS", body.getMessage(), "message 是机器码，供前端映射");
        assertEquals(ErrorCode.EMAIL_ALREADY_EXISTS.getZh(), body.getDescription(),
                "此前 description 固定取 BAD_REQUEST 的中文，会配出\"请求格式错误\"这种错配文案");
    }

    @Test
    @DisplayName("BadCredentialsException → 401，不回显账号是否存在")
    void badCredentialsMapsTo401() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleBadCredentials(
                new BadCredentialsException("Bad credentials for a@example.com"), request);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.UNAUTHORIZED, ErrorCode.INVALID_CREDENTIALS, "/api/news");
        assertFalse(String.valueOf(body.getMessage()).contains("a@example.com"),
                "响应体不得回显被尝试的账号（账号枚举）");
    }

    @Test
    @DisplayName("DisabledException → 403 ACCOUNT_DISABLED")
    void disabledMapsTo403() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleDisabled(
                new DisabledException("pending"), request);

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.FORBIDDEN, ErrorCode.ACCOUNT_DISABLED, "/api/news");
    }

    @Test
    @DisplayName("AccessDeniedException → 403 ACCESS_DENIED（不能混成 401）")
    void accessDeniedMapsTo403() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleAccessDenied(
                new AccessDeniedException("no"), request);

        assertEquals(HttpStatus.FORBIDDEN, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.FORBIDDEN, ErrorCode.ACCESS_DENIED, "/api/news");
    }

    /**
     * R-04：「为什么被拒」必须进日志。
     *
     * <p>响应体受错误码契约约束，只能回 {@code ACCESS_DENIED}（10 个语言包共用一份译文），
     * 所以服务层写在异常 message 里的具体原因——「不能移除最后一个可用的管理员」之类——
     * **日志是唯一出口**。这条用例守的就是那个 {@code {}} 占位符别被顺手删掉：删了以后
     * 接口行为完全不变、测试也照旧全绿，但运维从此只看到"无权限"，无从判断下一步该做什么。
     *
     * <p>用 Logback 的 {@code ListAppender} 抓**真实日志事件**（与 {@code DevProfileProductionGuardTest}
     * 同款），不用断言返回值代替：这条行为的全部产物就是日志本身。
     */
    @Test
    @DisplayName("AccessDeniedException → 异常原因写进 warn 日志（响应体只回错误码，日志是唯一出口）")
    void accessDeniedLogsTheReason() {
        Logger logger = (Logger) LoggerFactory.getLogger(GlobalExceptionHandler.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            handler.handleAccessDenied(
                    new AccessDeniedException("不能移除最后一个可用的管理员：系统将再无人能审核注册"), request);
        } finally {
            logger.detachAppender(appender);
        }

        String logged = appender.list.stream()
                .filter(e -> e.getLevel() == Level.WARN)
                .map(ILoggingEvent::getFormattedMessage)
                .collect(Collectors.joining("\n"));
        assertTrue(logged.contains("不能移除最后一个可用的管理员"),
                "异常 message 必须进日志，否则这条 403 在服务端等于没有理由；实际日志: " + logged);
        assertTrue(logged.contains("/api/news"), "日志仍需保留「哪个请求被拒」这个上下文；实际日志: " + logged);
    }

    @Test
    @DisplayName("认证异常兜底 → 401 INVALID_CREDENTIALS")
    void authenticationExceptionMapsTo401() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleAuth(
                new InsufficientAuthenticationException("anonymous"), request);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.UNAUTHORIZED, ErrorCode.INVALID_CREDENTIALS, "/api/news");
    }

    @Test
    @DisplayName("MethodArgumentNotValidException → 400 + 字段级错误明细")
    void validationMapsTo400WithFieldErrors() throws Exception {
        MethodParameter parameter = new MethodParameter(
                GlobalExceptionHandlerTest.class.getDeclaredMethod("dummyEndpoint", Object.class), 0);
        BeanPropertyBindingResult binding = new BeanPropertyBindingResult(new Object(), "newsRequest");
        binding.addError(new FieldError("newsRequest", "title", "标题不能为空"));
        binding.addError(new FieldError("newsRequest", "summary", "摘要不能超过 500 字"));

        ResponseEntity<ApiResponse<Map<String, String>>> resp = handler.handleValidation(
                new MethodArgumentNotValidException(parameter, binding), request);

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        ApiResponse<Map<String, String>> body = resp.getBody();
        assertNotNull(body);
        assertEquals(ErrorCode.VALIDATION_ERROR.getCode(), body.getMessage());
        assertEquals(ErrorCode.VALIDATION_ERROR.getZh(), body.getDescription());
        Map<String, String> data = body.getData();
        assertNotNull(data);
        assertEquals("标题不能为空", data.get("title"));
        assertEquals("摘要不能超过 500 字", data.get("summary"));
        assertEquals(2, data.size());
    }

    @Test
    @DisplayName("口令超过 72 字节 → 与 Bean Validation 相同的 400 字段错误")
    void passwordTooLongMapsToValidationError() {
        request = new MockHttpServletRequest("POST", "/api/auth/register");

        ResponseEntity<ApiResponse<Map<String, String>>> resp = handler.handlePasswordTooLong(
                new PasswordTooLongException("password"), request);

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        ApiResponse<Map<String, String>> body = resp.getBody();
        assertNotNull(body);
        assertEquals(ErrorCode.VALIDATION_ERROR.getCode(), body.getMessage());
        assertEquals(ErrorCode.VALIDATION_ERROR.getZh(), body.getDescription());
        assertEquals("/api/auth/register", body.getPath());
        assertEquals("PASSWORD_TOO_LONG", body.getData().get("password"));
    }

    @Test
    @DisplayName("ConstraintViolationException → 400 VALIDATION_ERROR（路径/查询参数校验）")
    void constraintViolationMapsTo400() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleConstraintViolation(
                new ConstraintViolationException("size must be <= 100", Set.of()), request);

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_ERROR, "/api/news");
    }

    @Test
    @DisplayName("Malformed body → 400 BAD_REQUEST（不回显解析器原文）")
    void messageNotReadableMapsTo400() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleMessageNotReadable(
                new HttpMessageNotReadableException(
                        "JSON parse error: Unexpected character", (HttpInputMessage) null), request);

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.BAD_REQUEST, ErrorCode.BAD_REQUEST, "/api/news");
        assertFalse(String.valueOf(body.getMessage()).contains("Unexpected character"));
    }

    @Test
    @DisplayName("缺失必填参数 → 400 BAD_REQUEST")
    void missingParamMapsTo400() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleMissingParam(
                new MissingServletRequestParameterException("page", "int"), request);

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.BAD_REQUEST, ErrorCode.BAD_REQUEST, "/api/news");
    }

    @Test
    @DisplayName("路径/查询参数类型不匹配 → 400（此前落兜底 500，见 OP-85）")
    void typeMismatchMapsTo400() throws Exception {
        MethodParameter parameter = new MethodParameter(
                GlobalExceptionHandlerTest.class.getDeclaredMethod("dummyEndpoint", Object.class), 0);
        MethodArgumentTypeMismatchException ex = new MethodArgumentTypeMismatchException(
                "abc", Long.class, "id", parameter, new IllegalArgumentException("For input string: \"abc\""));

        ResponseEntity<ApiResponse<Object>> resp = handler.handleTypeMismatch(ex, request);

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        // message 用 ErrorCode 的 code（前端按它做 i18n），description 用其中文文案
        assertEnvelope(body, HttpStatus.BAD_REQUEST, ErrorCode.BAD_REQUEST, "/api/news");
    }

    @Test
    @DisplayName("类型不匹配的 4xx 与兜底 500 的分界：异常原文不得出现在响应里")
    void typeMismatchDoesNotLeakCause() throws Exception {
        MethodParameter parameter = new MethodParameter(
                GlobalExceptionHandlerTest.class.getDeclaredMethod("dummyEndpoint", Object.class), 0);
        MethodArgumentTypeMismatchException ex = new MethodArgumentTypeMismatchException(
                "abc", Long.class, "id", parameter, new IllegalArgumentException("For input string: \"abc\""));

        ApiResponse<Object> body = handler.handleTypeMismatch(ex, request).getBody();

        assertNotNull(body);
        assertFalse(String.valueOf(body.getDescription()).contains("For input string"));
    }

    // ==================== 未映射路径（OP-91）====================

    @Test
    @DisplayName("未映射路径 → 404 NOT_FOUND（此前落兜底 Exception → 500，OP-91）")
    void noResourceFoundMapsTo404() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleNoResourceFound(
                new NoResourceFoundException(HttpMethod.GET, "/api/definitely-not-a-real-path", "/api/definitely-not-a-real-path"), request);

        assertEquals(HttpStatus.NOT_FOUND, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "/api/news");
    }

    @Test
    @DisplayName("未映射路径记 warn（不是 error）：地址打错不该进错误率与告警")
    void noResourceFoundLogsWarnNotError() {
        ch.qos.logback.classic.Logger logger =
                (ch.qos.logback.classic.Logger) LoggerFactory.getLogger(GlobalExceptionHandler.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            handler.handleNoResourceFound(
                    new NoResourceFoundException(HttpMethod.GET, "/api/definitely-not-a-real-path", "/api/definitely-not-a-real-path"), request);

            boolean sawWarn = appender.list.stream().anyMatch(e -> e.getLevel() == Level.WARN);
            boolean sawError = appender.list.stream().anyMatch(e -> e.getLevel() == Level.ERROR);
            assertTrue(sawWarn, "客户端打错地址应记 warn");
            assertFalse(sawError,
                    "不得记 error：error 是错误率与告警的输入，不能被人凭构造 URL 灌噪声、淹掉真实的 500");
        } finally {
            logger.detachAppender(appender);
        }
    }

    @Test
    @DisplayName("方法不支持 → 405 METHOD_NOT_ALLOWED")
    void methodNotSupportedMapsTo405() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleMethodNotSupported(
                new HttpRequestMethodNotSupportedException("PUT"), request);

        assertEquals(HttpStatus.METHOD_NOT_ALLOWED, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.METHOD_NOT_ALLOWED, ErrorCode.METHOD_NOT_ALLOWED, "/api/news");
    }

    @Test
    @DisplayName("Content-Type 不支持 → 415（不是 400）")
    void mediaTypeNotSupportedMapsTo415() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleMediaTypeNotSupported(
                new HttpMediaTypeNotSupportedException("text/plain"), request);

        assertEquals(HttpStatus.UNSUPPORTED_MEDIA_TYPE, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.UNSUPPORTED_MEDIA_TYPE, ErrorCode.BAD_REQUEST, "/api/news");
    }

    @Test
    @DisplayName("上传/请求体超限 → 413 PAYLOAD_TOO_LARGE（复用 BAD_REQUEST code，与 415 同口径）")
    void maxUploadSizeMapsTo413() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleMaxUploadSize(
                new MaxUploadSizeExceededException(1024L), request);

        assertEquals(HttpStatus.PAYLOAD_TOO_LARGE, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        // message 仍复用 BAD_REQUEST 的机器码（与 415 同口径），但 description **不能**跟着用
        // BAD_REQUEST.getZh()："请求格式错误"会把用户引向"改格式"，而实际只要压一下文件。
        // 这里故意不用 assertEnvelope：那个助手断言 description == code.getZh()，正是本用例要反证的口径。
        assertFalse(body.isSuccess());
        assertEquals(ErrorCode.BAD_REQUEST.getCode(), body.getMessage());
        assertEquals("文件过大，请压缩后重试", body.getDescription());
        assertNotEquals(ErrorCode.BAD_REQUEST.getZh(), body.getDescription(),
                "description 若等于 BAD_REQUEST 的中文，说明又退回默认文案了");
        assertEquals("/api/news", body.getPath());
        assertNotNull(body.getTimestamp());
    }

    @Test
    @DisplayName("数据完整性冲突且无法归类 → 400，message 给出可读原因而非 SQL 原文")
    void dataIntegrityMapsTo400() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleDataIntegrity(
                new DataIntegrityViolationException("insert failed",
                        new RuntimeException("Duplicate entry 'AL' for key 'name'")), request);

        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEquals("数据冲突，可能存在关联数据无法删除", body.getMessage());
        assertFalse(String.valueOf(body.getMessage()).contains("Duplicate entry"),
                "SQL 原文只应进日志，不能回给客户端");
    }

    @Test
    @DisplayName("公司编码唯一约束 → 产品编码已存在，而不是泛化的数据冲突")
    void companyCodeUniqueViolationSaysCodeExists() {
        assertCompanyCodeConflict(
                "Duplicate entry 'LM-LONG-副本' for key 'uk_products_active_company_code'");
        assertCompanyCodeConflict(
                "Duplicate entry 'LM-LONG-副本' for key 'products.uk_products_active_company_code'");
        assertCompanyCodeConflict(
                "Duplicate entry 'OLD' for key 'company_code'");
        assertCompanyCodeConflict(
                "Unique index or primary key violation: \"PUBLIC.PRODUCTS(COMPANY_CODE NULLS FIRST) VALUES ( 'ABC' )\"");
    }

    @Test
    @DisplayName("值里带 company_code、或其它非业务唯一键，仍是泛化的数据冲突")
    void otherUniqueViolationStaysGeneric() {
        assertGenericConflict("Duplicate entry 'company_code' for key 'name'");
        assertGenericConflict("Duplicate entry 'uk_products_active_company_code' for key 'uk_series_slug'");
        assertGenericConflict("Data truncation: Data too long for column 'company_code' at row 1");
    }

    @Test
    @DisplayName("users.email 唯一键打在注册接口上 → 201 受理体，不回 EMAIL_ALREADY_EXISTS")
    void emailUniqueViolationOnRegisterLooksLikeSuccess() {
        request = new MockHttpServletRequest("POST", "/api/auth/register");
        assertRegisterAck("Duplicate entry 'a@x.com' for key 'users.email'");
        assertRegisterAck("Duplicate entry 'a@x.com' for key 'email'");
        assertRegisterAck("Unique index or primary key violation: \"PUBLIC.UK_USERS_EMAIL_INDEX ON PUBLIC.USERS(EMAIL)\"");
        assertRegisterAck("Unique index or primary key violation: \"PUBLIC.UK6DOTKOTT2KJSP8VW4D0M25FB7_INDEX_4 "
                + "ON PUBLIC.USERS(EMAIL NULLS FIRST) VALUES ( /* 2 */ 'enum-race@example.com' )\"");
    }

    @Test
    @DisplayName("注册唯一键漏网：请求上的开关快照优先于现查，避免两份受理体形状不同")
    void emailUniqueViolationOnRegisterUsesStampedPendingReview() {
        request = new MockHttpServletRequest("POST", "/api/auth/register");
        request.setAttribute(RegistrationAck.PENDING_REVIEW_REQUEST_ATTR, Boolean.FALSE);
        GlobalExceptionHandler withLookup = new GlobalExceptionHandler(() -> true);

        ApiResponse<Object> body = withLookup.handleDataIntegrity(
                new DataIntegrityViolationException("could not execute statement",
                        new RuntimeException("Duplicate entry 'a@x.com' for key 'users.email'")),
                request).getBody();

        assertNotNull(body);
        assertEquals(RegistrationAck.user(false), body.getData());
    }

    @Test
    @DisplayName("注册唯一键漏网且没有快照：现查开关为 false 时受理体也是 false")
    void emailUniqueViolationOnRegisterReadsCurrentSwitch() {
        request = new MockHttpServletRequest("POST", "/api/auth/register");
        GlobalExceptionHandler withLookup = new GlobalExceptionHandler(() -> false);

        ApiResponse<Object> body = withLookup.handleDataIntegrity(
                new DataIntegrityViolationException("could not execute statement",
                        new RuntimeException("Duplicate entry 'a@x.com' for key 'users.email'")),
                request).getBody();

        assertNotNull(body);
        assertEquals(RegistrationAck.user(false), body.getData());
    }

    @Test
    @DisplayName("users.email 唯一键打在别的接口上 → 泛化数据冲突，仍不点名邮箱已存在")
    void emailUniqueViolationElsewhereStaysGeneric() {
        assertGenericConflict("Duplicate entry 'a@x.com' for key 'users.email'");
        ApiResponse<Object> body = handler.handleDataIntegrity(
                new DataIntegrityViolationException("could not execute statement",
                        new RuntimeException("Duplicate entry 'a@x.com' for key 'email'")),
                request).getBody();
        assertNotNull(body);
        assertFalse(String.valueOf(body.getMessage()).contains("EMAIL_ALREADY_EXISTS"));
        assertFalse(String.valueOf(body.getMessage()).contains("已被注册"));
        assertFalse(String.valueOf(body.getDescription()).contains("已被注册"));
    }

    @Test
    @DisplayName("字典 code 唯一键 → 字典编码已存在（不再与关联数据删不掉混为一谈）")
    void taxonomyCodeUniqueViolationSaysCodeExists() {
        assertSpecificConflict("Duplicate entry 'AL' for key 'materials.code'", "字典编码已存在", "字典编码已存在，请换一个");
        assertSpecificConflict("Duplicate entry 'AL' for key 'code'", "字典编码已存在", "字典编码已存在，请换一个");
        assertSpecificConflict("Duplicate entry 'C01' for key 'uk_product_categories_code'", "字典编码已存在", "字典编码已存在，请换一个");
        assertSpecificConflict("Unique index or primary key violation: \"PUBLIC.UK_MATERIALS_CODE_INDEX ON PUBLIC.MATERIALS(CODE)\"",
                "字典编码已存在", "字典编码已存在，请换一个");
    }

    @Test
    @DisplayName("译文 (parent_id, lang) 唯一键 → 该语言译文已存在")
    void translationUniqueViolationSaysTranslationExists() {
        assertSpecificConflict("Duplicate entry '1-en' for key 'uk_product_translations_product_lang'",
                "该语言译文已存在", "该语言译文已存在，请刷新后重试");
        assertSpecificConflict("Unique index or primary key violation: \"PUBLIC.UK_PRODUCT_TRANSLATIONS_INDEX ON PUBLIC.PRODUCT_TRANSLATIONS(PRODUCT_ID, LANG)\"",
                "该语言译文已存在", "该语言译文已存在，请刷新后重试");
    }

    @Test
    @DisplayName("外键删除冲突 → 数据仍被其他记录引用，无法删除")
    void foreignKeyDeleteViolationSaysStillReferenced() {
        assertSpecificConflict(
                "Cannot delete or update a parent row: a foreign key constraint fails (`db`.`product_materials`, CONSTRAINT `fk_pm_material`)",
                "数据仍被其他记录引用，无法删除", "数据仍被其他记录引用，无法删除");
        assertSpecificConflict(
                "Referential integrity constraint violation: \"FK_PM_MATERIAL: PUBLIC.PRODUCT_MATERIALS FOREIGN KEY(MATERIAL_ID) REFERENCES PUBLIC.MATERIALS(ID)\"",
                "数据仍被其他记录引用，无法删除", "数据仍被其他记录引用，无法删除");
    }

    private void assertCompanyCodeConflict(String sql) {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleDataIntegrity(
                new DataIntegrityViolationException("could not execute statement", new RuntimeException(sql)),
                request);
        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEquals("产品编码已存在", body.getMessage(), sql);
        assertEquals("产品编码已存在", body.getDescription(), sql);
        assertTrue(body.getMessage().contains("编码已存在"), sql);
        assertFalse(body.getMessage().contains("数据冲突"), sql);
        assertFalse(body.getMessage().contains("Duplicate"), sql);
    }

    private void assertRegisterAck(String sql) {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleDataIntegrity(
                new DataIntegrityViolationException("could not execute statement", new RuntimeException(sql)),
                request);
        assertEquals(HttpStatus.CREATED, resp.getStatusCode(), sql);
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body, sql);
        assertTrue(body.isSuccess(), sql);
        assertEquals(RegistrationAck.MESSAGE, body.getMessage(), sql);
        assertNull(body.getDescription(), sql);
        assertNull(body.getPath(), sql);
        assertEquals(RegistrationAck.user(true), body.getData(), sql);
        assertFalse(String.valueOf(body.getMessage()).contains("EMAIL_ALREADY_EXISTS"), sql);
        assertFalse(String.valueOf(body.getMessage()).contains("已被注册"), sql);
    }

    private void assertSpecificConflict(String sql, String expectedMessage, String expectedDescription) {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleDataIntegrity(
                new DataIntegrityViolationException("could not execute statement", new RuntimeException(sql)),
                request);
        assertEquals(HttpStatus.BAD_REQUEST, resp.getStatusCode(), sql);
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body, sql);
        assertEquals(expectedMessage, body.getMessage(), sql);
        assertEquals(expectedDescription, body.getDescription(), sql);
        assertFalse(String.valueOf(body.getMessage()).contains("Duplicate"), sql);
        assertFalse(String.valueOf(body.getMessage()).contains("SQL"), sql);
    }

    private void assertGenericConflict(String sql) {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleDataIntegrity(
                new DataIntegrityViolationException("could not execute statement", new RuntimeException(sql)),
                request);
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEquals("数据冲突，可能存在关联数据无法删除", body.getMessage(), sql);
    }

    // ==================== 限流 ====================

    @Test
    @DisplayName("RateLimitException → 429 + Retry-After 头 + 剩余秒数文案")
    void rateLimitMapsTo429WithRetryAfter() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleRateLimit(
                new RateLimitException("too many", 42L), request);

        assertEquals(HttpStatus.TOO_MANY_REQUESTS, resp.getStatusCode());
        assertEquals("42", resp.getHeaders().getFirst("Retry-After"));
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEquals("RATE_LIMITED", body.getMessage());
        assertTrue(body.getDescription().contains("42"), "文案应告知还要等多久");
    }

    @Test
    @DisplayName("429 的配额名只进日志、不进响应体（契约只允许通用 RATE_LIMITED）")
    void rateLimitLogsTheQuotaNameButNotInBody() {
        // R-05：QuotaService 把「哪个配额用尽、上限多少」写进异常 message。响应体受错误码契约约束
        // 只能回通用 RATE_LIMITED，所以这行日志是运维判断「该调阈值还是该查盗号」的唯一线索。
        // 本用例同时守两个方向：日志里必须有；响应体里必须没有（防有人把它塞回 description）。
        String quotaName = "翻译";
        Logger logger = (Logger) LoggerFactory.getLogger(GlobalExceptionHandler.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        ResponseEntity<ApiResponse<Object>> resp;
        try {
            resp = handler.handleRateLimit(
                    new RateLimitException("「" + quotaName + "」配额已用尽（上限 20 次/分钟）", 17L), request);
        } finally {
            logger.detachAppender(appender);
        }

        String logged = appender.list.stream()
                .filter(e -> e.getLevel() == Level.WARN)
                .map(ILoggingEvent::getFormattedMessage)
                .collect(Collectors.joining("\n"));
        assertTrue(logged.contains("「" + quotaName + "」配额已用尽"),
                "配额名与上限必须进日志，否则 429 无从定位。实际日志: " + logged);
        assertTrue(logged.contains("17s remaining"), "剩余秒数也应同时可见。实际日志: " + logged);

        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEquals("RATE_LIMITED", body.getMessage(), "机器码不变");
        assertFalse(body.getDescription().contains(quotaName),
                "配额名一旦泄漏进响应体，就绕过了错误码契约（10 个语言包共用一份译文）");
    }

    // ==================== JWT ====================

    @Test
    @DisplayName("过期 token → 401 TOKEN_EXPIRED（与无效 token 区分，前端据此决定是否静默续期）")
    void expiredJwtMapsTo401TokenExpired() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleExpiredJwt(
                new ExpiredJwtException(null, null, "expired"), request);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.UNAUTHORIZED, ErrorCode.TOKEN_EXPIRED, "/api/news");
    }

    @Test
    @DisplayName("无效 token → 401 INVALID_TOKEN")
    void invalidJwtMapsTo401InvalidToken() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleJwt(
                new JwtException("malformed"), request);

        assertEquals(HttpStatus.UNAUTHORIZED, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.UNAUTHORIZED, ErrorCode.INVALID_TOKEN, "/api/news");
    }

    // ==================== 乐观锁（OP-49） ====================

    @Test
    @DisplayName("乐观锁冲突 → 409 CONFLICT（不是 400：数据在你编辑期间变了，不是参数写错了）")
    void optimisticLockConflictMapsTo409() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleOptimisticLockConflict(
                new OptimisticLockConflictException(ErrorCode.CONFLICT.getCode()), request);

        assertEquals(HttpStatus.CONFLICT, resp.getStatusCode());
        assertNotNull(resp.getBody());
        assertEnvelope(resp.getBody(), HttpStatus.CONFLICT, ErrorCode.CONFLICT, "/api/news");
    }

    @Test
    @DisplayName("缺版本号 → 同为 409，但 code 为 VERSION_REQUIRED（便于定位是调用方漏传）")
    void missingVersionMapsTo409VersionRequired() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleOptimisticLockConflict(
                new OptimisticLockConflictException(ErrorCode.VERSION_REQUIRED.getCode()), request);

        assertEquals(HttpStatus.CONFLICT, resp.getStatusCode());
        assertNotNull(resp.getBody());
        assertEnvelope(resp.getBody(), HttpStatus.CONFLICT, ErrorCode.VERSION_REQUIRED, "/api/news");
    }

    @Test
    @DisplayName("Hibernate 自己发现的版本不一致 → 409 CONFLICT（此前会落到 500）")
    void springOptimisticLockFailureMapsTo409() {
        ResponseEntity<ApiResponse<Object>> resp = handler.handleSpringOptimisticLockFailure(
                new ObjectOptimisticLockingFailureException("Product", 1L), request);

        assertEquals(HttpStatus.CONFLICT, resp.getStatusCode());
        assertNotNull(resp.getBody());
        assertEnvelope(resp.getBody(), HttpStatus.CONFLICT, ErrorCode.CONFLICT, "/api/news");
    }

    // ==================== 5xx 脱敏 ====================

    @Test
    @DisplayName("未预期异常 → 500 INTERNAL_ERROR，且不泄露异常原文")
    void genericExceptionMapsTo500WithoutLeaking() {
        String secret = "jdbc:mysql://10.0.0.8:3306/klearvoy?password=hunter2";
        ResponseEntity<ApiResponse<Object>> resp = handler.handleGeneric(
                new IllegalStateException(secret), request);

        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, resp.getStatusCode());
        ApiResponse<Object> body = resp.getBody();
        assertNotNull(body);
        assertEnvelope(body, HttpStatus.INTERNAL_SERVER_ERROR, ErrorCode.INTERNAL_ERROR, "/api/news");
        String serialized = body.getMessage() + "|" + body.getDescription() + "|" + body.getData();
        assertFalse(serialized.contains("hunter2"), "5xx 响应绝不能带出连接串等敏感信息");
        assertFalse(serialized.contains("10.0.0.8"), "5xx 响应绝不能带出内网地址");
    }
}
