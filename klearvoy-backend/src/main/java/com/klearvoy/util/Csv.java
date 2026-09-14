package com.klearvoy.util;

/**
 * CSV 单元格转义（OP-46）：产品/联系导出此前各自实现且行为不一致——
 * Contact 导出的 message 列不做逗号转义（内容含逗号即整行列错位），
 * 两处都没有公式注入防护（=cmd / +1 / -1 / @macro 在 Excel/WPS 打开时会被当公式执行）。
 * 全站导出统一走本工具。
 */
public final class Csv {

    private Csv() {
    }

    public static String escape(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        // 公式注入防护：以公式起始字符开头的单元格补一个单引号前缀（OWASP 建议的标准做法，
        // Excel 会将其显示为文本；副作用是电话 "+86…" 显示为 "'+86…"，属可接受的安全取舍）。
        String safe = value;
        char first = safe.charAt(0);
        if (first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r') {
            safe = "'" + safe;
        }
        // 含逗号/引号/换行时整体加引号，内部引号双写
        if (safe.contains(",") || safe.contains("\"") || safe.contains("\n") || safe.contains("\r")) {
            return "\"" + safe.replace("\"", "\"\"") + "\"";
        }
        return safe;
    }
}
