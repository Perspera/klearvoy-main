package com.klearvoy.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 公开面快照（**真实容器**，匿名请求）。
 *
 * <p><b>目的</b>：把审计报告第四节的「104 个端点」固化成两份常量清单——
 * 24 个设计公开端点（{@link #PUBLIC}）与 80 个需要身份/角色的端点（{@link #PROTECTED}）。
 * 任何一次「顺手把某条规则放宽」都会让对应端点的匿名响应从 401/403 变成 200/400，
 * 或者反之，从而让本测试变红。
 *
 * <p><b>为什么是「双向」</b>：
 * <ul>
 *   <li>公开清单逐条断言**不是** 401/403（可能 200/400/404/415，都算"安全过滤器放行"）；</li>
 *   <li>受保护清单逐条断言**是** 401/403（未登录必须被拦截，包括 39 条仅方法注解的端点）；</li>
 *   <li>两份清单的并集 = 审计的全部 104 个端点，且互不重叠（断言规模与不相交）。</li>
 * </ul>
 *
 * <p>新增端点时本测试**不会自动覆盖**：这正是它存在的意义——迫使作者同时更新清单，
 * 并在更新时回答「这个端点到底该公开还是该受保护」。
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
class PublicEndpointAuthorizationSnapshotTest {

    private record Endpoint(HttpMethod method, String path) {
        @Override
        public String toString() {
            return method + " " + path;
        }
    }

    /** 设计公开的 24 个端点：匿名必须能穿过安全过滤器。 */
    private static final List<Endpoint> PUBLIC = List.of(
            // —— 公开写入口：注册 / 登录 / 登出 / 联系表单提交 ——
            new Endpoint(HttpMethod.POST, "/api/auth/register"),
            new Endpoint(HttpMethod.POST, "/api/auth/login"),
            new Endpoint(HttpMethod.POST, "/api/auth/logout"),
            new Endpoint(HttpMethod.POST, "/api/contacts"),
            // —— 产品公开读（列表 / 详情 / 搜索 / 编码 / 材质）——
            new Endpoint(HttpMethod.GET, "/api/products"),
            new Endpoint(HttpMethod.GET, "/api/products/1"),
            new Endpoint(HttpMethod.GET, "/api/products/search?keyword=x"),
            new Endpoint(HttpMethod.GET, "/api/products/code/KV-1"),
            new Endpoint(HttpMethod.GET, "/api/products/material/steel"),
            // —— 公开内容 / 设置 / 健康检查 ——
            new Endpoint(HttpMethod.GET, "/api/public/settings"),
            new Endpoint(HttpMethod.GET, "/api/public/cases"),
            new Endpoint(HttpMethod.GET, "/api/public/cases/sectors"),
            new Endpoint(HttpMethod.GET, "/api/public/cases/1"),
            new Endpoint(HttpMethod.GET, "/api/public/news"),
            new Endpoint(HttpMethod.GET, "/api/public/news/categories"),
            new Endpoint(HttpMethod.GET, "/api/public/news/1"),
            new Endpoint(HttpMethod.GET, "/api/public/health"),
            new Endpoint(HttpMethod.GET, "/api/public/health/readiness"),
            // —— 字典公开读（精确路径，不含 /admin/list）——
            new Endpoint(HttpMethod.GET, "/api/series"),
            new Endpoint(HttpMethod.GET, "/api/materials"),
            new Endpoint(HttpMethod.GET, "/api/installation-methods"),
            new Endpoint(HttpMethod.GET, "/api/product-categories"),
            new Endpoint(HttpMethod.GET, "/api/product-styles"),
            new Endpoint(HttpMethod.GET, "/api/surface-finishes")
    );

    /** 受保护的 80 个端点：匿名必须被 401/403 拦截。 */
    private static final List<Endpoint> PROTECTED = List.of(
            // 本人信息
            new Endpoint(HttpMethod.GET, "/api/auth/me"),
            // 健康检查运维明细（1）：公开面只留聚合状态，明细收敛到 ADMIN
            new Endpoint(HttpMethod.GET, "/api/admin/health/readiness"),
            // 案例管理端（7）
            new Endpoint(HttpMethod.GET, "/api/admin/cases"),
            new Endpoint(HttpMethod.GET, "/api/admin/cases/deleted"),
            new Endpoint(HttpMethod.GET, "/api/admin/cases/1"),
            new Endpoint(HttpMethod.POST, "/api/admin/cases"),
            new Endpoint(HttpMethod.PUT, "/api/admin/cases/1"),
            new Endpoint(HttpMethod.DELETE, "/api/admin/cases/1"),
            new Endpoint(HttpMethod.POST, "/api/admin/cases/1/restore"),
            // 联系表单管理端（6）
            new Endpoint(HttpMethod.GET, "/api/contacts"),
            new Endpoint(HttpMethod.GET, "/api/contacts/1"),
            new Endpoint(HttpMethod.PUT, "/api/contacts/1"),
            new Endpoint(HttpMethod.DELETE, "/api/contacts/1"),
            new Endpoint(HttpMethod.GET, "/api/contacts/status/PENDING"),
            new Endpoint(HttpMethod.GET, "/api/contacts/export"),
            // 文件（7）
            new Endpoint(HttpMethod.POST, "/api/files/upload"),
            new Endpoint(HttpMethod.POST, "/api/files/batch-upload"),
            new Endpoint(HttpMethod.GET, "/api/files/1/download-url"),
            new Endpoint(HttpMethod.GET, "/api/files?businessType=PRODUCT"),
            new Endpoint(HttpMethod.GET, "/api/files/1"),
            new Endpoint(HttpMethod.DELETE, "/api/files/1"),
            new Endpoint(HttpMethod.GET, "/api/files/admin/list"),
            // 字典管理端读（6）
            new Endpoint(HttpMethod.GET, "/api/series/admin/list"),
            new Endpoint(HttpMethod.GET, "/api/materials/admin/list"),
            new Endpoint(HttpMethod.GET, "/api/installation-methods/admin/list"),
            new Endpoint(HttpMethod.GET, "/api/product-categories/admin/list"),
            new Endpoint(HttpMethod.GET, "/api/product-styles/admin/list"),
            new Endpoint(HttpMethod.GET, "/api/surface-finishes/admin/list"),
            // 字典写（18）
            new Endpoint(HttpMethod.POST, "/api/series"),
            new Endpoint(HttpMethod.PUT, "/api/series/1"),
            new Endpoint(HttpMethod.DELETE, "/api/series/1"),
            new Endpoint(HttpMethod.POST, "/api/materials"),
            new Endpoint(HttpMethod.PUT, "/api/materials/1"),
            new Endpoint(HttpMethod.DELETE, "/api/materials/1"),
            new Endpoint(HttpMethod.POST, "/api/installation-methods"),
            new Endpoint(HttpMethod.PUT, "/api/installation-methods/1"),
            new Endpoint(HttpMethod.DELETE, "/api/installation-methods/1"),
            new Endpoint(HttpMethod.POST, "/api/product-categories"),
            new Endpoint(HttpMethod.PUT, "/api/product-categories/1"),
            new Endpoint(HttpMethod.DELETE, "/api/product-categories/1"),
            new Endpoint(HttpMethod.POST, "/api/product-styles"),
            new Endpoint(HttpMethod.PUT, "/api/product-styles/1"),
            new Endpoint(HttpMethod.DELETE, "/api/product-styles/1"),
            new Endpoint(HttpMethod.POST, "/api/surface-finishes"),
            new Endpoint(HttpMethod.PUT, "/api/surface-finishes/1"),
            new Endpoint(HttpMethod.DELETE, "/api/surface-finishes/1"),
            // 新闻管理端（7）
            new Endpoint(HttpMethod.GET, "/api/admin/news"),
            new Endpoint(HttpMethod.GET, "/api/admin/news/deleted"),
            new Endpoint(HttpMethod.GET, "/api/admin/news/1"),
            new Endpoint(HttpMethod.POST, "/api/admin/news"),
            new Endpoint(HttpMethod.PUT, "/api/admin/news/1"),
            new Endpoint(HttpMethod.DELETE, "/api/admin/news/1"),
            new Endpoint(HttpMethod.POST, "/api/admin/news/1/restore"),
            // 操作日志（1）
            new Endpoint(HttpMethod.GET, "/api/admin/logs"),
            // 产品（12）
            new Endpoint(HttpMethod.POST, "/api/products"),
            new Endpoint(HttpMethod.POST, "/api/products/1/copy"),
            new Endpoint(HttpMethod.PUT, "/api/products/1"),
            new Endpoint(HttpMethod.DELETE, "/api/products/1"),
            new Endpoint(HttpMethod.DELETE, "/api/products/batch"),
            new Endpoint(HttpMethod.GET, "/api/products/export"),
            new Endpoint(HttpMethod.GET, "/api/products/check-code/KV-1"),
            new Endpoint(HttpMethod.GET, "/api/products/admin/list"),
            new Endpoint(HttpMethod.GET, "/api/products/admin/1"),
            new Endpoint(HttpMethod.GET, "/api/products/admin/deleted"),
            new Endpoint(HttpMethod.POST, "/api/products/admin/1/restore"),
            new Endpoint(HttpMethod.DELETE, "/api/products/admin/1/purge"),
            // 系统设置（2）
            new Endpoint(HttpMethod.GET, "/api/admin/settings"),
            new Endpoint(HttpMethod.PUT, "/api/admin/settings"),
            // 翻译管理（6）
            new Endpoint(HttpMethod.POST, "/api/admin/translations/products/1/generate"),
            new Endpoint(HttpMethod.POST, "/api/admin/translations/products/1/en/review"),
            new Endpoint(HttpMethod.GET, "/api/admin/translations/providers"),
            new Endpoint(HttpMethod.GET, "/api/admin/translations/config"),
            new Endpoint(HttpMethod.PUT, "/api/admin/translations/config"),
            new Endpoint(HttpMethod.POST, "/api/admin/translations/config/test"),
            // 用户管理（6）
            new Endpoint(HttpMethod.GET, "/api/admin/users"),
            new Endpoint(HttpMethod.GET, "/api/admin/users/pending-count"),
            new Endpoint(HttpMethod.GET, "/api/admin/users/1"),
            new Endpoint(HttpMethod.PUT, "/api/admin/users/1/status"),
            new Endpoint(HttpMethod.PUT, "/api/admin/users/1/role"),
            new Endpoint(HttpMethod.PUT, "/api/admin/users/1/password")
    );

    @Autowired
    private TestRestTemplate rest;

    private int anonymousStatus(Endpoint endpoint) {
        ResponseEntity<String> resp = rest.exchange(
                endpoint.path(), endpoint.method(), HttpEntity.EMPTY, String.class);
        return resp.getStatusCode().value();
    }

    @Test
    @DisplayName("公开面：24 个设计公开端点匿名可达（不是 401/403）")
    void publicEndpointsAreAnonymousReachable() {
        for (Endpoint endpoint : PUBLIC) {
            int status = anonymousStatus(endpoint);
            assertFalse(status == 401 || status == 403,
                    endpoint + " 属于设计公开面，却被安全过滤器拦截（匿名 " + status
                            + "）。若这是有意收紧，请同步更新本测试与审计清单。");
        }
    }

    @Test
    @DisplayName("受保护面：80 个端点匿名一律 401/403")
    void protectedEndpointsAreNeverAnonymousReachable() {
        for (Endpoint endpoint : PROTECTED) {
            int status = anonymousStatus(endpoint);
            assertTrue(status == 401 || status == 403,
                    endpoint + " 必须要求身份，却对匿名返回 " + status
                            + "。这是公开面被意外放宽的信号。");
        }
    }

    @Test
    @DisplayName("清单完整性：公开 24 + 受保护 80 = 审计 104，且互不重叠")
    void inventoryMatchesAuditedEndpointSet() {
        int total = PUBLIC.size() + PROTECTED.size();
        assertTrue(total == 104, "端点清单规模应等于审计的 104 个，当前 " + total
                + "。新增/删除端点时请同步更新两份清单。");

        Set<String> seen = new HashSet<>();
        for (Endpoint endpoint : PUBLIC) {
            assertTrue(seen.add(endpoint.toString()), "公开清单存在重复项：" + endpoint);
        }
        for (Endpoint endpoint : PROTECTED) {
            assertTrue(seen.add(endpoint.toString()),
                    "同一端点不能同时出现在公开与受保护清单：" + endpoint);
        }
    }
}
