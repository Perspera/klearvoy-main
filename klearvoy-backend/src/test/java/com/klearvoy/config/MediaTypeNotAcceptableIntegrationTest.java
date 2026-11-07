package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * OP-92：请求 {@code Accept} 协商失败必须回 **406**，而不是被 {@code /error} 转发链改写成 **401**（**真实容器**）。
 *
 * <p><b>缺陷链路（本用例逐环守住的点）</b>：本后端只提供 {@code application/json} 的转换器
 * （pom 里没有 {@code jackson-dataformat-xml}）。客户端发 {@code Accept: application/xml} 时，
 * {@code AbstractMessageConverterMethodProcessor#writeWithMessageConverters} 找不到可写类型，
 * 抛 {@code HttpMediaTypeNotAcceptableException}。若 {@code GlobalExceptionHandler} 不为它写 handler，
 * 异常落到兜底的 {@code Exception} 分支 → 返回 500 的 {@code ResponseEntity} → **写这个 500 响应体时
 * 再次协商失败、二次抛出** → 异常逃出 DispatcherServlet → 容器做 error dispatch 转发到 {@code /error}
 * → 而 {@code SecurityConfig} 没有 {@code /error} 规则、落到 {@code anyRequest().authenticated()}
 * → 匿名请求被拦成 **401**。客户端于是看到 401（预期 406）。
 *
 * <p><b>为什么必须真实容器、不能用 MockMvc</b>：本缺陷整条链横跨**内容协商 + 容器 error dispatch +
 * 安全过滤链**三段，MockMvc 的过滤器装配与错误转发行为同真实容器不一致，正是最容易测出假绿的场景。
 * 故用 {@code @SpringBootTest(RANDOM_PORT)} + {@code TestRestTemplate} 打真实 HTTP。
 *
 * <p><b>为什么打 {@code /api/public/news}</b>：该端点已在 {@code SecurityConfig} 里 {@code permitAll}
 * （匿名可达）。这样"返回 401"就**只可能**来自 {@code /error} 那条转发链，判据干净——
 * 不会和"该端点本身要鉴权"混在一起。
 *
 * <p>属性与 {@code FileAdminListAuthorizationIntegrationTest} 第 47~60 行**逐字一致**（含库名
 * {@code klearvoy_cors}），以复用同一个 Spring 上下文缓存（同库名是有意的）。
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
class MediaTypeNotAcceptableIntegrationTest {

    /** 匿名可达的公开端点：用它当靶子，"401"就只可能来自 /error 转发链。 */
    private static final String PUBLIC_ENDPOINT = "/api/public/news";

    /**
     * 与生产代码 {@code GlobalExceptionHandler#handleMediaTypeNotAcceptable} 里写死的中文**逐字一致**。
     * 这条文案是后台用户最终看到的字（前端在语言包里查不到 {@code BAD_REQUEST} 键时会回退用它），
     * 所以断言它而不是 {@code BAD_REQUEST.getZh()}（"请求格式错误"）。
     */
    private static final String EXPECTED_DESCRIPTION =
            "本接口只返回 application/json，请将请求头 Accept 改为 application/json 后重试";

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    private TestRestTemplate rest;

    /** B2 用：裸 socket 打真实端口，逐字节控制请求、确保真的不带 Accept 头。 */
    @LocalServerPort
    private int port;

    /**
     * 带指定 {@code Accept} 头打靶点，body 以 {@code byte[]} 取回。
     *
     * <p>刻意用 {@code byte[]} 而不是 {@code String}：406 响应的 {@code Content-Type} 是
     * {@code application/json}（**不带** charset），{@code TestRestTemplate} 的
     * {@code StringHttpMessageConverter} 在无 charset 时会按 ISO-8859-1 解码，中文会变乱码。
     * 这里自己按 UTF-8 解码，避免为一个测试的读法去改生产代码的文案。
     */
    private ResponseEntity<byte[]> get(String path, String accept) {
        HttpHeaders headers = new HttpHeaders();
        if (accept != null) {
            headers.set(HttpHeaders.ACCEPT, accept);
        }
        return rest.exchange(path, HttpMethod.GET, new HttpEntity<>(headers), byte[].class);
    }

    private JsonNode body(ResponseEntity<byte[]> resp) {
        assertNotNull(resp.getBody(), "响应体不应为空");
        try {
            return JSON.readTree(new String(resp.getBody(), StandardCharsets.UTF_8));
        } catch (Exception e) {
            throw new AssertionError("响应不是合法 JSON：" + new String(resp.getBody(), StandardCharsets.UTF_8), e);
        }
    }

    @Test
    @DisplayName("① Accept: application/xml（本后端写不出）→ 406（此前是 401）")
    void xmlAcceptIsNotAcceptable() {
        ResponseEntity<byte[]> resp = get(PUBLIC_ENDPOINT, "application/xml");

        assertEquals(HttpStatus.NOT_ACCEPTABLE, resp.getStatusCode(),
                "本后端只提供 application/json 转换器，Accept: application/xml 应回 406。"
                        + "若这里是 401，说明 /error 的转发链又被触发了：异常在写 500 响应体时二次协商失败、"
                        + "逃出 DispatcherServlet 被转发到 /error，而 /error 落到 anyRequest().authenticated()。"
                        + "实际状态码=" + resp.getStatusCode());

        JsonNode json = body(resp);
        assertFalse(json.path("success").asBoolean(), "失败响应 success 应为 false：" + json);
        assertEquals("BAD_REQUEST", json.path("message").asText(),
                "message 保持机器码 BAD_REQUEST 不变（契约快照用）：" + json);
        assertEquals(EXPECTED_DESCRIPTION, json.path("description").asText(),
                "description 必须是自定义中文（前端查不到 BAD_REQUEST 键时会回退用它）：" + json);
        assertEquals(PUBLIC_ENDPOINT, json.path("path").asText(),
                "path 应回原请求 URI：" + json);
    }

    @Test
    @DisplayName("② 对照组：Accept: application/json → 200（修复没有误伤正常客户端）")
    void jsonAcceptStillWorks() {
        ResponseEntity<byte[]> resp = get(PUBLIC_ENDPOINT, "application/json");

        assertEquals(HttpStatus.OK, resp.getStatusCode(),
                "正常 JSON 客户端必须仍拿到 200（修复只应影响协商失败的路径）。实际=" + resp.getStatusCode());
        assertTrue(body(resp).path("success").asBoolean(), "成功响应 success 应为 true");
    }

    @Test
    @DisplayName("③ 换一个同样写不出的 Accept（text/plain）→ 同样 406（挡住只在 xml 上打补丁的假修复）")
    void anyUnwritableAcceptIsNotAcceptable() {
        ResponseEntity<byte[]> resp = get(PUBLIC_ENDPOINT, "text/plain");

        assertEquals(HttpStatus.NOT_ACCEPTABLE, resp.getStatusCode(),
                "协商失败与具体媒体类型无关——text/plain 也应回 406。"
                        + "若这条不红而 ① 通过，说明修复只在 xml 上生效（打补丁式假修复）。"
                        + "实际=" + resp.getStatusCode());

        JsonNode json = body(resp);
        assertEquals("BAD_REQUEST", json.path("message").asText(), "message 应为 BAD_REQUEST：" + json);
        assertEquals(EXPECTED_DESCRIPTION, json.path("description").asText(),
                "description 应为同一句自定义中文：" + json);
    }

    // ======================================================================
    // 过度触发防护：新 handler 只应在"协商不出任何可写类型"时生效。
    // 凡是能协商出 application/json 的 Accept 变体（通配 / 缺省 / 带 q 值），必须仍走 200。
    // ======================================================================

    @Test
    @DisplayName("B1 通配 Accept: */* → 200（通配必须仍走正常路径，不能被 406 误伤）")
    void wildcardAcceptStillServed() {
        ResponseEntity<byte[]> resp = get(PUBLIC_ENDPOINT, "*/*");

        assertEquals(HttpStatus.OK, resp.getStatusCode(),
                "Accept: */* 能协商出 application/json，必须 200，不能被新的 406 handler 误伤。实际=" + resp.getStatusCode());
        assertTrue(body(resp).path("success").asBoolean(), "成功响应 success 应为 true");
    }

    @Test
    @DisplayName("B2 不带 Accept 头 → 200（裸 socket 逐字节控制，确认请求里真的没有 Accept）")
    void noAcceptHeaderStillServed() throws Exception {
        // 用裸 socket 而不是 TestRestTemplate：后者可能替我们注入默认 Accept 头，
        // 那样测的就不是"缺省"而是"某个 */* 变体"。这里逐字节自己写请求行/头，绝不发 Accept。
        String statusLine;
        try (Socket socket = new Socket("localhost", port)) {
            OutputStream out = socket.getOutputStream();
            out.write(("GET " + PUBLIC_ENDPOINT + " HTTP/1.1\r\n"
                    + "Host: localhost:" + port + "\r\n"
                    + "Connection: close\r\n"
                    + "\r\n").getBytes(StandardCharsets.US_ASCII));
            out.flush();
            BufferedReader reader = new BufferedReader(
                    new InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII));
            statusLine = reader.readLine();
        }

        assertNotNull(statusLine, "未读到响应状态行");
        assertTrue(statusLine.startsWith("HTTP/1.1 200"),
                "不带 Accept 头时 Spring 按 */* 处理、能协商出 json，应 200。实际状态行=" + statusLine);
    }

    @Test
    @DisplayName("B3 Accept: application/json;q=0.9, application/xml;q=0.1 → 200（能协商出 json 就不该 406）")
    void qValuePrefersJson() {
        ResponseEntity<byte[]> resp = get(PUBLIC_ENDPOINT, "application/json;q=0.9, application/xml;q=0.1");

        assertEquals(HttpStatus.OK, resp.getStatusCode(),
                "Accept 里含可满足的 application/json（哪怕 q 更低），协商应成功 → 200，不能 406。实际=" + resp.getStatusCode());
        assertTrue(body(resp).path("success").asBoolean(), "成功响应 success 应为 true");
    }
}
