package com.klearvoy.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 校对端点（{@code POST /api/admin/translations/{entityType}/{id}/{lang}/review}）的请求体。
 *
 * <p>{@code approved=true} → 该语言 {@code review_status=reviewed}（运营确认无误）；
 * {@code approved=false} → 回到 {@code draft}（撤销校对，可审计）。
 *
 * <p>字段可为空以支持"缺参报错"分支：控制器在 {@code approved == null} 时返回 400，
 * 避免"没带 body 就静默当成通过"这种危险的默认。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class TranslationReviewRequest {

    /** 是否通过校对：true=已校对，false=撤销为草稿。 */
    @Schema(description = "是否通过校对：true=已校对(reviewed)，false=撤销为草稿(draft)")
    private Boolean approved;
}
