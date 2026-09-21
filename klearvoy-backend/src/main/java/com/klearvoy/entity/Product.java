
package com.klearvoy.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.Setter;
import lombok.ToString;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Entity
@Table(name = "products")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class Product {
    
    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 乐观锁版本号（OP-49 遗留）：更新请求须回传读取时的值，不一致即 409，防并发编辑互相覆盖。 */
    @Version
    @Column(nullable = false)
    private Long version;
    
    @Column(name = "company_code", unique = true, nullable = false, length = 50)
    private String companyCode;
    
    // 产品名称与描述已迁到翻译表 product_translations（V7 建表 / V8 搬迁）：
    // 一行 = 一个产品的一种语言，含 name/description/review_status。
    // 这里**不再**保留 name_cn/name_en（删掉后所有旧口径 getNameCn()/p.nameCn 都变成
    // 编译错误，由编译器替我们枚举全部改动点；保留则会形成"名称有两个来源"的静默漂移）。
    // 名称/描述由服务层按语言批量装载后注入 ProductResponse.translations。

    @Column(name = "installation_method", nullable = false, length = 50)
    private String installationMethod;
    
    @Column(nullable = false, length = 50)
    private String material;
    
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "series_id", nullable = false)
    private Series series;
    
    @Column(name = "subtype", length = 50)
    private String subtype;
    
    @Column(nullable = false, length = 20)
    private String status = "正常";
    
    @Column(nullable = false, length = 50)
    private String creator;
    
    @Column(columnDefinition = "TEXT")
    private String remark;
    
    @Column(name = "image_path", length = 500)
    private String imagePath;

    @Column(name = "image_paths", columnDefinition = "JSON")
    private String imagePaths;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
    
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
    
    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
    }
    
    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
