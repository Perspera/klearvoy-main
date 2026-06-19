package com.klearvoy.dto.request;

import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictCreateRequest {

    @NotBlank(message = "NAME_REQUIRED")
    private String name;

    private String code;

    private String description;
}
