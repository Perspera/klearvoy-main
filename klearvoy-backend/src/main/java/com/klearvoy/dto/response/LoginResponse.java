
package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 登录响应。
 *
 * <p><b>OP-125：{@code accessToken} 在 prod 不回传。</b>生产同域下浏览器客户端靠
 * httpOnly Cookie 认证（{@code JwtAuthenticationFilter#setJwtCookie}），响应体里再带一份
 * token 等于把「HttpOnly 防 XSS」的语义作废——任何能读响应体的脚本都能把它抄走。
 * 故生产（{@code app.jwt.cookie-secure=true}）时该字段被置为 {@code null}，
 * 并由 {@link JsonInclude.Include#NON_EMPTY} 整键省略（不是返回 {@code null}，
 * 免得调用方以为「字段在、只是暂时为空」）。
 *
 * <p>dev（{@code cookie-secure=false}）仍照旧回传：本地是
 * {@code localhost:3000 → :8080} 跨端口，Cookie 过不去，前端靠 localStorage Bearer 兜底
 * （见 {@code klearvoy-web/lib/authMode.ts} 的 {@code resolveLocalAuthMode}）。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class LoginResponse {

    /**
     * 仅在 dev 下发；prod 为 {@code null} 且被序列化时省略。
     *
     * <p>用 {@code NON_EMPTY} 而非 {@code NON_NULL}：两者对本字段等效，但空串也能一并挡掉，
     * 不留下「签发出空 token」的缝。
     */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    private String accessToken;

    private String tokenType = "Bearer";
    private UserResponse user;

    public LoginResponse(String accessToken, UserResponse user) {
        this.accessToken = accessToken;
        this.tokenType = "Bearer";
        this.user = user;
    }
}
