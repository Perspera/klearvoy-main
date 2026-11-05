
package com.klearvoy.dto.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 公开注册。登录名就是邮箱（{@code User#getUsername()}），显示名是 {@code name}。
 *
 * <p>字符串上限与 {@code users} 列长一致（{@code V1__baseline.sql}）。超长在进库之前
 * 以 400 {@code VALIDATION_ERROR} 拒绝。口令另有两条上限：字符数 12–72（与前端
 * 「12–72 个字符」对齐），以及 UTF-8 72 字节。后者挡得住大约 25 个汉字——字符数仍合法，
 * 所以服务层在 bcrypt 之前的字节检查保留，不能用这里的 {@code @Size(max = 72)} 替换。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class RegisterRequest {

    @NotBlank(message = "EMAIL_REQUIRED")
    @Email(message = "EMAIL_INVALID")
    @Size(max = 255, message = "EMAIL_TOO_LONG")
    private String email;

    /**
     * 与登录共用 {@link LoginRequest.TrimSurroundingWhitespace}：JSON 先去掉两端空白再交给
     * {@code @Email}。全空白保持原样，{@code @NotBlank} 的 400 不变。直接 {@code setEmail} 不经过 Jackson。
     */
    @JsonDeserialize(converter = LoginRequest.TrimSurroundingWhitespace.class)
    public void setEmail(String email) {
        this.email = email;
    }

    @NotBlank(message = "PASSWORD_REQUIRED")
    @Size(min = 12, message = "PASSWORD_TOO_SHORT")
    @Size(max = 72, message = "PASSWORD_TOO_LONG")
    @Schema(minLength = 12, maxLength = 72)
    private String password;

    @NotBlank(message = "NAME_REQUIRED")
    @Size(max = 100, message = "NAME_TOO_LONG")
    private String name;

    @Size(max = 20, message = "PHONE_TOO_LONG")
    private String phone;

    @Size(max = 255, message = "COMPANY_TOO_LONG")
    private String company;

    @Size(max = 100, message = "COUNTRY_TOO_LONG")
    private String country;

    @Size(max = 100, message = "POSITION_TOO_LONG")
    private String position;

    @Size(max = 100, message = "SOURCE_TOO_LONG")
    private String source;
}
