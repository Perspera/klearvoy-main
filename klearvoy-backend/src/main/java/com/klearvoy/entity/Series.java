
package com.klearvoy.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.Setter;
import lombok.ToString;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "series")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class Series {
    
    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 乐观锁版本号（OP-49 遗留）：更新请求须回传读取时的值，不一致即 409，防并发编辑互相覆盖。 */
    @Version
    @Column(nullable = false)
    private Long version;
    
    @Column(unique = true, nullable = false, length = 100)
    private String name;

    /**
     * 系列英文名。中文是主语言，英文为副语言；为空时前台回退显示 {@link #name}
     * （与产品 nameCn/nameEn 的回退口径一致）。
     */
    @Column(name = "name_en", length = 100)
    private String nameEn;

    /**
     * URL 标识（小写字母/数字/连字符）。前台用 `?series=<slug>` 过滤，
     * 使同一个系列在各语言下只有**一个** URL（否则中文站的 `?series=1条形`
     * 与英文站的 `?series=one-bar` 会成为两个地址，canonical/hreflang 都会乱）。
     * 允许为空：中文系列名无法转写时就不生成，前台回退按 name 匹配旧链接。
     */
    @Column(length = 100, unique = true)
    private String slug;

    @Column(length = 500)
    private String description;
}
