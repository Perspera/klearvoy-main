package com.klearvoy.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AuthenticationCredentialsNotFoundException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 未认证 → 401 + 结构化 ApiResponse JSON；越权 → 403 + JSON。
 */
public class RestAuthErrorHandlerTest {

    private final RestAuthErrorHandler handler = new RestAuthErrorHandler();
    private final ObjectMapper mapper = new ObjectMapper();

    private MockHttpServletRequest request() {
        return new MockHttpServletRequest("GET", "/api/auth/me");
    }

    private JsonNode bodyOf(MockHttpServletResponse resp) throws Exception {
        return mapper.readTree(resp.getContentAsString());
    }

    @Test
    @DisplayName("未认证无额外标记 → 401 + UNAUTHORIZED")
    void commence_withoutMarker_returns401Unauthorized() throws Exception {
        MockHttpServletResponse resp = new MockHttpServletResponse();
        handler.commence(request(), resp,
                new AuthenticationCredentialsNotFoundException("no auth"));

        assertEquals(401, resp.getStatus());
        assertTrue(resp.getContentType().contains("application/json"));
        JsonNode body = bodyOf(resp);
        assertEquals("UNAUTHORIZED", body.get("message").asText());
        assertEquals("请先登录", body.get("description").asText());
        assertEquals("/api/auth/me", body.get("path").asText());
        assertEquals(false, body.get("success").asBoolean());
    }

    @Test
    @DisplayName("X-Auth-Error=ACCOUNT_DISABLED → 401 + ACCOUNT_DISABLED")
    void commence_accountDisabledMarker_returns401AccountDisabled() throws Exception {
        MockHttpServletResponse resp = new MockHttpServletResponse();
        resp.setHeader("X-Auth-Error", "ACCOUNT_DISABLED");
        handler.commence(request(), resp,
                new AuthenticationCredentialsNotFoundException("no auth"));

        assertEquals(401, resp.getStatus());
        assertEquals("ACCOUNT_DISABLED", bodyOf(resp).get("message").asText());
    }

    @Test
    @DisplayName("X-Auth-Error=TOKEN_EXPIRED → 401 + TOKEN_EXPIRED")
    void commence_tokenExpiredMarker_returns401TokenExpired() throws Exception {
        MockHttpServletResponse resp = new MockHttpServletResponse();
        resp.setHeader("X-Auth-Error", "TOKEN_EXPIRED");
        handler.commence(request(), resp,
                new AuthenticationCredentialsNotFoundException("no auth"));

        assertEquals(401, resp.getStatus());
        assertEquals("TOKEN_EXPIRED", bodyOf(resp).get("message").asText());
    }

    @Test
    @DisplayName("已认证但权限不足 → 403 + ACCESS_DENIED")
    void handle_returns403AccessDenied() throws Exception {
        MockHttpServletResponse resp = new MockHttpServletResponse();
        handler.handle(request(), resp, new AccessDeniedException("denied"));

        assertEquals(403, resp.getStatus());
        JsonNode body = bodyOf(resp);
        assertEquals("ACCESS_DENIED", body.get("message").asText());
        assertEquals("权限不足", body.get("description").asText());
    }
}
