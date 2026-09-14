package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 公开端点限流的**上下文级**回归测试。
 *
 * <p>背景：{@link PublicRateLimitFilterTest} 只是直接 new 出过滤器对象，绕过了 Spring 容器——
 * 它无法证明该过滤器真的被注册进应用（B8 的落地状态一度只能靠线上手工探测确认）。
 * 本测试加载完整 Spring 上下文并用 MockMvc 走真实过滤器链，因此能捕获
 * "过滤器存在但没生效" 这类回归。
 *
 * <p>数据源用 H2 内存库（MySQL 兼容模式）替代 MySQL，使测试不依赖外部数据库；
 * Flyway 关闭、Hibernate 按实体建表，避免依赖现库结构。
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_ratelimit;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        // data.sql 是 MySQL 演示数据（含 INSERT IGNORE），H2 下会在 Hibernate 建表前执行而失败；
        // 本测试只需要 schema，不需要演示数据。
        "spring.sql.init.mode=never",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret"
})
class PublicRateLimitIntegrationTest {

    /** 联系表单阈值：5 次 / 60 秒（见 PublicRateLimitFilter.RULES；OP-50 由 10 下调为 5）。 */
    private static final int CONTACT_LIMIT = 5;

    private static final String CONTACT_BODY = """
            {"name":"ratelimit-it","email":"ratelimit-it@example.invalid","message":"rate limit integration test"}
            """;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private PublicRateLimitFilter publicRateLimitFilter;

    @Test
    @DisplayName("过滤器已注册进 Spring 上下文（防止被误删/漏扫描）")
    void filterIsRegisteredAsBean() {
        assertNotNull(publicRateLimitFilter, "PublicRateLimitFilter 必须是容器管理的 Bean");
    }

    @Test
    @DisplayName("MockMvc 真实过滤链下：超出阈值后的 POST /api/contacts 返回 429 + Retry-After")
    void contactEndpointIsRateLimited() throws Exception {
        for (int i = 0; i < CONTACT_LIMIT; i++) {
            mockMvc.perform(post("/api/contacts")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(CONTACT_BODY))
                    .andExpect(status().isCreated());
        }

        mockMvc.perform(post("/api/contacts")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(CONTACT_BODY))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("RATE_LIMITED"));
    }

    @Test
    @DisplayName("GET 不受限流规则约束（未认证应返回 401，而非 429）")
    void getIsNotRateLimited() throws Exception {
        mockMvc.perform(get("/api/contacts"))
                .andExpect(status().isUnauthorized());
    }
}
