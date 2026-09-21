package com.klearvoy.dto.response;

import com.klearvoy.translation.Usage;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.Map;

/**
 * 机翻生成端点（{@code POST /api/admin/translations/{entityType}/{id}/generate}）的响应体
 * （设计文档 §3.6）。
 *
 * <p>三份清单 + 用量：
 * <ul>
 *   <li>{@code generated}：本次写入 {@code draft} 的语言 → {@code field → 译文}；</li>
 *   <li>{@code skippedReviewed}：已是 {@code reviewed}、**未被覆盖**的语言；</li>
 *   <li>{@code failed}：失败语言 → 原因（如"模型未返回该语言"/"译文为空"）；</li>
 *   <li>{@code usage}：token 用量（含 {@code provider}/{@code model}）——运营据此分辨真假数据、看成本。</li>
 * </ul>
 * 三个 map/list **恒为对象/数组**（无内容时是 {@code {}}/{@code []}，不是 null），前端无需防空。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class TranslationGenerationResponse {

    /** 本次写入 draft 的语言 → 字段 → 译文。 */
    private Map<String, Map<String, String>> generated;

    /** 已是 reviewed、未被覆盖的语言。 */
    private List<String> skippedReviewed;

    /** 失败语言 → 原因。 */
    private Map<String, String> failed;

    /** token 用量（provider/model/tokens）。 */
    private Usage usage;
}
