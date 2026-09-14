package com.klearvoy.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ContactReplyRequest {

    @Size(max = 2000, message = "回复内容不能超过 2000 字")
    private String adminReply;

    /** OP-44：状态此前无校验（任意字符串可落库）；白名单与前端 admin/contacts 的三态一致。 */
    @NotBlank(message = "状态不能为空")
    @Pattern(regexp = "PENDING|PROCESSING|COMPLETED", message = "状态只允许 PENDING/PROCESSING/COMPLETED")
    private String status;
}
