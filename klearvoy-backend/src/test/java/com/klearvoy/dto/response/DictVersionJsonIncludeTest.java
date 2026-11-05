package com.klearvoy.dto.response;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 字典响应的 {@code version} 置 null 后，JSON 里不得再出现这个键。
 * 有值时（管理端列表、写回）必须仍序列化。库内列 NOT NULL，所以不标可空。
 */
class DictVersionJsonIncludeTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    @DisplayName("五个字典响应：null version 省略键，非 null 保留")
    void nullVersionOmittedAndPresentVersionKept() throws Exception {
        assertOmitsNull(new SeriesResponse(1L, "one-bar", null, Map.of()));
        assertKeeps(new SeriesResponse(1L, "one-bar", 3L, Map.of()), 3L);

        assertOmitsNull(new ProductCategoryResponse(1L, "HANDLE", 0, null, Map.of()));
        assertKeeps(new ProductCategoryResponse(1L, "HANDLE", 0, 2L, Map.of()), 2L);

        assertOmitsNull(new ProductStyleResponse(1L, "MODERN", 0, null, Map.of()));
        assertKeeps(new ProductStyleResponse(1L, "MODERN", 0, 2L, Map.of()), 2L);

        assertOmitsNull(new SurfaceFinishResponse(1L, "GOLD", 0, null, Map.of()));
        assertKeeps(new SurfaceFinishResponse(1L, "GOLD", 0, 2L, Map.of()), 2L);

        assertOmitsNull(new DictResponse(1L, "SS", "不锈钢", null));
        assertKeeps(new DictResponse(1L, "SS", "不锈钢", 7L), 7L);
    }

    private void assertOmitsNull(Object dto) throws Exception {
        JsonNode node = mapper.readTree(mapper.writeValueAsString(dto));
        assertFalse(node.has("version"),
                () -> dto.getClass().getSimpleName() + " 的空 version 仍出现在 JSON：" + node);
    }

    private void assertKeeps(Object dto, long expected) throws Exception {
        JsonNode node = mapper.readTree(mapper.writeValueAsString(dto));
        assertTrue(node.path("version").isNumber(),
                () -> dto.getClass().getSimpleName() + " 有值的 version 被省略：" + node);
        assertEquals(expected, node.path("version").asLong());
    }
}
