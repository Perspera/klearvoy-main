package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.klearvoy.entity.CaseEntity;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.Collections;
import java.util.Map;

/**
 * 案例条目（公开读接口 + 管理端共用）。
 *
 * <p>标注依据与 {@link NewsResponse} 相同：**只看数据库约束**（`V1__baseline.sql` 的
 * {@code case_projects} 建表语句 + `V6` 的 version 列），列允许 NULL 才标
 * {@code @Schema(nullable = true)}。
 *
 * <p>可译内容（标题/描述）已迁到 {@code case_translations}（一行一语言），由服务层批量装载后注入
 * {@code translations}。公开读只保留 {@code reviewed} 行（{@code CaseController.stripUnreviewedTranslations}），
 * 管理端保留全部。
 *
 * <p>{@code status}/{@code version} 库内 NOT NULL，故不标可空。公开读由控制器置 null，
 * 配合字段级 {@code NON_NULL} 让键不出现；管理端有值时仍序列化。{@code version} 仍是
 * 管理端乐观锁令牌（回传不一致 → 409）。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class CaseResponse {
    private Long id;
    /**
     * 多语言标题 + 描述：键为语言码，值为该语言的条目。恒为对象；只包含真实存在的语言行。
     */
    private Map<String, CaseTranslationResponse> translations;
    private String sector;
    @Schema(nullable = true)
    private String image;
    /**
     * 发布状态。库内 NOT NULL，故不标可空。公开查询已限定 {@code PUBLISHED}，
     * 公开读置 null 后因 {@code NON_NULL} 不出现；管理端有值时仍返回。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private String status;
    private Integer sortOrder;
    private LocalDateTime createdAt;
    @Schema(nullable = true)
    private LocalDateTime updatedAt;
    /**
     * 乐观锁版本号（OP-49 遗留）：后台更新时必须原样回传，服务层比对不一致即 409。
     * 库内 NOT NULL，故不标可空。公开读置 null 后因 {@code NON_NULL} 不出现在 JSON。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long version;

    /** 由实体 + 已装载的译文组装（无译文时 translations 为 {}）。 */
    public static CaseResponse fromEntity(CaseEntity entity, Map<String, CaseTranslationResponse> translations) {
        CaseResponse r = new CaseResponse();
        r.setId(entity.getId());
        r.setTranslations(translations == null ? Collections.emptyMap() : translations);
        r.setSector(entity.getSector());
        r.setImage(entity.getImage());
        r.setStatus(entity.getStatus());
        r.setSortOrder(entity.getSortOrder());
        r.setCreatedAt(entity.getCreatedAt());
        r.setUpdatedAt(entity.getUpdatedAt());
        r.setVersion(entity.getVersion());
        return r;
    }
}
