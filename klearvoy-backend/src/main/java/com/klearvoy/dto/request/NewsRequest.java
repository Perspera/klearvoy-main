package com.klearvoy.dto.request;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class NewsRequest {
    private String title;
    private String titleEn;
    private String summary;
    private String summaryEn;
    private String content;
    private String contentEn;
    private String category;
    private String image;
    private String status;
    private Boolean featured;
    private Integer sortOrder;
}
