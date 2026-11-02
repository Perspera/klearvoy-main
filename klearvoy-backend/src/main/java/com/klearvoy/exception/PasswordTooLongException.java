package com.klearvoy.exception;

/**
 * 口令的 UTF-8 字节数超过 BCrypt 的 72 字节上限。
 *
 * <p>{@link #getMessage()} 固定为 {@code PASSWORD_TOO_LONG}，由全局异常处理映射成
 * 与 Bean Validation 相同的 400 {@code VALIDATION_ERROR}（字段名在 {@link #getField()}）。
 * 不要让它落成未捕获的 {@code IllegalArgumentException} → 500。
 */
public class PasswordTooLongException extends RuntimeException {

    private final String field;

    public PasswordTooLongException(String field) {
        super("PASSWORD_TOO_LONG");
        this.field = field;
    }

    public String getField() {
        return field;
    }
}
