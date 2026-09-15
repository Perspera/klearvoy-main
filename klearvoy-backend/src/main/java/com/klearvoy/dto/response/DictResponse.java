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
    /**
     * 乐观锁版本号（OP-49 遗留）：后台更新时必须原样回传，服务层比对不一致即 409。
     * 放在最后，避免打乱既有全参构造调用的参数顺序（新增字段一律追加）。
     */
    private Long version;
}
