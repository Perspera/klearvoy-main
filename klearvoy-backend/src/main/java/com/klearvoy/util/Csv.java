package com.klearvoy.util;

import java.io.IOException;
import java.io.OutputStream;

/**
 * CSV 单元格转义（OP-46）：产品/联系导出此前各自实现且行为不一致——
 * Contact 导出的 message 列不做逗号转义（内容含逗号即整行列错位），
 * 两处都没有公式注入防护（=cmd / +1 / -1 / @macro 在 Excel/WPS 打开时会被当公式执行）。
 * 全站导出统一走本工具。
 */
public final class Csv {

    /**
     * UTF-8 BOM。缺了它 Excel/WPS 会按系统本地编码解释 UTF-8 字节，中文列显示成乱码。
     *
     * <p>此前产品与联系两处导出各自手写 {@code write(0xEF)/write(0xBB)/write(0xBF)} 三行，
     * 与转义逻辑一样属于同一件事写两遍——漏一处就只有一个导出乱码，且没有任何测试会发现。
     */
    private static final byte[] UTF8_BOM = {(byte) 0xEF, (byte) 0xBB, (byte) 0xBF};

    private Csv() {
    }

    /** 在响应流开头写入 UTF-8 BOM，供导出接口统一调用。 */
    public static void writeUtf8Bom(OutputStream out) throws IOException {
        out.write(UTF8_BOM);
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
