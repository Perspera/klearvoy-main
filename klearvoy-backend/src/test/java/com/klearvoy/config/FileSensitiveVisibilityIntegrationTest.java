package com.klearvoy.config;

import com.klearvoy.entity.FileRecord;
import com.klearvoy.repository.FileRepository;
import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static com.klearvoy.config.AuthTestSupport.ADMIN_EMAIL;
import static com.klearvoy.config.AuthTestSupport.USER_EMAIL;
import static com.klearvoy.config.AuthTestSupport.bearer;
import static com.klearvoy.config.AuthTestSupport.createUser;
import static com.klearvoy.config.AuthTestSupport.token;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 敏感文件可见性：{@code GET /api/files} 与 {@code GET /api/files/{id}} 对**非 ADMIN** 必须
 * 看不到 {@code sensitive=true} 的文件（OP-96 的兄弟端点收口）。
 *
 * <p><b>为什么必须真实容器、不能用 MockMvc</b>：本缺陷的判据横跨三层——
 * ① URL 授权（{@code SecurityConfig} 的 {@code GET /api/files/**} → {@code .authenticated()}）；
 * ② 控制器从 {@code SecurityContextHolder} 推导角色并传给服务层；
 * ③ 服务层按标记过滤 / 抛 404。
 * MockMvc 在本仓库的既有用法是 {@code @AutoConfigureMockMvc(addFilters = false)}（过滤器不装配），
 * 那样 ① 与 ② 里"真实安全上下文里角色长什么样"这一环就测不到——正是最容易测出假绿的地方。
 *
 * <p><b>三条断言线，缺一条都会漏</b>：
 * <ul>
 *   <li>只测"USER 看不到敏感"会漏掉"把整个列表清空"（过度收紧）——所以同时断言非敏感那条**在**；</li>
 *   <li>只测列表会漏掉 {@code businessId} 分支——控制器在 {@code businessId} 非空时走的是
 *       {@code getFilesByBusinessTypeAndId}，那是"只改另一个方法就绕过"的路径，必须单独锁；</li>
 *   <li>只测 USER 会漏掉"把 ADMIN 一起挡掉"——所以 ADMIN 侧三条都要正向覆盖。</li>
 * </ul>
 *
 * <p><b>为什么 404 而不是 403</b>：403 等于确认"这个 id 存在且是敏感文档"，把列表那里刚堵上的
 * 枚举面挪到"逐 id 试探"上；404 让"不存在"与"存在但你看不到"不可区分。
 *
 * <p>属性与 {@code FileAdminListAuthorizationIntegrationTest} 逐字一致，以复用同一个 Spring 上下文
 * （同库名 {@code klearvoy_cors} 是**有意**的——属性集不同会各建上下文，两边 {@code create-drop}
 * 互清 schema，反而把测试变成互相干扰）。
 */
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
class FileSensitiveVisibilityIntegrationTest {

    private static final String DOC_TYPE = "document";

    /**
     * 本类种子数据的唯一标记。用它当 {@code businessId} 有两个作用：
     * ① 断言只针对"本类种的那两条"，不依赖共享库里还有别的 document 行；
     * ② 让"按 businessId 查"那条断言能精确命中本类的两条。
     */
    private static final String MARKER = "sensitive-visibility-it";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private FileRepository fileRepository;

    @Autowired
    private UserRepository userRepository;

    private Long sensitiveId;
    private Long plainId;
    private String adminToken;
    private String userToken;

    @BeforeEach
    void seed() {
        // 幂等：本类的每个用例都会重跑本方法，且同一 Spring 上下文可能被其它测试类复用——
        // 先按唯一 marker 清掉上次的种子，再重新种，避免 id 漂移与行累积。
        List<FileRecord> stale = fileRepository.findByBusinessTypeAndBusinessId(DOC_TYPE, MARKER);
        if (!stale.isEmpty()) {
            fileRepository.deleteAll(stale);
        }

        sensitiveId = fileRepository.save(file(DOC_TYPE, MARKER, true)).getId();
        plainId = fileRepository.save(file(DOC_TYPE, MARKER, false)).getId();

        createUser(userRepository, ADMIN_EMAIL, "ADMIN", true);
        createUser(userRepository, USER_EMAIL, "USER", true);
        adminToken = token(ADMIN_EMAIL, "ADMIN", 0L, Duration.ofHours(1));
        userToken = token(USER_EMAIL, "USER", 0L, Duration.ofHours(1));
    }

    /** 一条满足 NOT NULL 约束的最小记录；{@code sensitive} 是唯一变量。 */
    private static FileRecord file(String businessType, String businessId, boolean sensitive) {
        FileRecord record = new FileRecord();
        record.setOriginalName(sensitive ? "secrets.pdf" : "public.pdf");
        record.setFileName(sensitive ? "sensitive-visibility.pdf" : "plain-visibility.pdf");
        record.setFilePath("files/document/" + (sensitive ? "sensitive" : "plain") + "-visibility.pdf");
        record.setFileType("application/pdf");
        record.setBusinessType(businessType);
        record.setBusinessId(businessId);
        record.setFileSize(sensitive ? 2048L : 1024L);
        record.setSuffix("pdf");
        record.setSensitive(sensitive);
        return record;
    }

    private ResponseEntity<Map<String, Object>> get(String url, String token) {
        HttpEntity<?> entity = token == null ? HttpEntity.EMPTY : new HttpEntity<>(bearer(token));
        return rest.exchange(url, HttpMethod.GET, entity, new ParameterizedTypeReference<>() {});
    }

    /** 取出 {@code data[]} 里每条记录的 id；非列表/缺失时返回空集合。 */
    private static Set<Long> idsOf(ResponseEntity<Map<String, Object>> resp) {
        Object data = resp.getBody() == null ? null : resp.getBody().get("data");
        if (!(data instanceof List<?> list)) {
            return Set.of();
        }
        Set<Long> ids = new HashSet<>();
        for (Object item : list) {
            if (item instanceof Map<?, ?> row && row.get("id") instanceof Number n) {
                ids.add(n.longValue());
            }
        }
        return ids;
    }

    // ------------------------------------------------------------------
    // ① 列表：USER 看不到敏感那条，但**非敏感那条仍在**（证明不是整列表被清空）
    // ------------------------------------------------------------------

    @Test
    @DisplayName("① 普通用户查列表：敏感那条被过滤，非敏感那条保留")
    void userListHidesSensitiveKeepsPlain() {
        ResponseEntity<Map<String, Object>> resp = get("/api/files?businessType=" + DOC_TYPE, userToken);

        assertEquals(HttpStatus.OK, resp.getStatusCode(), "列表端点仍应是普通用户的合法入口（不得整体收紧为 ADMIN）");
        Set<Long> ids = idsOf(resp);
        assertFalse(ids.contains(sensitiveId),
                "普通用户不得看到敏感文件。若是 200 且含敏感 id，说明过滤没生效或控制器没把角色传下去");
        assertTrue(ids.contains(plainId),
                "非敏感文件必须仍在——否则是「把整个列表清空」的过度收紧：" + ids);
    }

    @Test
    @DisplayName("① ADMIN 查列表：敏感与非敏感两条都能看到（不能把管理员一起挡掉）")
    void adminListSeesBoth() {
        ResponseEntity<Map<String, Object>> resp = get("/api/files?businessType=" + DOC_TYPE, adminToken);

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        Set<Long> ids = idsOf(resp);
        assertTrue(ids.contains(sensitiveId), "管理员必须能看到敏感文件：" + ids);
        assertTrue(ids.contains(plainId), "管理员也必须能看到非敏感文件：" + ids);
    }

    // ------------------------------------------------------------------
    // ② businessId 分支：这是"只改 getFilesByBusinessType 就会绕过"的那条路径
    // ------------------------------------------------------------------

    @Test
    @DisplayName("② 普通用户按 businessId 查：敏感那条同样被过滤（绕过路径必须单独锁住）")
    void userListByBusinessIdHidesSensitive() {
        ResponseEntity<Map<String, Object>> resp =
                get("/api/files?businessType=" + DOC_TYPE + "&businessId=" + MARKER, userToken);

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        Set<Long> ids = idsOf(resp);
        assertFalse(ids.contains(sensitiveId),
                "businessId 分支必须与列表分支同一口径；这里若能看到敏感 id，说明过滤只加在了另一个方法上");
        assertTrue(ids.contains(plainId), "非敏感那条仍应返回：" + ids);
        assertEquals(1, ids.size(), "本 marker 下只应有非敏感那一条：" + ids);
    }

    @Test
    @DisplayName("② ADMIN 按 businessId 查：两条都返回")
    void adminListByBusinessIdSeesBoth() {
        ResponseEntity<Map<String, Object>> resp =
                get("/api/files?businessType=" + DOC_TYPE + "&businessId=" + MARKER, adminToken);

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        assertEquals(2, idsOf(resp).size(), "管理员按 marker 查应拿到本类的两条：" + idsOf(resp));
    }

    // ------------------------------------------------------------------
    // ③ 按 id 查：非管理员查敏感 → 404（不是 403，403 会确认存在性）
    // ------------------------------------------------------------------

    @Test
    @DisplayName("③ 普通用户按 id 查敏感文件 → 404")
    void userGetSensitiveByIdIsNotFound() {
        ResponseEntity<Map<String, Object>> resp = get("/api/files/" + sensitiveId, userToken);

        assertEquals(HttpStatus.NOT_FOUND, resp.getStatusCode(),
                "必须 404 而非 403：403 会确认「该 id 存在且是敏感文档」，等于把枚举面挪到逐 id 试探上");
    }

    @Test
    @DisplayName("③ ADMIN 按 id 查敏感文件 → 200")
    void adminGetSensitiveByIdIsOk() {
        ResponseEntity<Map<String, Object>> resp = get("/api/files/" + sensitiveId, adminToken);

        assertEquals(HttpStatus.OK, resp.getStatusCode());
        assertNotNull(resp.getBody());
        assertEquals(Boolean.TRUE, resp.getBody().get("success"));
    }

    // ------------------------------------------------------------------
    // ④ 防过度收紧：普通用户查**非敏感**文件必须仍能拿到
    // ------------------------------------------------------------------

    @Test
    @DisplayName("④ 普通用户按 id 查非敏感文件 → 200（防过度收紧）")
    void userGetPlainByIdIsOk() {
        ResponseEntity<Map<String, Object>> resp = get("/api/files/" + plainId, userToken);

        assertEquals(HttpStatus.OK, resp.getStatusCode(), "非敏感文件对已登录用户必须仍可读");
        assertNotNull(resp.getBody());
        assertEquals(Boolean.TRUE, resp.getBody().get("success"));
    }

    @Test
    @DisplayName("⑤ 匿名访问两个端点 → 401（授权收紧不能把「必须登录」这条也丢掉）")
    void anonymousIsUnauthorized() {
        assertEquals(HttpStatus.UNAUTHORIZED,
                get("/api/files?businessType=" + DOC_TYPE, null).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED,
                get("/api/files/" + plainId, null).getStatusCode());
    }
}
