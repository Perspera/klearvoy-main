
package com.klearvoy.dto.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.fasterxml.jackson.databind.util.StdConverter;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class LoginRequest {

    @NotBlank(message = "EMAIL_REQUIRED")
    @Email(message = "EMAIL_INVALID")
    @Size(max = 255, message = "EMAIL_TOO_LONG")
    private String email;

    @NotBlank(message = "PASSWORD_REQUIRED")
    private String password;

    /**
     * 只去掉两端空白，不改大小写。
     *
     * <p>{@code @Email} 在进 {@code AuthService} 之前就跑，而它不接受两端空白，
     * 粘贴进来的 {@code "  A@Example.com "} 会直接 400，服务层的归一化根本看不到。
     * 这里只做 trim，让格式校验看到的是去掉空白后的地址；小写仍由
     * {@code AuthService.normalizeEmail} 与注册落库对齐。直接 {@code setEmail} 的调用方
     * 不经过 Jackson，原样保留，归一化仍然发生在认证之前。
     */
    @JsonDeserialize(converter = TrimSurroundingWhitespace.class)
    public void setEmail(String email) {
        this.email = email;
    }

    public static final class TrimSurroundingWhitespace extends StdConverter<String, String> {
        @Override
        public String convert(String value) {
            if (value == null) {
                return null;
            }
            String trimmed = value.trim();
            // 全空白保持原样：@NotBlank / @Email 的 400 与今天一致，不把空白邮箱送进认证。
            return trimmed.isEmpty() ? value : trimmed;
        }
    }
}
