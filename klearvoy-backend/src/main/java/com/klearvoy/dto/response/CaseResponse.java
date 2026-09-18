package com.klearvoy.dto.response;

import com.klearvoy.entity.CaseEntity;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/**
 * 案例条目（公开读接口的返回体）。
 *
 * <p>标注依据与 {@link NewsResponse} 相同：**只看数据库约束**（`V1__baseline.sql` 的
 * {@code case_projects} 建表语句 + `V6` 的 version 列），列允许 NULL 才标
 * {@code @Schema(nullable = true)}。{@code title}/{@code sector}/{@code status}/
 * {@code sortOrder}/{@code createdAt} 是 NOT NULL，有意不标。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class CaseResponse {
    private Long id;
    private String title;
    @Schema(nullable = true)
    private String titleEn;
    @Schema(nullable = true)
    private String description;
    @Schema(nullable = true)
    private String descriptionEn;
    private String sector;
    @Schema(nullable = true)
    private String image;
    private String status;
    private Integer sortOrder;
    private LocalDateTime createdAt;
    @Schema(nullable = true)
    private LocalDateTime updatedAt;
    /** 乐观锁版本号（OP-49 遗留）：后台更新时必须原样回传，服务层比对不一致即 409。 */
    private Long version;

    public static CaseResponse fromEntity(CaseEntity entity) {
        CaseResponse r = new CaseResponse();
        r.setId(entity.getId());
        r.setTitle(entity.getTitle());
        r.setTitleEn(entity.getTitleEn());
        r.setDescription(entity.getDescription());
        r.setDescriptionEn(entity.getDescriptionEn());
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
