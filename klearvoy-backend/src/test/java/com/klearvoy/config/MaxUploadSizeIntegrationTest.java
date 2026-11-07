package com.klearvoy.config;

import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

import java.time.Duration;
import java.util.Map;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * 上传/请求体超限必须是 **413**，不能落兜底 500。
 * Spring 7 的客户端按状态码解析，413 对应 {@code HttpStatus.CONTENT_TOO_LARGE}
 * （handler 仍返回同码的 {@code PAYLOAD_TOO_LARGE}）。
 *
 * <p>此前 {@code MaxUploadSizeExceededException} 没有专门 handler，落到 {@code Exception} 兜底 →
 * **500 + log.error**。后果与 OP-85/OP-91 同构：明明是"你发的东西太大"（客户端错误），
 * 却被报成"服务器内部错误"，而 5xx 又是错误率与告警的输入——正常用户传了个大文件就会灌噪声。
 *
 * <p><b>为什么用真实容器而不是 MockMvc</b>：要证明的是"Tomcat 的多部件解析器真的抛了这个异常、
 * 且**客户端真的收到了 413 响应体**"。这里有一处真实风险：Tomcat 的 {@code maxSwallowSize}
 * （默认 2MB）在请求体没被读完时会**提前关连接**——那样客户端拿到的是连接重置而不是 413。
 * MockMvc 不经过真实连接，测不出这个区别，所以必须真实容器 + 真实 multipart 上传。
 *
 * <p>两条触发面都用**本类的测试属性**把上限压小（1KB / 2KB），免得真去传 500MB：
 * ① 单文件超 {@code max-file-size}；② 多部件合计超 {@code max-request-size}。
 * 二者都映射到同一个 {@code MaxUploadSizeExceededException}。
 *
 * <p><b>为什么本类必须用**独立**的 H2 库名（{@code klearvoy_upload}）</b>：本仓其余用
 * {@code klearvoy_cors} 的测试类属性集逐字相同，因而**有意**共享同一个 Spring 上下文
 * （库名相同正是为了复用上下文缓存，**别去动它们**）。而本类多带了 {@code max-file-size} /
 * {@code max-request-size} 两项 → 会起**独立上下文**；若它仍连 {@code klearvoy_cors}，
 * 两个上下文各持一个 {@code ddl-auto=create-drop} 的 Hikari 池同连一库，第二个上下文启动时的 DDL
 * 会把第一个的 schema 清掉（表现为 2 个池同库、2 轮完整 DDL）。当前虽无跨上下文数据依赖、尚无害，
 * 但这是全仓第一个"同库双上下文互清"的隐患——所以本类用独立库名，
 * **别为了"复用上下文缓存"把它改回 {@code klearvoy_cors}**，那正是踩坑的方向。
 */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_upload;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.sql.init.mode=never",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret",
        "spring.servlet.multipart.max-file-size=1KB",
        "spring.servlet.multipart.max-request-size=2KB"
})
class MaxUploadSizeIntegrationTest {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private UserRepository userRepository;

    private String adminToken() {
        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        return token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));
    }

    private static ByteArrayResource fakeFile(int size, String name) {
        return new ByteArrayResource(new byte[size]) {
            @Override
            public String getFilename() {
                return name;
            }
        };
    }

    private ResponseEntity<Map<String, Object>> postMultipart(String url, MultiValueMap<String, Object> form) {
        HttpHeaders headers = bearer(adminToken());
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);
        return rest.exchange(url, HttpMethod.POST, new HttpEntity<>(form, headers),
                new ParameterizedTypeReference<>() {});
    }

    @Test
    @DisplayName("单文件超 max-file-size（4KB>1KB）→ 413（此前落兜底 Exception → 500）")
    void singleFileOverLimit_is413() {
        MultiValueMap<String, Object> form = new LinkedMultiValueMap<>();
        form.add("file", fakeFile(4096, "big.bin"));
        form.add("businessType", "PRODUCT");

        ResponseEntity<Map<String, Object>> resp = postMultipart("/api/files/upload", form);

        assertEquals(HttpStatus.CONTENT_TOO_LARGE, resp.getStatusCode(),
                "上传超限是客户端问题，必须 413。落 500 会被报成'服务器内部错误'，"
                        + "而 5xx 是告警输入——正常用户传个大文件就灌噪声、淹掉真实的 500。"
                        + "Spring 7 起客户端按状态码解析 413 得到 CONTENT_TOO_LARGE。");
        Map<String, Object> body = resp.getBody();
        assertNotNull(body);
        assertEquals(Boolean.FALSE, body.get("success"));
        assertEquals("BAD_REQUEST", body.get("message"), "复用 BAD_REQUEST 的 code（不新增枚举项）");
        // 端到端锁"用户实际看到的文案"：前端 handleResponse 在语言包里查不到 BAD_REQUEST 键时会回退到
        // description，所以这里是后台用户真正读到的字。不能是 BAD_REQUEST 的默认中文"请求格式错误"。
        assertEquals("文件过大，请压缩后重试", body.get("description"),
                "description 必须说清是文件太大，否则用户会去改格式而不是压文件");
        assertEquals("/api/files/upload", body.get("path"));
    }

    @Test
    @DisplayName("多部件合计超 max-request-size（5×700B>2KB，且每片<1KB）→ 413")
    void totalRequestOverLimit_is413() {
        MultiValueMap<String, Object> form = new LinkedMultiValueMap<>();
        for (int i = 0; i < 5; i++) {
            form.add("files", fakeFile(700, "part" + i + ".bin"));
        }
        form.add("businessType", "PRODUCT");

        ResponseEntity<Map<String, Object>> resp = postMultipart("/api/files/batch-upload", form);

        assertEquals(HttpStatus.CONTENT_TOO_LARGE, resp.getStatusCode(),
                "总请求体超限与单文件超限走同一个 MaxUploadSizeExceededException，应同样 413");
    }
}
