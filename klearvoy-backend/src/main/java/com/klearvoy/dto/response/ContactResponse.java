package com.klearvoy.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.klearvoy.entity.Contact;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/**
 * 联系表单留言（后台联系列表 / 详情）。
 *
 * <p>标注依据与 {@link NewsResponse} 相同：**只看数据库约束**（`V1__baseline.sql` 的
 * {@code contacts} 建表语句），列允许 NULL 才标 {@code @Schema(nullable = true)}。
 * {@code name}/{@code email}/{@code message} 是 NOT NULL，有意不标。
 *
 * <p>⚠️ {@code contacts} 这张表的约束比其余内容表**松**：{@code created_at}/{@code updated_at}
 * 在 DDL 里都写着 {@code DEFAULT NULL}（{@code case_projects}/{@code news_articles} 的同名列
 * 都是 NOT NULL），{@code status} 也没有 NOT NULL——实体虽然用 {@code @CreationTimestamp} /
 * {@code @UpdateTimestamp} 和 Java 初值兜了，但**判据只有 DDL 一条**，故一律标可空。
 * 代价是调用方（`app/admin/contacts`）要写判空，而那本来也该写：时间戳为 NULL 时
 * {@code new Date(null)} 会渲染成 1970 年，比显示占位符更难发现。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class ContactResponse {

    /**
     * 管理端列表/详情始终有值。公开创建把这里留空：配合 {@link JsonInclude.Include#NON_NULL}
     * 后键不出现，蜜罐丢弃和真实落库就不会靠 id 的有无或量级被区分开。
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long id;
    private String name;
    private String email;
    @Schema(nullable = true)
    private String phone;
    @Schema(nullable = true)
    private String company;
    @Schema(nullable = true)
    private String subject;
    private String message;
    /** 建表语句里是 {@code DEFAULT NULL}（未声明 NOT NULL），故按 DDL 标可空。 */
    @Schema(nullable = true)
    private String status;
    @Schema(nullable = true)
    private String adminReply;
    @Schema(nullable = true)
    private LocalDateTime createdAt;
    @Schema(nullable = true)
    private LocalDateTime updatedAt;

    public static ContactResponse fromEntity(Contact contact) {
        ContactResponse response = new ContactResponse();
        response.setId(contact.getId());
        response.setName(contact.getName());
        response.setEmail(contact.getEmail());
        response.setPhone(contact.getPhone());
        response.setCompany(contact.getCompany());
        response.setSubject(contact.getSubject());
        response.setMessage(contact.getMessage());
        response.setStatus(contact.getStatus());
        response.setAdminReply(contact.getAdminReply());
        response.setCreatedAt(contact.getCreatedAt());
        response.setUpdatedAt(contact.getUpdatedAt());
        return response;
    }
}
