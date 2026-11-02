package com.klearvoy.security;

import java.nio.charset.StandardCharsets;

/**
 * BCrypt 只把口令的前 72 个 UTF-8 字节送进算法。
 *
 * <p>Spring Security 6.4+（本仓 Boot 3.5）的 {@code BCryptPasswordEncoder.encode}
 * 与 {@code matches} 对更长的口令抛 {@code IllegalArgumentException}。字符数上限挡不住这件事：
 * 一个汉字是 3 个字节，大约 25 个字就超过 72 字节，却仍能通过 {@code @Size(max = 72)}。
 * 注册和重置要在 {@code encode} 之前拒绝；登录要在 {@code authenticate} 之前按错误口令处理，
 * 否则比对会落成 500，且这次失败不会记入限流。恰好 72 字节仍然合法。
 */
public final class BcryptPasswordLimit {

    /** 恰好 72 字节可以编码；73 字节时 {@code BCrypt.hashpw} 抛 IllegalArgumentException。 */
    public static final int MAX_UTF8_BYTES = 72;

    private BcryptPasswordLimit() {
    }

    /** {@code null} 不算超限——空口令由 {@code @NotBlank} 处理，这里只挡「编码器会拒绝」的长度。 */
    public static boolean exceeds(String rawPassword) {
        if (rawPassword == null) {
            return false;
        }
        return rawPassword.getBytes(StandardCharsets.UTF_8).length > MAX_UTF8_BYTES;
    }
}
