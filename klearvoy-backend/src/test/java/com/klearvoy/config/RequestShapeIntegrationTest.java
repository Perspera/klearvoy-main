package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * 请求形状错误必须是 **4xx**，不能落 500（OP-85）——**在真实 servlet 容器里**验证。
 *
 * <p>背景（实测缺陷）：路径变量 / 查询参数的**类型**转换失败（`/api/products/abc`、`?page=abc`）
 * 抛的是 {@code MethodArgumentTypeMismatchException}，此前 {@code GlobalExceptionHandler} 没有接管它，
 * 于是落到兜底的 {@code Exception} 分支 → **500 + log.error**。实测 13 处参数都能被一串非数字打成 500。
 * 后果有两个：① 调用方看到"服务器内部错误，请稍后重试"，误导（明明是请求形状不对）；
 * ② 5xx 是错误率与告警的输入，任何人都能凭构造 URL 灌噪声，把真实的 500 淹掉。
 *
 * <p>为什么用真实容器而不是直接调 handler：要证明的是"Spring 的类型转换失败**确实被路由到了**
 * 那个 handler"——只测 handler 本身的话，少一条 {@code @ExceptionHandler} 也照样绿。
 * 数据源与 {@link CorsPreflightIntegrationTest} 用同一组属性，以便复用同一个 Spring 上下文缓存。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_cors;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.sql.init.mode=never",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret"
})
class RequestShapeIntegrationTest {

    @Autowired
    private TestRestTemplate rest;

    /**
     * 只列**公开**端点：管理端要先过鉴权，未带凭证时 401 先返回、根本走不到类型转换，
     * 那样这条测试就变成了"在验证鉴权"而不是"在验证 400"（handler 的映射由
     * {@code GlobalExceptionHandlerTest} 单测覆盖，它是全局的、与端点无关）。
     */
    @ParameterizedTest(name = "非法参数形状 → 400：{0}")
    @ValueSource(strings = {
            "/api/products/abc",
            "/api/products/not-a-number",
            "/api/products?page=abc",
            "/api/products?size=abc",
            "/api/products?seriesId=abc",
    })
    void malformedParamIsClientErrorNotServerError(String path) {
        ResponseEntity<String> resp = rest.getForEntity(path, String.class);

        assertEquals(400, resp.getStatusCode().value(),
                "参数形状不对却返回了 " + resp.getStatusCode().value() + "："
                        + "类型转换失败是客户端错误，必须 4xx。落 500 的代价是双重的——"
                        + "调用方被'服务器内部错误'误导，而 5xx 又是告警输入，"
                        + "任何人都能凭构造 URL 灌噪声、淹掉真实的 500。");
    }
}
