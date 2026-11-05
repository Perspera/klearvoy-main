package com.klearvoy.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.klearvoy.security.IpRateLimiter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/** 公开端点限流过滤器：联系表单/注册按 IP 限流，命中返回 429。 */
public class PublicRateLimitFilterTest {

    private final ObjectMapper mapper = new ObjectMapper();

    private FilterChain countingChain(AtomicInteger counter) {
        return (request, response) -> counter.incrementAndGet();
    }

    private MockHttpServletRequest post(String uri, String remoteAddr) {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", uri);
        req.setRemoteAddr(remoteAddr);
        return req;
    }

    @Test
    @DisplayName("同一 IP 超过联系表单阈值后返回 429 且不进入业务链（OP-50：阈值已下调为 5 次/分）")
    void contactOverLimit_returns429() throws Exception {
        IpRateLimiter limiter = new IpRateLimiter();
        PublicRateLimitFilter filter = new PublicRateLimitFilter(limiter);
        AtomicInteger chainHits = new AtomicInteger();

        MockHttpServletResponse limited = null;
        for (int i = 0; i < 6; i++) {
            MockHttpServletResponse resp = new MockHttpServletResponse();
            filter.doFilter(post("/api/contacts", "1.2.3.4"), resp, countingChain(chainHits));
            if (i == 5) {
                limited = resp;
            }
        }

        assertEquals(5, chainHits.get(), "前 5 次应进入业务链，第 6 次被拦截");
        assertNotNull(limited);
        assertEquals(429, limited.getStatus());
        assertNotNull(limited.getHeader("Retry-After"));
        JsonNode body = mapper.readTree(limited.getContentAsString());
        assertEquals("RATE_LIMITED", body.get("message").asText());
    }

    @Test
    @DisplayName("不同 IP 各自计数，不互相拖累")
    void differentIps_independentWindows() throws Exception {
        IpRateLimiter limiter = new IpRateLimiter();
        PublicRateLimitFilter filter = new PublicRateLimitFilter(limiter);
        AtomicInteger chainHitsA = new AtomicInteger();
        AtomicInteger chainHitsB = new AtomicInteger();

        for (int i = 0; i < 5; i++) {
            filter.doFilter(post("/api/contacts", "10.0.0.1"), new MockHttpServletResponse(), countingChain(chainHitsA));
        }
        MockHttpServletResponse ipBResp = new MockHttpServletResponse();
        filter.doFilter(post("/api/contacts", "10.0.0.2"), ipBResp, countingChain(chainHitsB));

        assertEquals(200, ipBResp.getStatus(), "新 IP 第一次请求不应被限流");
        assertEquals(1, chainHitsB.get());
        // 同 IP 第 6 次仍被限
        MockHttpServletResponse again = new MockHttpServletResponse();
        filter.doFilter(post("/api/contacts", "10.0.0.1"), again, countingChain(chainHitsA));
        assertEquals(429, again.getStatus());
    }

    @Test
    @DisplayName("GET 与未列入规则的路径不受限流过滤器影响")
    void nonTargetedRequests_passThrough() throws Exception {
        PublicRateLimitFilter filter = new PublicRateLimitFilter(new IpRateLimiter());
        AtomicInteger chainHits = new AtomicInteger();

        MockHttpServletRequest getReq = new MockHttpServletRequest("GET", "/api/contacts");
        getReq.setRemoteAddr("1.2.3.4");
        filter.doFilter(getReq, new MockHttpServletResponse(), countingChain(chainHits));

        assertEquals(1, chainHits.get());
    }

    private MockHttpServletRequest get(String uri, String remoteAddr, String searchParam) {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", uri);
        req.setRemoteAddr(remoteAddr);
        if (searchParam != null) {
            req.setParameter("search", searchParam);
        }
        return req;
    }

    @Test
    @DisplayName("R-05：带 search 的公开产品查询按 IP 限流，60 次后 429（前导通配全表扫的兜底）")
    void productSearchOverLimit_returns429() throws Exception {
        PublicRateLimitFilter filter = new PublicRateLimitFilter(new IpRateLimiter());
        AtomicInteger chainHits = new AtomicInteger();

        MockHttpServletResponse limited = null;
        for (int i = 0; i < 61; i++) {
            MockHttpServletResponse resp = new MockHttpServletResponse();
            filter.doFilter(get("/api/products", "1.2.3.4", "柜体"), resp, countingChain(chainHits));
            if (i == 60) {
                limited = resp;
            }
        }

        assertEquals(60, chainHits.get(), "前 60 次应进入业务链，第 61 次被拦截");
        assertNotNull(limited);
        assertEquals(429, limited.getStatus());
        assertNotNull(limited.getHeader("Retry-After"));
    }

    @Test
    @DisplayName("R-05：不带 search 的产品列表**完全不计数**——首页与翻页不能被搜索配额误伤")
    void productListWithoutSearch_isNeverLimited() throws Exception {
        PublicRateLimitFilter filter = new PublicRateLimitFilter(new IpRateLimiter());
        AtomicInteger chainHits = new AtomicInteger();

        // 连打 200 次（远超搜索规则的 60）。若 shouldNotFilter 漏判、让浏览请求也进计数器，
        // 第 61 次就会 429——那意味着用户翻几页就被踢出去。
        for (int i = 0; i < 200; i++) {
            MockHttpServletResponse resp = new MockHttpServletResponse();
            filter.doFilter(get("/api/products", "1.2.3.4", null), resp, countingChain(chainHits));
            assertEquals(200, resp.getStatus(), "第 " + (i + 1) + " 次浏览请求不应被限流");
        }

        assertEquals(200, chainHits.get());
    }

    @Test
    @DisplayName("R-05：search 参数为空白串时同样不限流（空搜索不是昂贵查询）")
    void blankSearch_isNotTreatedAsExpensive() throws Exception {
        PublicRateLimitFilter filter = new PublicRateLimitFilter(new IpRateLimiter());
        AtomicInteger chainHits = new AtomicInteger();

        for (int i = 0; i < 100; i++) {
            MockHttpServletResponse resp = new MockHttpServletResponse();
            filter.doFilter(get("/api/products", "1.2.3.4", "   "), resp, countingChain(chainHits));
            assertEquals(200, resp.getStatus());
        }

        assertEquals(100, chainHits.get());
    }

    private MockHttpServletRequest products(String remoteAddr) {
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/products");
        req.setRemoteAddr(remoteAddr);
        req.setParameter("page", "2");
        req.setParameter("size", "12");
        return req;
    }

    @Test
    @DisplayName("多值 code 与 search 共用同一只 60 次/IP 桶：不带 search 只堆 code 也会 429")
    void codeFiltersShareSearchBucket() throws Exception {
        PublicRateLimitFilter filter = new PublicRateLimitFilter(new IpRateLimiter());
        AtomicInteger chainHits = new AtomicInteger();

        for (int i = 0; i < 20; i++) {
            filter.doFilter(get("/api/products", "1.2.3.4", "柜体"), new MockHttpServletResponse(),
                    countingChain(chainHits));
        }
        for (int i = 0; i < 20; i++) {
            MockHttpServletRequest req = products("1.2.3.4");
            req.setParameter("materialCodes", "AL");
            filter.doFilter(req, new MockHttpServletResponse(), countingChain(chainHits));
        }
        for (int i = 0; i < 20; i++) {
            MockHttpServletRequest req = products("1.2.3.4");
            req.setParameter("finishCodes", "GOLD", "CHROME");
            filter.doFilter(req, new MockHttpServletResponse(), countingChain(chainHits));
        }

        MockHttpServletRequest over = products("1.2.3.4");
        over.setParameter("installCodes", "LM,LQ");
        MockHttpServletResponse limited = new MockHttpServletResponse();
        filter.doFilter(over, limited, countingChain(chainHits));

        assertEquals(60, chainHits.get(), "关键字和三个 code 参数必须扣同一个桶，第 61 次不得再进业务链");
        assertEquals(429, limited.getStatus());
        assertNotNull(limited.getHeader("Retry-After"));

        MockHttpServletRequest otherIp = products("9.9.9.9");
        otherIp.setParameter("installCodes", "LM,LQ");
        MockHttpServletResponse other = new MockHttpServletResponse();
        filter.doFilter(otherIp, other, countingChain(chainHits));
        assertEquals(200, other.getStatus(), "换 IP 不应被前一个 IP 的 code 筛选配额拖累");
    }

    @Test
    @DisplayName("普通翻页、类目/系列/尺寸、空白或 all 的 code 不计数，也不占用随后的搜索配额")
    void cheapProductBrowsing_doesNotConsumeSearchBudget() throws Exception {
        PublicRateLimitFilter filter = new PublicRateLimitFilter(new IpRateLimiter());
        AtomicInteger chainHits = new AtomicInteger();

        for (int i = 0; i < 61; i++) {
            MockHttpServletRequest req = products("1.2.3.4");
            req.setParameter("page", String.valueOf(i));
            req.setParameter("search", "   ");
            req.setParameter("category", "AL");
            req.setParameter("categoryId", "3");
            req.setParameter("styleId", "4");
            req.setParameter("seriesId", "5");
            req.setParameter("sizeMin", "10");
            req.setParameter("sizeMax", "200");
            req.setParameter("materialCodes", "all");
            req.setParameter("finishCodes", ",,");
            req.addParameter("installCodes", "  ");
            req.addParameter("installCodes", " all ");
            MockHttpServletResponse resp = new MockHttpServletResponse();
            filter.doFilter(req, resp, countingChain(chainHits));
            assertEquals(200, resp.getStatus(), "第 " + (i + 1) + " 次普通浏览不应被限流");
        }

        // 管理端列表不在这只公开过滤器里。带上 materialCodes 也不许把公开搜索的配额扣掉。
        for (int i = 0; i < 61; i++) {
            MockHttpServletRequest admin = new MockHttpServletRequest("GET", "/api/products/admin/list");
            admin.setRemoteAddr("1.2.3.4");
            admin.setParameter("materialCodes", "AL");
            MockHttpServletResponse resp = new MockHttpServletResponse();
            filter.doFilter(admin, resp, countingChain(chainHits));
            assertEquals(200, resp.getStatus(), "管理端列表不应走公开产品列表的 IP 限流");
        }

        for (int i = 0; i < 60; i++) {
            MockHttpServletResponse resp = new MockHttpServletResponse();
            filter.doFilter(get("/api/products", "1.2.3.4", "柜体"), resp, countingChain(chainHits));
            assertEquals(200, resp.getStatus(), "便宜参数不得占用搜索配额，第 " + (i + 1) + " 次搜索仍应放行");
        }
        assertEquals(182, chainHits.get());
    }

    @Test
    @DisplayName("materialCodes=ALL（不是哨兵 all）会进 IN 列表，因此计入限流")
    void uppercaseAllCode_isRateLimited() throws Exception {
        PublicRateLimitFilter filter = new PublicRateLimitFilter(new IpRateLimiter());
        AtomicInteger chainHits = new AtomicInteger();
        MockHttpServletResponse limited = null;

        for (int i = 0; i < 61; i++) {
            MockHttpServletRequest req = products("1.2.3.4");
            req.setParameter("materialCodes", "ALL");
            MockHttpServletResponse resp = new MockHttpServletResponse();
            filter.doFilter(req, resp, countingChain(chainHits));
            if (i == 60) {
                limited = resp;
            }
        }

        assertEquals(60, chainHits.get());
        assertNotNull(limited);
        assertEquals(429, limited.getStatus());
    }
}
