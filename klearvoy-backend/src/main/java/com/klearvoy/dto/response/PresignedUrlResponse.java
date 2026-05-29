
package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class PresignedUrlResponse {

    private String uploadUrl;
    private String fileUrl;
    private String filePath;
    private String fileName;
    private Long expirationSeconds;
}
