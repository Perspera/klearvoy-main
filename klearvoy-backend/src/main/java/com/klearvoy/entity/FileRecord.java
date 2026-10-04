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
@Table(name = "files")
@Getter
@Setter
@ToString
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@NoArgsConstructor
@AllArgsConstructor
public class FileRecord {

    @Id
    @EqualsAndHashCode.Include
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "original_name", nullable = false, length = 500)
    private String originalName;

    @Column(name = "file_name", nullable = false, length = 500)
    private String fileName;

    @Column(name = "file_url", length = 500)
    private String fileUrl;

    @Column(name = "file_path", nullable = false, length = 500)
    private String filePath;

    @Column(name = "file_type", nullable = false, length = 100)
    private String fileType;

    @Column(name = "business_type", nullable = false, length = 50)
    private String businessType;

    @Column(name = "business_id", length = 100)
    private String businessId;

    @Column(name = "file_size", nullable = false)
    private Long fileSize;

    @Column(length = 20)
    private String suffix;

    @Column(name = "uploader_id")
    private Long uploaderId;

    @Column(name = "uploader_name", length = 100)
    private String uploaderName;

    /**
     * 是否敏感（含密钥/凭据的文档）。敏感文件存私有 bucket，{@code fileUrl} 恒为 null，
     * 只能通过鉴权后的预签名下载端点获取限时链接。
     *
     * <p><b>为什么 name 必须写成反引号包起来的 {@code `sensitive`}</b>：{@code SENSITIVE} 是
     * <b>MySQL 保留字</b>（自 8.0.1-dmr 起）。Hibernate 生成 SQL 时，只有当 {@code @Column.name}
     * 显式带了反引号才会原样输出反引号；否则它输出**裸列名** {@code sensitive}，MySQL 解析器
     * 直接报 {@code ERROR 1064 (42000) You have an error in your SQL syntax}。
     * 后果：本列自 V5 引入起，{@code files} 表的**任何 INSERT 都必然 1064**——上传接口
     * 在 OSS 已上传成功后被回滚清理，表现为"文件上传失败，请稍后重试"（静默了整整一年）。
     * <b>为什么测试没拦住</b>：CI 跑在 H2（{@code MODE=MySQL}）上，H2 不把 {@code SENSITIVE}
     * 当保留字，本地/CI 全绿——MySQL 专属缺陷。守卫见
     * {@code config/FileReservedWordColumnConventionTest}。
     */
    @Column(name = "`sensitive`", nullable = false)
    private Boolean sensitive = false;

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
