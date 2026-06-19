package com.klearvoy.dto.request;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class CaseRequest {
    private String title;
    private String titleEn;
    private String description;
    private String descriptionEn;
    private String sector;
    private String image;
    private String status;
    private Integer sortOrder;
}
