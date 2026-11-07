package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * CORS 预检必须对所有路径放行——**在真实 servlet 容器里**验证（{@code RANDOM_PORT}）。
 *
 * <p>背景（实测缺陷）：{@code /api/files/admin/**} 的规则不限方法，且排在
 * {@code OPTIONS /**} 的 permitAll 之前；{@code authorizeHttpRequests} 是**先匹配先赢**，
 * 于是浏览器发出的预检（OPTIONS，按规范**不带** Authorization）被当成"需要 ADMIN"判成 401。
 * 又因为安全链没启用 {@code .cors()}，独立的 {@code CorsFilter} 排在安全链之后、根本没跑到，
 * 401 响应不带任何 CORS 头 → 浏览器只报一句
 * "blocked by CORS policy: No 'Access-Control-Allow-Origin' header"，
 * 把真正的 401 盖住。现象是本地跨端口开发（:3000/:3211 → :8080）时**后台"文件库"整页取不到数据**，
 * 而其它后台页正常——因为只有它命中了那条"不限方法"的规则。
 *
 * <p>为什么必须用真实容器而不是 MockMvc：这是**过滤器顺序**的问题，
 * MockMvc 的过滤器装配顺序与真实容器不完全一致，容易测出一个假的绿。
 * 本用例在修复前是红的（已实测），修好后转绿。
 *
 * <p>同时钉住反向：放行预检**不等于**放宽鉴权——不带凭证的真实请求仍须 401。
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
class CorsPreflightIntegrationTest {

    /** 由 Spring 按 RANDOM_PORT 配好根地址的客户端（相对路径即可）。 */
    @Autowired
    private TestRestTemplate rest;

    /** 覆盖各条 matcher 分支：管理端读取 / 文件管理 / 公开 GET / 无方法限制的写操作。 */
    @ParameterizedTest(name = "预检放行 {0}")
    @ValueSource(strings = {
            "/api/files/admin/list?page=0&size=20",
            "/api/products/admin/list?page=0&size=10",
            "/api/products/admin/1",
            "/api/admin/users?page=0&size=20",
            "/api/admin/logs?page=0&size=20",
            "/api/admin/settings",
            "/api/admin/cases?page=0&size=20",
            "/api/admin/news?page=0&size=20",
            "/api/admin/users/1/status",
            "/api/products/batch",
    })
    void preflightIsAllowedForEveryPath(String path) {
        HttpHeaders headers = new HttpHeaders();
        headers.setOrigin("http://localhost:3211");
        headers.setAccessControlRequestMethod(HttpMethod.GET);
        headers.setAccessControlRequestHeaders(List.of("authorization"));

        ResponseEntity<String> resp = rest.exchange(path, HttpMethod.OPTIONS, new HttpEntity<>(headers), String.class);

        assertTrue(resp.getStatusCode().is2xxSuccessful(),
                "预检被拒（" + resp.getStatusCode() + "）：预检按规范不带凭证，任何要求认证/角色的规则"
                        + "一旦先命中它就会把预检判成 401，而 401 又不带 CORS 头，浏览器只会报 CORS 错误。"
                        + "修法是让 OPTIONS /** 的 permitAll 排在所有具体规则之前。");
        assertNotNull(resp.getHeaders().getAccessControlAllowOrigin(),
                "预检响应必须带 Access-Control-Allow-Origin，否则浏览器直接判定跨域失败");
        assertEquals(1, resp.getHeaders().get("Access-Control-Allow-Origin").size(),
                "Access-Control-Allow-Origin 出现了多次：两处 CORS 处理（安全链 + 独立 CorsFilter）叠加，"
                        + "浏览器会因为重复头直接拒绝该响应");
    }

    @Test
    @DisplayName("被安全链拒绝的跨域响应也必须带 CORS 头（OP-84）")
    void rejectedRequestStillCarriesCorsHeaders() {
        HttpHeaders headers = new HttpHeaders();
        headers.setOrigin("http://localhost:3211");

        ResponseEntity<String> resp = rest.exchange("/api/files/admin/list", HttpMethod.GET, new HttpEntity<>(headers), String.class);

        assertEquals(401, resp.getStatusCode().value(), "本用例的前提是这条请求确实被拒");
        List<String> allowOrigin = resp.getHeaders().get("Access-Control-Allow-Origin");
        assertNotNull(allowOrigin,
                "被拒的跨域响应没有 CORS 头：CORS 由排在安全链**之后**的独立 CorsFilter 提供，"
                        + "401 是安全链直接返回的、根本没走到它——浏览器只会显示一句 CORS 错误，"
                        + "把真正的 401 盖住（排查时会先怀疑 CORS 白名单，走弯路）。"
                        + "修法：把 CORS 交给安全链（CorsConfigurationSource bean + .cors()）。");
        assertEquals(1, allowOrigin.size(), "Access-Control-Allow-Origin 出现多次（两处 CORS 处理叠加）");
    }

    @Test
    @DisplayName("放行预检不放宽鉴权：不带凭证的真实请求仍 401")
    void unauthenticatedRequestStillRejected() {
        ResponseEntity<String> resp = rest.exchange("/api/files/admin/list", HttpMethod.GET, null, String.class);

        assertEquals(401, resp.getStatusCode().value(), "预检放行不应让未认证的真实请求也通过");
    }
}
