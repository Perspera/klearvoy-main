package com.klearvoy.util;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 魔数校验的签名矩阵测试。
 *
 * <p>每个用例都刻意用"看起来对、实际不对"的字节构造反例（例如 PNG 头配 .jpg 后缀），
 * 这正是扩展名白名单挡不住、而本校验器存在的理由。
 */
class FileMagicValidatorTest {

    /** 把文件头右侧补齐到 16 字节，模拟真实的 header 读取长度。 */
    private static byte[] pad(byte[] head) {
        byte[] out = new byte[Math.max(head.length, 16)];
        System.arraycopy(head, 0, out, 0, head.length);
        return out;
    }

    private static byte[] bytes(int... values) {
        byte[] out = new byte[values.length];
        for (int i = 0; i < values.length; i++) {
            out[i] = (byte) values[i];
        }
        return out;
    }

    private static final byte[] JPEG = pad(bytes(0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46));
    private static final byte[] PNG = pad(bytes(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A));
    private static final byte[] GIF = pad(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61));
    private static final byte[] WEBP = pad(bytes(0x52, 0x49, 0x46, 0x46, 0x20, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50));
    private static final byte[] MP4 = pad(bytes(0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6F, 0x6D));
    private static final byte[] MOV_LEGACY = pad(bytes(0x00, 0x00, 0x00, 0x14, 0x6D, 0x6F, 0x6F, 0x76));
    private static final byte[] AVI = pad(bytes(0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x41, 0x56, 0x49, 0x20));
    private static final byte[] WMV = bytes(0x30, 0x26, 0xB2, 0x75, 0x8E, 0x66, 0xCF, 0x11, 0xA6, 0xD9, 0x00, 0xAA, 0x00, 0x62, 0xCE, 0x6C);
    private static final byte[] FLV = pad(bytes(0x46, 0x4C, 0x56, 0x01, 0x05));
    private static final byte[] PDF = pad(bytes(0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x37));
    private static final byte[] OLE2 = pad(bytes(0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1));
    private static final byte[] ZIP = pad(bytes(0x50, 0x4B, 0x03, 0x04, 0x14, 0x00));
    private static final byte[] ZIP_EMPTY = pad(bytes(0x50, 0x4B, 0x05, 0x06));
    private static final byte[] EXE = pad(bytes(0x4D, 0x5A, 0x90, 0x00, 0x03, 0x00));

    @Nested
    @DisplayName("正面：真实文件头应通过")
    class Accepts {

        @Test
        void jpeg() {
            assertTrue(FileMagicValidator.matches("jpg", JPEG));
            assertTrue(FileMagicValidator.matches("jpeg", JPEG));
            assertTrue(FileMagicValidator.matches("JPEG", JPEG), "后缀大小写不敏感");
        }

        @Test
        void pngGifWebp() {
            assertTrue(FileMagicValidator.matches("png", PNG));
            assertTrue(FileMagicValidator.matches("gif", GIF));
            assertTrue(FileMagicValidator.matches("webp", WEBP));
        }

        @Test
        void video() {
            assertTrue(FileMagicValidator.matches("mp4", MP4));
            assertTrue(FileMagicValidator.matches("mov", MP4), "mov 也接受 ftyp");
            assertTrue(FileMagicValidator.matches("mov", MOV_LEGACY), "旧版 QuickTime 无 ftyp");
            assertTrue(FileMagicValidator.matches("avi", AVI));
            assertTrue(FileMagicValidator.matches("wmv", WMV));
            assertTrue(FileMagicValidator.matches("flv", FLV));
        }

        @Test
        void document() {
            assertTrue(FileMagicValidator.matches("pdf", PDF));
            assertTrue(FileMagicValidator.matches("doc", OLE2));
            assertTrue(FileMagicValidator.matches("xls", OLE2));
            assertTrue(FileMagicValidator.matches("ppt", OLE2));
            assertTrue(FileMagicValidator.matches("docx", ZIP));
            assertTrue(FileMagicValidator.matches("xlsx", ZIP));
            assertTrue(FileMagicValidator.matches("pptx", ZIP));
            assertTrue(FileMagicValidator.matches("docx", ZIP_EMPTY), "空 ZIP 归档头");
        }
    }

    @Nested
    @DisplayName("反面：内容与后缀不符应被拒")
    class Rejects {

        @Test
        void pngDisguisedAsJpg() {
            assertFalse(FileMagicValidator.matches("jpg", PNG));
        }

        @Test
        void jpegDisguisedAsPng() {
            assertFalse(FileMagicValidator.matches("png", JPEG));
        }

        @Test
        void executableDisguisedAsPdf() {
            assertFalse(FileMagicValidator.matches("pdf", EXE));
        }

        @Test
        void executableDisguisedAsDocx() {
            assertFalse(FileMagicValidator.matches("docx", EXE));
        }

        @Test
        void riffWithoutWebpMarkerRejectedForWebp() {
            // 只有 RIFF 头、第 8 字节不是 WEBP（例如 AVI）→ 不能当 webp
            assertFalse(FileMagicValidator.matches("webp", AVI));
        }

        @Test
        void riffWithoutAviMarkerRejectedForAvi() {
            assertFalse(FileMagicValidator.matches("avi", WEBP));
        }

        @Test
        void jpegRejectedForOle2Family() {
            assertFalse(FileMagicValidator.matches("doc", JPEG));
            assertFalse(FileMagicValidator.matches("xls", JPEG));
        }

        @Test
        void truncatedHeaderRejected() {
            // 只读到 2 字节，凑不出任何完整签名 → 不能放行
            assertFalse(FileMagicValidator.matches("png", bytes(0x89, 0x50)));
            assertFalse(FileMagicValidator.matches("wmv", bytes(0x30, 0x26)));
        }

        @Test
        void nullOrEmptyHeaderRejected() {
            assertFalse(FileMagicValidator.matches("jpg", null));
            assertFalse(FileMagicValidator.matches("jpg", new byte[0]));
        }
    }

    @Nested
    @DisplayName("边界：无签名的类型放行")
    class PassThrough {

        @Test
        void txtHasNoSignatureAndPasses() {
            assertFalse(FileMagicValidator.hasSignature("txt"));
            assertTrue(FileMagicValidator.matches("txt", EXE), "txt 由扩展名白名单负责，本层放行");
        }

        @Test
        void unknownSuffixPasses() {
            assertFalse(FileMagicValidator.hasSignature("exe"));
            assertTrue(FileMagicValidator.matches("exe", EXE));
            assertFalse(FileMagicValidator.hasSignature(null));
            assertTrue(FileMagicValidator.matches(null, EXE));
        }

        @Test
        void knownSuffixesReportSignature() {
            assertTrue(FileMagicValidator.hasSignature("jpg"));
            assertTrue(FileMagicValidator.hasSignature("PDF"));
            assertTrue(FileMagicValidator.hasSignature("docx"));
        }
    }
}
