package com.klearvoy.dto.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class SettingsResponse {

    private Map<String, List<SettingItem>> groups;

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SettingItem {
        private String key;
        private String value;
        private String type;    // STRING, NUMBER, BOOLEAN
        private String group;
        private String label;
        private String description;
        private LocalDateTime updatedAt;
    }
}
