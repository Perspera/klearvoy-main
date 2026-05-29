
package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class BatchUploadResponse {

    private Integer successCount;
    private Integer failCount;
    private List&lt;FileResponse&gt; successFiles;
    private List&lt;String&gt; failFiles;
}
