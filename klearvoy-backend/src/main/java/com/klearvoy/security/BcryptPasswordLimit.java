package com.klearvoy.security;

import java.nio.charset.StandardCharsets;

/**
 * BCrypt 只把口令的前 72 个 UTF-8 字节送进算法。
 *
 * <p>Spring Security 6.4+（本仓 Boot 3.5）的 {@code BCryptPasswordEncoder.encode}
 * 对更长的新口令抛 {@code IllegalArgumentException}。字符数上限挡不住这件事：
 * 一个汉字是 3 个字节，大约 25 个字就超过 72 字节，却仍能通过 {@code @Size(max = 72)}。
 * 所以字节检查要放在 Bean Validation 通过之后、{@code encode} 之前。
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
