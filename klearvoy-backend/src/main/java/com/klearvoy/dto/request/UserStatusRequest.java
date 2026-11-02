package com.klearvoy.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class UserStatusRequest {

    /**
     * 启用或禁用。必须显式给出：省略或 {@code null} 不能当成 {@code false}，
     * 否则空请求体会把已经启用的用户禁用。
     */
    @NotNull(message = "启用状态不能为空")
    private Boolean enabled;
}
