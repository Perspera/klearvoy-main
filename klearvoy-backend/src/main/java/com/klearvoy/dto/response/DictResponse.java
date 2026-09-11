package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class DictResponse {

    private Long id;
    private String code;
    private String name;
    /**
     * 英文名与 URL 标识：**目前只有 series 有**（材质 / 安装方式是代码型字典，无翻译需求），
     * 其余两个字典的这两个字段恒为 null，前台按"有则用、无则回退 name"处理。
     */
    private String nameEn;
    private String slug;
    private String description;
}
