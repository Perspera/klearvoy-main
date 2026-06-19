package com.klearvoy.dto.request;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictUpdateRequest {

    private String name;

    private String code;

    private String description;
}
