package com.klearvoy.dto.request;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ContactCreateRequest {

    @NotBlank(message = "姓名不能为空")
    @Size(max = 100, message = "姓名不能超过 100 字")
    private String name;

    @NotBlank(message = "邮箱不能为空")
    @Email(message = "邮箱格式不正确")
    @Size(max = 200, message = "邮箱不能超过 200 字")
    private String email;

    @Size(max = 50, message = "电话不能超过 50 字")
    private String phone;

    @Size(max = 200, message = "公司不能超过 200 字")
    private String company;

    @Size(max = 200, message = "主题不能超过 200 字")
    private String subject;

    /** OP-44：message 落 TEXT 列且此前无上限，公开接口可被灌超长内容。 */
    @NotBlank(message = "留言不能为空")
    @Size(max = 5000, message = "留言不能超过 5000 字")
    private String message;

    /**
     * 蜜罐字段（OP-50）。正常访客看不到它（前端用绝对定位移出视口 + tabindex=-1 + autocomplete=off），
     * 但批量脚本会把页面上所有 input 都填上。非空即视为机器人提交，服务端静默丢弃、不落库。
     */
    @Size(max = 200, message = "字段过长")
    private String website;

    /**
     * 蜜罐是否命中（非空即命中）。
     * 这是服务端派生判断，不是客户端要传的字段。不标 {@code @JsonIgnore} 时，
     * Jackson 会把它收成 {@code honeypotTriggered} 写进契约。
     */
    @JsonIgnore
    public boolean isHoneypotTriggered() {
        return website != null && !website.isBlank();
    }
}
