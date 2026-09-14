package com.klearvoy.util;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 文件魔数（文件头签名）校验 —— 扩展名白名单之外的第二道防线。
 *
 * <p>扩展名和 {@code Content-Type} 都由客户端提交，把 {@code evil.exe} 改名成 {@code a.jpg}
 * 就能通过仅按后缀的白名单。本类只看真实字节，判断"声明的后缀家族"与"实际文件头家族"是否一致。
 *
 * <p><b>能力边界（有意为之，避免给出虚假的安全感）</b>：
 * <ul>
 *   <li>OOXML（docx/xlsx/pptx）本身就是 ZIP 容器，与普通 ZIP 共享 {@code PK\x03\x04} 头，
 *       不解压无法进一步区分，只能确认"确实是 ZIP"；OLE2（doc/xls/ppt）同理共享 {@code D0CF11E0}。
 *       因此校验目标是"家族一致"，而非精确到具体后缀。</li>
 *   <li>txt 等无固定文件头的类型不登记签名，{@link #matches} 直接放行，仍由扩展名白名单负责。</li>
 *   <li>本校验只在服务端能拿到字节的路径（multipart 上传）有效。presign/confirm 走的是
 *       客户端直传 OSS，服务端没有字节，无法在此阶段校验——见 FileService 中的说明。</li>
 * </ul>
 */
public final class FileMagicValidator {

    private FileMagicValidator() {
    }

    /**
     * 一个"锚点"：在 header 的 {@code offset} 处必须命中 {@code alternatives} 中的任一字节序列。
     * 同一后缀的所有锚点必须全部命中（AND），单个锚点内部的多个候选是"或"（OR）关系。
     */
    private record Anchor(int offset, byte[][] alternatives) {

        boolean matches(byte[] header) {
            if (header == null || header.length <= offset) {
                return false;
            }
            for (byte[] candidate : alternatives) {
                if (header.length - offset < candidate.length) {
                    continue;
                }
                boolean equal = true;
                for (int i = 0; i < candidate.length; i++) {
                    if (header[offset + i] != candidate[i]) {
                        equal = false;
                        break;
                    }
                }
                if (equal) {
                    return true;
                }
            }
            return false;
        }
    }

    private static final Map<String, List<Anchor>> ANCHORS = new HashMap<>();

    private static void register(String suffix, Anchor... anchors) {
        ANCHORS.put(suffix, List.of(anchors));
    }

    private static Anchor at(int offset, String... hexCandidates) {
        byte[][] alternatives = new byte[hexCandidates.length][];
        for (int i = 0; i < hexCandidates.length; i++) {
            alternatives[i] = hex(hexCandidates[i]);
        }
        return new Anchor(offset, alternatives);
    }

    private static byte[] hex(String spacedHex) {
        String cleaned = spacedHex.replace(" ", "").toUpperCase(Locale.ROOT);
        byte[] out = new byte[cleaned.length() / 2];
        for (int i = 0; i < out.length; i++) {
            out[i] = (byte) Integer.parseInt(cleaned.substring(i * 2, i * 2 + 2), 16);
        }
        return out;
    }

    static {
        // ---- 图片 ----
        // JPEG：FF D8 FF
        register("jpg", at(0, "FF D8 FF"));
        register("jpeg", at(0, "FF D8 FF"));
        // PNG：89 50 4E 47 0D 0A 1A 0A
        register("png", at(0, "89 50 4E 47 0D 0A 1A 0A"));
        // GIF87a / GIF89a：前 4 字节 "GIF8"
        register("gif", at(0, "47 49 46 38"));
        // WebP：RIFF....WEBP
        register("webp", at(0, "52 49 46 46"), at(8, "57 45 42 50"));

        // ---- 视频 ----
        // MP4：4 字节 box size 之后紧跟 "ftyp"
        register("mp4", at(4, "66 74 79 70"));
        // MOV：新版同样用 ftyp；QuickTime 4 之前的旧文件没有 ftyp，兼容 moov/mdat/free/wide
        register("mov", at(4, "66 74 79 70", "6D 6F 6F 76", "6D 64 61 74", "66 72 65 65", "77 69 64 65"));
        // AVI：RIFF...."AVI "
        register("avi", at(0, "52 49 46 46"), at(8, "41 56 49 20"));
        // WMV / ASF 头 GUID
        register("wmv", at(0, "30 26 B2 75 8E 66 CF 11 A6 D9 00 AA 00 62 CE 6C"));
        // FLV："FLV"
        register("flv", at(0, "46 4C 56"));

        // ---- 文档 ----
        // PDF："%PDF"
        register("pdf", at(0, "25 50 44 46"));
        // OLE2 复合文档：doc / xls / ppt 共用 D0 CF 11 E0 A1 B1 1A E1
        final String ole2 = "D0 CF 11 E0 A1 B1 1A E1";
        register("doc", at(0, ole2));
        register("xls", at(0, ole2));
        register("ppt", at(0, ole2));
        // OOXML 是 ZIP：PK\x03\x04（普通）/ PK\x05\x06（空归档）/ PK\x07\x08（分卷）
        final String[] zip = {"50 4B 03 04", "50 4B 05 06", "50 4B 07 08"};
        register("docx", at(0, zip));
        register("xlsx", at(0, zip));
        register("pptx", at(0, zip));
        // txt：纯文本无固定文件头，不登记 → matches 放行
    }

    /** 该校验器是否为该后缀登记了签名（txt 等返回 false）。 */
    public static boolean hasSignature(String suffix) {
        return suffix != null && ANCHORS.containsKey(suffix.toLowerCase(Locale.ROOT));
    }

    /**
     * 校验文件头与后缀声明的家族是否一致。
     *
     * @param suffix 扩展名（不含点，大小写不敏感）
     * @param header 文件起始若干字节（建议 ≥16 字节）
     * @return 无登记签名（如 txt）时恒为 true；否则要求全部锚点命中；header 为空则 false
     */
    public static boolean matches(String suffix, byte[] header) {
        List<Anchor> anchors = suffix == null ? null : ANCHORS.get(suffix.toLowerCase(Locale.ROOT));
        if (anchors == null) {
            return true;
        }
        if (header == null || header.length == 0) {
            return false;
        }
        for (Anchor anchor : anchors) {
            if (!anchor.matches(header)) {
                return false;
            }
        }
        return true;
    }
}
