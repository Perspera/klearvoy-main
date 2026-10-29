package com.klearvoy.dto.request;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 后台修改机翻配置的请求体（{@code PUT /api/admin/translations/config}）。
 *
 * <p><b>为什么每个字段都可空</b>：这是**部分更新**语义——前端只提交用户真正改过的那几项，
 * 没提交的项保持原值。用 {@code null} 表示"没改"，而不是"改成空"。
 *
 * <p><b>为什么还要一个 {@code clearApiKey}</b>：{@code apiKey} 用 {@code null}/空串都表示"不改"，
 * 否则运营清空输入框（本意是"我不想改"）就会把 key 删掉。真删 key 必须是**显式**动作，
 * 所以单独给一个布尔开关——这是"删除比修改更危险，要更难触发"的同一条原则。
 *
 * <p><b>{@code enabled} 用 {@code Boolean} 而不是 {@code boolean}</b>：基本类型无法表达"没提交"，
 * 缺省会被 Jackson 解成 {@code false}，一次只想改 model 的请求就会**静默关闭机翻**。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class TranslationConfigRequest {

    /** 是否启用机翻。{@code null} = 不改。 */
    private Boolean enabled;

    /** 新的 API key。{@code null} 或空白 = 不改。 */
    private String apiKey;

    /** 显式清除已保存的 API key。为 {@code true} 时优先于 {@link #apiKey}。 */
    private Boolean clearApiKey;

    /** 模型名。{@code null} 或空白 = 不改。 */
    private String model;

    /** OpenAI 兼容接口的 base URL。{@code null} 或空白 = 不改。 */
    private String baseUrl;
}
