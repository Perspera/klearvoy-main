package com.klearvoy.dto.response;

import com.klearvoy.entity.CaseEntity;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class CaseResponse {
    private Long id;
    private String title;
    private String titleEn;
    private String description;
    private String descriptionEn;
    private String sector;
    private String image;
    private String status;
    private Integer sortOrder;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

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
        return r;
    }
}
