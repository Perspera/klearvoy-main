
package com.klearvoy.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "products")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Product {
    
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    
    @Column(name = "company_code", unique = true, nullable = false, length = 50)
    private String companyCode;
    
    @Column(name = "name_cn", nullable = false, length = 200)
    private String nameCn;
    
    @Column(name = "name_en", nullable = false, length = 200)
    private String nameEn;
    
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

    @OneToMany(mappedBy = "product", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<ProductImage> images = new ArrayList<>();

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
