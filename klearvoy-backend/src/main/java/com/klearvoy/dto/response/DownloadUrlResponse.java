package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 文件下载链接。
 *
 * <p>非敏感文件返回其公开地址（{@code presigned=false}）；敏感文件返回**限时**预签名地址
 * （{@code presigned=true}），过期即失效，且每次请求都重新签发——这样"链接被转发"的影响
 * 面被压缩到分钟级，而不是像公开 URL 那样永久有效。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class DownloadUrlResponse {

    private String url;

    /** 链接是否失效（敏感文件 true）。前端据此决定要不要提示"链接 X 分钟后失效"。 */
    private Boolean presigned;

    /** 有效期（秒）；非敏感文件为 null。 */
    private Long expiresInSeconds;
}
