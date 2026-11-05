package com.klearvoy.dto.request;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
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

    /**
     * 公开留资邮箱。不用 {@code @Email}：Hibernate Validator 把本地部分卡在 64（RFC 5321）。
     * 下载弹窗把本地部分当作姓名，本地部分一超过 64，这条规则就先 400；
     * 姓名截到 100 也存不进去，销售收不到线索。
     * 形态与前端 {@code isEmail} 相同（{@code a@b.c}），长度另由 {@code @Size(max = 200)} 卡住。
     * 登录 / 注册仍用 {@code @Email}，不在这里放宽。
     */
    @NotBlank(message = "邮箱不能为空")
    @Pattern(regexp = "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", message = "邮箱格式不正确")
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
     *
     * <p>故意不加 {@code @Size}。超长若先被 Bean Validation 打成 400，
     * {@code GlobalExceptionHandler} 会把字段名 {@code website} 放进 {@code data}，
     * 机器人就能把它和 201 受理体区分开，并学到这个字段的名字。任意非空（含超过 200）
     * 都走蜜罐分支。长度交给既有请求体上限和联系表单限流（5 次/分）。
     */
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
