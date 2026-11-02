package com.klearvoy.translation;

import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.TranslationProviderException;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * {@link OpenAiCompatibleTranslationProvider} 的**离线**集成测试（超时/重试/4xx 分类）。
 *
 * <p><b>为什么用本机 stub 而不是真上游</b>：`mvn test` 绝不能真的打到
 * {@code api.deepseek.com}（会引入网络依赖、慢、且会消耗真实额度）。这里用 JDK 自带的
 * {@code com.sun.net.httpserver.HttpServer} 起一个 **127.0.0.1** 上的桩服务，让真实的
 * {@code RestClient} 走一遍真实 HTTP 栈——既覆盖了"重试/不重试"的行为，又完全不联网。
 *
 * <p>退避基数调到 ~1ms（包级构造），避免"验证重试次数"的用例真的睡几百毫秒。
 * 桩是明文回环，生产策略会拒绝它，所以行为测试走 {@code forOfflineStub}。
 * 另有用例走强制策略，断言密钥在连上桩之前就被拦住。
 */
class OpenAiCompatibleTranslationProviderTest {

    private static final String CHAT_OK_BODY = """
            {"choices":[{"message":{"content":"{\\"ru\\":{\\"name\\":\\"Ручка\\",\\"description\\":null},\\"es\\":{\\"name\\":\\"Tirador\\"}}"}}],\
            "usage":{"prompt_tokens":10,"completion_tokens":20,"total_tokens":30}}""";

    private static final String ERROR_401_BODY = """
            {"error":{"message":"Authentication Fails, Your api key is invalid"}}""";
    private static final String ERROR_429_BODY = """
            {"error":{"message":"Rate limit reached for requests"}}""";
    private static final String ERROR_500_BODY = """
            {"error":{"message":"server boom"}}""";

    private StubServer stub;
    private OpenAiCompatibleTranslationProvider provider;

    @BeforeEach
    void setUp() throws Exception {
        stub = new StubServer();
        stub.start();

        TranslationProperties props = new TranslationProperties();
        props.setEnabled(true);
        props.setProvider("openai-compatible");
        props.setBaseUrl("http://127.0.0.1:" + stub.port());
        props.setApiKey("test-key");
        props.setModel("deepseek-chat");
        props.setTimeoutMs(3000);
        props.setMaxRetries(2);
        // 退避基数 ~1ms：让"重试 2 次"的用例不必真等 500+1000ms。
        provider = OpenAiCompatibleTranslationProvider.forOfflineStub(props, 1L);
    }

    @AfterEach
    void tearDown() {
        stub.stop();
    }

    private static TranslationRequest request() {
        return new TranslationRequest("zh", Map.of("name", "1条形拉手"),
                List.of("ru", "es"), "product");
    }

    @Test
    @DisplayName("正常响应：解析出 lang→fields 与 usage（provider/model/tokens）")
    void parsesTranslationsAndUsage() {
        stub.enqueue(200, CHAT_OK_BODY);

        TranslationResult result = provider.translate(request());

        assertEquals("Ручка", result.translations().get("ru").get("name"));
        assertEquals("Tirador", result.translations().get("es").get("name"));
        assertNotNull(result.usage());
        assertEquals(10, result.usage().promptTokens());
        assertEquals(20, result.usage().completionTokens());
        assertEquals(30, result.usage().totalTokens());
        assertEquals("deepseek-chat", result.usage().model());
        assertEquals("openai-compatible", result.usage().provider());
        assertEquals(1, stub.requestCount(), "正常响应只应调用一次");
    }

    @Test
    @DisplayName("5xx → 指数退避重试，恢复后成功（请求次数 = 失败次数 + 1）")
    void retriesOnServerErrorThenSucceeds() {
        stub.enqueue(500, ERROR_500_BODY);
        stub.enqueue(500, ERROR_500_BODY);
        stub.enqueue(200, CHAT_OK_BODY);

        TranslationResult result = provider.translate(request());

        assertEquals("Ручка", result.translations().get("ru").get("name"));
        assertEquals(3, stub.requestCount(), "两次 5xx 后重试成功，共 3 次请求");
    }

    @Test
    @DisplayName("401 鉴权失败 → **不重试**，立即抛出且上游 message 原样透出")
    void doesNotRetryOn401() {
        stub.enqueue(401, ERROR_401_BODY);

        TranslationProviderException ex = assertThrows(TranslationProviderException.class,
                () -> provider.translate(request()));

        assertEquals(401, ex.getUpstreamStatus());
        assertTrue(ex.getMessage().contains("Authentication Fails"),
                "401 的上游 message 应原样透出，便于一眼看出是 key 不对：实际 " + ex.getMessage());
        assertEquals(1, stub.requestCount(), "4xx 不得重试");
    }

    @Test
    @DisplayName("429 限流 → **不重试**（重试只会加重限流），message 原样透出")
    void doesNotRetryOn429() {
        stub.enqueue(429, ERROR_429_BODY);

        TranslationProviderException ex = assertThrows(TranslationProviderException.class,
                () -> provider.translate(request()));

        assertEquals(429, ex.getUpstreamStatus());
        assertTrue(ex.getMessage().contains("Rate limit"), "429 文案应透出：" + ex.getMessage());
        assertEquals(1, stub.requestCount(), "4xx 不得重试");
    }

    @Test
    @DisplayName("持续 5xx → 用尽 max-retries 后抛错（请求次数 = maxRetries + 1）")
    void throwsAfterExhaustingRetries() {
        stub.enqueue(500, ERROR_500_BODY);  // 后续请求都复用最后一条 → 一直 500

        TranslationProviderException ex = assertThrows(TranslationProviderException.class,
                () -> provider.translate(request()));

        assertEquals(500, ex.getUpstreamStatus());
        assertEquals(3, stub.requestCount(), "max-retries=2 → 最多 3 次请求（首次 + 2 次重试）");
    }

    @Test
    @DisplayName("302 不跟随：Bearer 不会被带到 Location 指向的下一跳")
    void doesNotFollowRedirect() {
        stub.enqueue(302, "");
        stub.enqueue(200, CHAT_OK_BODY);
        TranslationProperties props = new TranslationProperties();
        props.setEnabled(true);
        props.setBaseUrl("http://127.0.0.1:" + stub.port());
        props.setApiKey("test-key");
        props.setModel("deepseek-chat");
        props.setTimeoutMs(3000);
        props.setMaxRetries(0);
        OpenAiCompatibleTranslationProvider offline =
                OpenAiCompatibleTranslationProvider.forOfflineStub(props, 1L);

        assertThrows(TranslationProviderException.class, () -> offline.translate(request()));

        assertEquals(1, stub.requestCount(), "关闭重定向后，302 的 Location 不应再打一次桩");
    }

    @Test
    @DisplayName("强制策略：http://127.0.0.1 在发出密钥前拒绝，桩收不到请求")
    void refusesLoopbackBeforeSendingTheKey() {
        TranslationProperties props = new TranslationProperties();
        props.setEnabled(true);
        props.setBaseUrl("http://127.0.0.1:" + stub.port());
        props.setApiKey("test-key");
        props.setModel("deepseek-chat");
        props.setTimeoutMs(1000);
        props.setMaxRetries(2);
        OpenAiCompatibleTranslationProvider strict = new OpenAiCompatibleTranslationProvider(props, 1L);

        BusinessException ex = assertThrows(BusinessException.class, () -> strict.translate(request()));

        assertTrue(ex.getMessage().contains("已拒绝"), ex.getMessage());
        assertEquals(0, stub.requestCount(), "拒绝之后不能把 Authorization 打到回环地址");
    }

    @Test
    @DisplayName("强制策略：域名解析到元数据地址时拒绝，且解析失败不重试")
    void refusesResolvedMetadataWithoutRetrying() {
        AtomicInteger lookups = new AtomicInteger();
        TranslationProperties props = new TranslationProperties();
        props.setEnabled(true);
        props.setBaseUrl("https://rebind.example/v1");
        props.setApiKey("test-key");
        props.setModel("deepseek-chat");
        props.setTimeoutMs(1000);
        props.setMaxRetries(2);
        OpenAiCompatibleTranslationProvider strict = OpenAiCompatibleTranslationProvider.enforcing(
                props, 0L, host -> {
                    lookups.incrementAndGet();
                    try {
                        return new InetAddress[] {InetAddress.getByName("169.254.169.254")};
                    } catch (UnknownHostException e) {
                        throw new AssertionError(e);
                    }
                });

        BusinessException ex = assertThrows(BusinessException.class, () -> strict.translate(request()));

        assertTrue(ex.getMessage().contains("169.254.169.254"), ex.getMessage());
        assertEquals(1, lookups.get(), "策略拒绝不是网络抖动，不能按 max-retries 再解析");
        assertEquals(0, stub.requestCount());
    }

    /** 本机桩服务：按入队顺序返回响应；耗尽后复用最后一条。 */
    private static final class StubServer {
        private final HttpServer server;
        private final List<Canned> responses = new ArrayList<>();
        private final AtomicInteger count = new AtomicInteger();

        StubServer() throws Exception {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/chat/completions", exchange -> {
                int n = count.incrementAndGet();
                Canned canned = responses.get(Math.min(n - 1, responses.size() - 1));
                byte[] body = canned.body().getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                if (canned.status() >= 300 && canned.status() < 400) {
                    exchange.getResponseHeaders().set("Location",
                            "http://127.0.0.1:" + server.getAddress().getPort() + "/chat/completions");
                }
                exchange.sendResponseHeaders(canned.status(), body.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(body);
                }
            });
        }

        void start() {
            server.start();
        }

        void stop() {
            server.stop(0);
        }

        int port() {
            return server.getAddress().getPort();
        }

        int requestCount() {
            return count.get();
        }

        void enqueue(int status, String body) {
            responses.add(new Canned(status, body));
        }

        private record Canned(int status, String body) {
        }
    }
}
