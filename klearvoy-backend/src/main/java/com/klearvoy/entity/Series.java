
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

    // 系列名称/描述已迁到翻译表 series_translations（V7 建表 / V9 搬迁）：
    // 一行 = 一个系列的一种语言，含 name/description/review_status。
    // 这里**不再**保留 name/name_en/description（删掉后所有旧口径 getName()/getNameEn() 都变成
    // 编译错误，由编译器替我们枚举全部改动点；保留则会形成"名称有两个来源"的静默漂移）。

    /**
     * URL 标识（小写字母/数字/连字符）。**语言无关的唯一键**——V9 起 {@code name} 列删除后，
     * 它接替成为 series 的唯一键（原唯一索引名就叫 {@code name}，已随列一起删）。
     *
     * <p>前台用 {@code ?series=<slug>} 过滤、{@code /series/<slug>} 作为系列页地址，使同一个
     * 系列在 10 种语言下只有**一个** URL（否则中文站的 {@code ?series=1条形} 与英文站的
     * {@code ?series=one-bar} 会成为两个地址，canonical/hreflang 都会乱）。
     * NOT NULL：由前端必填、服务端 {@code normalizeSlug} 归一化后落库。
     */
    @Column(length = 100, nullable = false, unique = true)
    private String slug;
}
