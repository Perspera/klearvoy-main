package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 机翻配置的**脱敏**视图（{@code GET/PUT /api/admin/translations/config}）。
 *
 * <p><b>这个类里没有 api-key 字段，只有掩码</b>：一旦把明文密钥放进响应体，它就会出现在
 * 浏览器 devtools、Nginx 访问日志（若开了 body 记录）、以及任何前端错误上报里。
 * 运营只需要确认"key 还在、前缀对"，不需要把它读回来——所以回显用 {@link #apiKeyMasked}。
 *
 * <p>字段全部非空（无 {@code @Schema(nullable = true)}）：即便没有 key，也返回空串而不是 null，
 * 前端因此不需要为空值分支写判空。
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TranslationConfigResponse {

    /** 机翻是否启用（等价于 {@code translation.enabled}）。 */
    private boolean enabled;

    /** 配置里声明的 provider（{@code openai-compatible} / {@code mock}）。 */
    private String provider;

    /** 运行时实际生效的 provider 名。 */
    private String activeProvider;

    /** 模型名。 */
    private String model;

    /** OpenAI 兼容接口的 base URL。 */
    private String baseUrl;

    /** 是否已保存 API key。 */
    private boolean hasApiKey;

    /** 掩码后的 key（如 {@code sk-abc…wxyz}）；没有 key 时为空串。 */
    private String apiKeyMasked;

    /** key 的来源：{@code file}（后台保存）/ {@code env}（环境变量）/ {@code none}。 */
    private String apiKeySource;

    /** 配置文件绝对路径（后台保存写到哪，出问题时照着这个路径找）。 */
    private String settingsFile;

    /** 配置文件是否已存在。 */
    private boolean settingsFileExists;

    /** 进程是否有权写该配置文件——{@code false} 时保存会失败，UI 应提前提示。 */
    private boolean settingsFileWritable;

    /** 是否在使用 mock provider（假数据）。真机上必须为 {@code false}。 */
    private boolean mockProvider;
}
