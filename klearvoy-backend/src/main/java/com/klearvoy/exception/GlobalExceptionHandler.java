package com.klearvoy.exception;

import com.klearvoy.common.ErrorCode;
import com.klearvoy.dto.response.ApiResponse;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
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

import java.util.HashMap;
import java.util.Map;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    // ==================== 4xx — Client Errors ====================

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ApiResponse<Object>> handleResourceNotFound(
            ResourceNotFoundException ex, HttpServletRequest request) {
        log.warn("Resource not found: {} [{} {}]", ex.getMessage(), request.getMethod(), request.getRequestURI());
        return build(ErrorCode.NOT_FOUND, HttpStatus.NOT_FOUND, ex.getMessage(), request);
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
        log.warn("Access denied [{} {}]", request.getMethod(), request.getRequestURI());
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
        log.warn("Rate limit exceeded [{} {}]: {}s remaining", request.getMethod(), request.getRequestURI(), ex.getRetryAfterSeconds());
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

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiResponse<Object>> handleDataIntegrity(
            DataIntegrityViolationException ex, HttpServletRequest request) {
        log.warn("Data integrity violation [{} {}]: {}", request.getMethod(), request.getRequestURI(), ex.getMostSpecificCause().getMessage());
        return build(ErrorCode.BAD_REQUEST, HttpStatus.BAD_REQUEST, "数据冲突，可能存在关联数据无法删除", request);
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
