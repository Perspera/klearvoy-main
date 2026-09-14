package com.klearvoy.util;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** OP-46：CSV 转义单元测试（列错位与公式注入防护）。 */
public class CsvTest {

    @Test
    @DisplayName("含逗号/引号/换行的值整体加引号并双写内部引号")
    void quoting() {
        assertEquals("\"a,b\"", Csv.escape("a,b"));
        assertEquals("\"say \"\"hi\"\"\"", Csv.escape("say \"hi\""));
        assertEquals("\"line1\nline2\"", Csv.escape("line1\nline2"));
        assertEquals("plain", Csv.escape("plain"));
        assertEquals("", Csv.escape(null));
    }

    @Test
    @DisplayName("公式起始字符补单引号前缀，防 =cmd/@macro 注入")
    void formulaInjectionPrefixed() {
        assertEquals("'=cmd|' /c calc!A0", Csv.escape("=cmd|' /c calc!A0"));
        assertEquals("'@macro", Csv.escape("@macro"));
        assertEquals("'+1", Csv.escape("+1"));
        assertEquals("'=sum", Csv.escape("=sum"));
    }
}
