package com.klearvoy.util;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.IOException;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

/** OP-46：CSV 转义单元测试（列错位与公式注入防护）+ 导出 BOM 收敛。 */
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

    @Test
    @DisplayName("导出统一写 UTF-8 BOM：产品与联系两处不再各写三个字节")
    void writesUtf8Bom() throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Csv.writeUtf8Bom(out);
        assertArrayEquals(new byte[]{(byte) 0xEF, (byte) 0xBB, (byte) 0xBF}, out.toByteArray());
    }
}
