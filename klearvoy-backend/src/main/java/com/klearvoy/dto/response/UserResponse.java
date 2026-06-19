
package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class UserResponse {

    private Long id;
    private String email;
    private String name;
    private String phone;
    private String company;
    private String country;
    private String position;
    private String sourceChannel;
    private String role;
    private Boolean enabled;
    private LocalDateTime createdAt;
}
