
package com.klearvoy.dto.response;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/**
 * 用户条目（后台用户列表 / 当前登录用户）。
 *
 * <p>标注依据与 {@link NewsResponse} 相同：**只看数据库约束**（`V1__baseline.sql` 的
 * {@code users} 建表语句 + `V3` 的 token_version 列），列允许 NULL 才标
 * {@code @Schema(nullable = true)}。{@code email}/{@code name}/{@code enabled}/
 * {@code createdAt} 是 NOT NULL，有意不标。
 *
 * <p>⚠️ {@code role} 是"DDL 允许 NULL、但应用层看起来总会填"的边界（建表语句给的是
 * {@code DEFAULT 'USER'}，实体又用 Java 初值兜了一层）：**仍然标**。判据只有 DDL 一条——
 * "应用层总会填"是运行时不变量、没有任何测试保证它（一次原生 SQL 导入或批量 UPDATE
 * 就能造出 NULL 行），把它写进判据等于同时维护两套口径。代价只是调用方多一次判空，
 * 而 {@code app/admin/users} 本来就在写 {@code user.role || 'USER'}。
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class UserResponse {

    private Long id;
    private String email;
    private String name;
    @Schema(nullable = true)
    private String phone;
    @Schema(nullable = true)
    private String company;
    @Schema(nullable = true)
    private String country;
    @Schema(nullable = true)
    private String position;
    @Schema(nullable = true)
    private String sourceChannel;
    /** 建表语句里是 {@code DEFAULT 'USER'}（未声明 NOT NULL），故按 DDL 标可空。 */
    @Schema(nullable = true)
    private String role;
    private Boolean enabled;
    private LocalDateTime createdAt;
}
