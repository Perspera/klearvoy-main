package com.klearvoy.translation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.klearvoy.dto.response.TranslationUsage;
import com.klearvoy.exception.TranslationProviderException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * OpenAI 兼容的机翻实现（默认指向 DeepSeek；任何兼容 {@code POST {base-url}/chat/completions}
 * + {@code response_format: json_object} 的服务都可用）。
 *
 * <p>用 Spring 自带的 {@link RestClient}（Spring Framework 6.1+，随 {@code spring-web} 引入），
 * **不引入任何新依赖**。
 *
 * <p><b>超时与重试（设计文档 §7）</b>：连接/读取超时 = {@code translation.timeout-ms}（默认 60s）；
 * 超时与 **5xx** → 指数退避重试至多 {@code translation.max-retries} 次（默认 2）；
 * **4xx（401 鉴权 / 429 限流 / 参数错误）不重试**，立即以 {@link TranslationProviderException}
 * 抛出，且上游的 {@code error.message} **原样透出**（便于一眼看出"是 key 不对"还是"被限流"）。
 *
 * <p>模型返回的 {@code content} 是**一个 JSON 字符串**（{@code response_format=json_object}），
 * 形如 {@code {"ru":{"name":"…"},"es":{…}}}。这里把它解析成 {@code lang → field → Object}，
 * 值保留原始类型（字符串/数字/对象）——"字段类型是否合法"交给
 * {@link TranslationResponseValidator} 判定（见 {@link TranslationResult} 的说明）。
 */
@Slf4j
public class OpenAiCompatibleTranslationProvider implements TranslationProvider {

    /** provider 标识：写入用量与 {@code operation_logs}。 */
    public static final String NAME = "openai-compatible";

    /** 指数退避的首次等待（毫秒）：500、1000、2000… */
    private static final long DEFAULT_INITIAL_BACKOFF_MS = 500L;

    private static final String SYSTEM_PROMPT =
            "You are a professional translator for an industrial furniture-hardware manufacturer. "
                    + "Translate the provided fields accurately and naturally into every requested target language. "
                    + "Preserve numbers, model codes, units and brand names. "
                    + "Return ONLY a JSON object mapping each target language code to an object of translated fields.";

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final TranslationProperties properties;
    private final long initialBackoffMs;
    private final Duration timeout;
    private final TranslationBaseUrlPolicy.HostResolver hostResolver;
    /** 生产为 true。离线桩在 127.0.0.1 上说 HTTP，只能走 {@link #forOfflineStub}。 */
    private final boolean enforceBaseUrlPolicy;

    /**
     * 当前 {@link RestClient} 与其 base URL。
     *
     * <p><b>为什么要缓存 + 比对，而不是构造时建一次</b>：{@code RestClient} 把 base URL 烘进了实例，
     * 而 base URL 从 2026-10-29 起可以在后台改（{@code TranslationSettingsStore} 直接改
     * {@link TranslationProperties}）。构造时建一次的话，"后台把 base URL 从 DeepSeek 换成另一家
     * 兼容服务"会静默不生效——直到重启。这里改成"URL 变了就重建"，代价是一次字符串比较。
     */
    private volatile RestClient restClient;
    private volatile String restClientBaseUrl;

    public OpenAiCompatibleTranslationProvider(TranslationProperties properties) {
        this(properties, DEFAULT_INITIAL_BACKOFF_MS, TranslationBaseUrlPolicy.SYSTEM, true);
    }

    /**
     * 包级构造：允许测试把退避基数调到 ~0ms，避免"验证重试次数"的测试真的睡 500ms×n。
     * 仍然强制 baseUrl 策略。生产路径用 {@link #DEFAULT_INITIAL_BACKOFF_MS}。
     */
    OpenAiCompatibleTranslationProvider(TranslationProperties properties, long initialBackoffMs) {
        this(properties, initialBackoffMs, TranslationBaseUrlPolicy.SYSTEM, true);
    }

    /**
     * 离线桩专用：桩跑在 {@code http://127.0.0.1}，生产策略会在发出密钥之前拒绝。
     * {@link TranslationProviderConfig} 不走这里。
     */
    static OpenAiCompatibleTranslationProvider forOfflineStub(
            TranslationProperties properties, long initialBackoffMs) {
        return new OpenAiCompatibleTranslationProvider(
                properties, initialBackoffMs, TranslationBaseUrlPolicy.SYSTEM, false);
    }

    /** 单测注入解析器，证明出站前会看 DNS 结果，且拒绝时不会重试。 */
    static OpenAiCompatibleTranslationProvider enforcing(
            TranslationProperties properties,
            long initialBackoffMs,
            TranslationBaseUrlPolicy.HostResolver hostResolver) {
        return new OpenAiCompatibleTranslationProvider(properties, initialBackoffMs, hostResolver, true);
    }

    private OpenAiCompatibleTranslationProvider(
            TranslationProperties properties,
            long initialBackoffMs,
            TranslationBaseUrlPolicy.HostResolver hostResolver,
            boolean enforceBaseUrlPolicy) {
        this.properties = properties;
        this.initialBackoffMs = Math.max(0L, initialBackoffMs);
        // 超时不在后台可改范围内（改它要连带改连接池），构造时定死即可。
        this.timeout = Duration.ofMillis(Math.max(1L, properties.getTimeoutMs()));
        this.hostResolver = hostResolver == null ? TranslationBaseUrlPolicy.SYSTEM : hostResolver;
        this.enforceBaseUrlPolicy = enforceBaseUrlPolicy;
    }

    /**
     * 取当前 base URL 对应的客户端；URL 未变则复用，变了就重建。
     *
     * <p>用 JDK 11+ 的 {@code java.net.http.HttpClient}（Spring 的
     * {@link JdkClientHttpRequestFactory}）而不是老的 {@code HttpURLConnection}
     * （{@code SimpleClientHttpRequestFactory}）：后者对 **401 响应体会丢**——实测同一个桩服务，
     * 429 的 {@code error.message} 能读到、401 的却读成空串（只剩 statusText "Unauthorized"），
     * 而需求明确要求"401/429 的 message 原样透出"。JDK HttpClient 对 4xx 响应体读取可靠。
     */
    private RestClient restClient() {
        String currentBaseUrl = properties.getBaseUrl();
        RestClient cached = this.restClient;
        if (cached != null && currentBaseUrl != null && currentBaseUrl.equals(this.restClientBaseUrl)) {
            return cached;
        }
        synchronized (this) {
            if (this.restClient == null || !java.util.Objects.equals(currentBaseUrl, this.restClientBaseUrl)) {
                // 默认就是 NEVER；写死，避免以后改成跟随 302 时把 Bearer 带到元数据地址。
                // 注意：这里是"三道防线"的第 3 道，不能替代 TranslationBaseUrlPolicy 的 DNS 校验
                // （后者与本次建连的解析之间存在 TOCTOU，详见 doCall 里的残余风险说明）。
                HttpClient httpClient = HttpClient.newBuilder()
                        .followRedirects(HttpClient.Redirect.NEVER)
                        .connectTimeout(timeout)
                        .build();
                JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
                factory.setReadTimeout(timeout);
                this.restClient = RestClient.builder()
                        .baseUrl(currentBaseUrl)
                        .requestFactory(factory)
                        .build();
                this.restClientBaseUrl = currentBaseUrl;
            }
            return this.restClient;
        }
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public TranslationResult translate(TranslationRequest request) {
        String requestBody = buildRequestBody(request);
        int maxRetries = Math.max(0, properties.getMaxRetries());
        TranslationProviderException lastFailure = null;

        for (int attempt = 0; attempt <= maxRetries; attempt++) {
            if (attempt > 0) {
                sleep(initialBackoffMs * (1L << (attempt - 1)));
            }
            try {
                return doCall(requestBody);
            } catch (RetryableFailure retryable) {
                lastFailure = retryable.failure();
                log.warn("机翻调用失败（第 {}/{} 次），{}",
                        attempt + 1, maxRetries + 1, lastFailure.getMessage());
            }
        }
        // 到这里说明每次都是可重试失败（超时/5xx）且已用尽重试次数。
        throw lastFailure != null ? lastFailure
                : new TranslationProviderException("翻译服务不可用（未知原因）");
    }

    /** 单次 HTTP 调用 + 解析；可重试失败抛 {@link RetryableFailure}，不可重试失败直接抛异常。 */
    private TranslationResult doCall(String requestBody) {
        // 每次尝试都重新解析：重试间隙域名若改指内网，不能沿用上一次的放行。
        // BusinessException 不是 RetryableFailure，不会被重试循环吃掉。
        //
        // 残余风险（已接受）：这里的 DNS 校验与下面 restClient() 建连时的解析是两次独立查询，
        // 存在 DNS 重绑定 TOCTOU（校验解析到公网、建连解析到内网）。三道防线把窗口压到极短：
        // 1) TranslationBaseUrlPolicy 仅允许 https，且对全量 A/AAAA 记录拒绝内网/链路本地/元数据地址；
        // 2) 同一策略在每次尝试前重跑（重试不沿用旧放行）；
        // 3) restClient() 固定 Redirect.NEVER，302/307 不能把 Bearer 带走。
        // 残余可利用条件：攻击者需赢下两次解析之间的竞态，且内网目标必须持有一张对其域名有效的
        // 证书（否则 TLS 握手失败）。评估为低风险并接受；未采用"受控解析器固定 IP + 自定义 SNI"
        // 方案（需替换 JDK HttpClient 的 DNS 层，成本与维护面大于收益）。
        if (enforceBaseUrlPolicy) {
            TranslationBaseUrlPolicy.assertAllowed(properties.getBaseUrl(), hostResolver);
        }
        String rawResponse;
        try {
            rawResponse = restClient().post()
                    .uri("/chat/completions")
                    .contentType(MediaType.APPLICATION_JSON)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + properties.getApiKey())
                    .body(requestBody)
                    .retrieve()
                    .body(String.class);
        } catch (RestClientResponseException e) {
            int status = e.getStatusCode().value();
            String upstreamMessage = extractUpstreamMessage(e);
            TranslationProviderException failure = new TranslationProviderException(
                    "翻译服务返回错误 " + status + "：" + upstreamMessage, status);
            if (status >= 400 && status < 500) {
                // 4xx：鉴权/限流/参数错误——重试无意义（甚至加重限流），立即失败并透出上游 message。
                throw failure;
            }
            // 5xx：可重试。
            throw new RetryableFailure(failure);
        } catch (ResourceAccessException e) {
            // 连接失败 / 读取超时——可重试。
            throw new RetryableFailure(new TranslationProviderException(
                    "翻译服务超时或无法连接：" + e.getMessage(), 0));
        }

        if (rawResponse == null || rawResponse.isBlank()) {
            throw new TranslationProviderException("翻译服务返回空响应");
        }
        return parseResponse(rawResponse);
    }

    /** 解析 OpenAI 兼容响应：{@code choices[0].message.content} 是一个 JSON 字符串。 */
    private TranslationResult parseResponse(String rawResponse) {
        JsonNode root;
        try {
            root = MAPPER.readTree(rawResponse);
        } catch (Exception e) {
            throw new TranslationProviderException("翻译服务响应不是合法 JSON", e);
        }

        JsonNode contentNode = root.path("choices").path(0).path("message").path("content");
        if (contentNode.isMissingNode() || contentNode.isNull() || contentNode.asText().isBlank()) {
            throw new TranslationProviderException("模型未返回内容（choices[0].message.content 为空）");
        }

        JsonNode translationsNode;
        try {
            translationsNode = MAPPER.readTree(contentNode.asText());
        } catch (Exception e) {
            throw new TranslationProviderException("模型返回的译文不是合法 JSON 对象", e);
        }
        if (!translationsNode.isObject()) {
            throw new TranslationProviderException("模型返回的译文不是 JSON 对象");
        }

        Map<String, Map<String, Object>> translations = new LinkedHashMap<>();
        translationsNode.fields().forEachRemaining(langEntry -> {
            Map<String, Object> fields = new LinkedHashMap<>();
            JsonNode fieldsNode = langEntry.getValue();
            if (fieldsNode != null && fieldsNode.isObject()) {
                fieldsNode.fields().forEachRemaining(fieldEntry ->
                        fields.put(fieldEntry.getKey(), toJavaValue(fieldEntry.getValue())));
            }
            translations.put(langEntry.getKey(), fields);
        });

        return new TranslationResult(translations, parseUsage(root.path("usage")));
    }

    private TranslationUsage parseUsage(JsonNode usageNode) {
        return new TranslationUsage(
                intOrNull(usageNode, "prompt_tokens"),
                intOrNull(usageNode, "completion_tokens"),
                intOrNull(usageNode, "total_tokens"),
                properties.getModel(),
                NAME);
    }

    private static Integer intOrNull(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isNumber() ? value.asInt() : null;
    }

    /**
     * 把 JSON 值转成 Java 对象：字符串→String，数字/布尔→对应包装类型，对象/数组→保留 JsonNode
     * （非 String，交由校验器判为"字段类型非法"）。
     */
    private static Object toJavaValue(JsonNode node) {
        if (node == null || node.isNull()) {
            return null;
        }
        if (node.isTextual()) {
            return node.asText();
        }
        if (node.isNumber()) {
            return node.numberValue();
        }
        if (node.isBoolean()) {
            return node.asBoolean();
        }
        return node;
    }

    /** 从上游错误响应里取 {@code error.message}；取不到则退回响应体原文（截断）。 */
    private static String extractUpstreamMessage(RestClientResponseException e) {
        String body = e.getResponseBodyAsString();
        if (body != null && !body.isBlank()) {
            try {
                JsonNode node = MAPPER.readTree(body);
                JsonNode message = node.path("error").path("message");
                if (message.isTextual() && !message.asText().isBlank()) {
                    return message.asText();
                }
            } catch (Exception ignored) {
                // 非 JSON 错误体：退回原文
            }
            return body.length() > 500 ? body.substring(0, 500) : body;
        }
        return e.getStatusText();
    }

    private String buildRequestBody(TranslationRequest request) {
        try {
            ObjectNode root = MAPPER.createObjectNode();
            root.put("model", properties.getModel());
            root.putObject("response_format").put("type", "json_object");
            root.put("temperature", 0.2);

            ArrayNode messages = root.putArray("messages");
            messages.addObject().put("role", "system").put("content", SYSTEM_PROMPT);

            ObjectNode payload = MAPPER.createObjectNode();
            payload.put("entityType", request.entityType());
            payload.put("sourceLang", request.sourceLang());
            ArrayNode targetLangs = payload.putArray("targetLangs");
            List<String> langs = request.targetLangs() == null ? List.of() : request.targetLangs();
            langs.forEach(targetLangs::add);
            payload.set("fields", MAPPER.valueToTree(request.fields() == null ? Map.of() : request.fields()));

            ObjectNode user = messages.addObject();
            user.put("role", "user");
            user.put("content", "Translate the following payload into each target language. "
                    + "Return ONLY the JSON object of translations.\n" + MAPPER.writeValueAsString(payload));

            return MAPPER.writeValueAsString(root);
        } catch (Exception e) {
            // 本地构造请求失败（不应发生）：直接抛，不做重试。
            throw new TranslationProviderException("构造机翻请求失败", e);
        }
    }

    private static void sleep(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new TranslationProviderException("机翻重试被中断", e);
        }
    }

    /** 内部标记：把"可重试失败"与"不可重试失败"分开（前者继续退避重试，后者立即抛出）。 */
    private static final class RetryableFailure extends RuntimeException {
        private final transient TranslationProviderException failure;

        RetryableFailure(TranslationProviderException failure) {
            super(failure.getMessage(), failure);
            this.failure = failure;
        }

        TranslationProviderException failure() {
            return failure;
        }
    }
}
