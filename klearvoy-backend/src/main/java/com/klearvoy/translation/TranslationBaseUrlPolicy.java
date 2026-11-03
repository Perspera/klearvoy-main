package com.klearvoy.translation;

import com.klearvoy.exception.BusinessException;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.UnknownHostException;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 机翻 {@code baseUrl} 的出站目标约束。
 *
 * <p>后台「测试连接」和「生成草稿」都会 {@code POST {baseUrl}/chat/completions}，并带上
 * {@code Authorization: Bearer &lt;已保存的 key&gt;}。只检查「像不像 URL」挡不住两件事：
 * 把这把 key 送到回环、内网或云元数据（{@code 169.254.169.254}、阿里云 {@code 100.100.100.200}），
 * 以及用一个先解析到公网、再改指向内网的域名做重绑定。
 *
 * <p><b>只允许 https。</b>明文 http 会让 key 暴露在路径上；离线桩测试需要
 * {@code http://127.0.0.1}，走 {@code OpenAiCompatibleTranslationProvider#forOfflineStub}，
 * 生产构造不经过那条路。
 *
 * <p><b>名字要解析完再判断。</b>任一 A/AAAA 落在非全球地址上就整段拒绝，避免「有一条公网记录就放行、
 * 客户端却连了内网那条」。保存和每次真正发请求都走 {@link #assertAllowed}。启动只走
 * {@link #assertAllowedWithoutDns}：字面量和危险主机名仍然拒绝，但解析失败不能把整站拖垮；
 * 重绑定的名字留到发请求前再查。JDK {@code HttpClient} 会再解析一次，两次查找之间仍有一个
 * 极短窗口；客户端明确关闭重定向，公网主机不能把 Bearer 302 到元数据地址。
 *
 * <p><b>已知残余风险（已接受，未修）</b>：{@link #assertAllowed} 的 DNS 校验与 {@code HttpClient}
 * 真正建连时的解析是**两次独立查询**，存在 DNS 重绑定 TOCTOU。现有三道防线只把窗口压短：
 * 仅允许 https、全量解析并拒绝内网/链路本地/元数据地址、禁用重定向。残余可利用条件很窄：
 * 攻击者需同时（a）赢下两次解析之间的竞态，（b）让内网目标持有一张对攻击者域名有效的证书，
 * 否则 TLS 握手直接失败。评估为低风险并接受；未采用"受控解析器固定 IP + 自定义 SNI"方案
 * （需替换 JDK HttpClient 的 DNS 层，成本与维护面大于收益）。
 */
public final class TranslationBaseUrlPolicy {

    @FunctionalInterface
    public interface HostResolver {
        InetAddress[] resolve(String host) throws UnknownHostException;
    }

    /** 生产用的系统解析器。字面量 IP 不会走到这里。 */
    public static final HostResolver SYSTEM = InetAddress::getAllByName;

    private static final Pattern SHAPE = Pattern.compile(
            "^https://(?:\\[[0-9A-Fa-f:.]+\\]|[A-Za-z0-9.-]+)(?::\\d{1,5})?(?:/[A-Za-z0-9._/-]*)?$");

    private static final Set<String> BLOCKED_HOSTS = Set.of(
            "localhost",
            "localhost.localdomain",
            "ip6-localhost",
            "ip6-loopback",
            "metadata",
            "metadata.google.internal",
            "metadata.google.com",
            "metadata.azure.com",
            "metadata.tencentyun.com",
            "instance-data");

    /** 这些后缀不是公网翻译服务会用的名字（mDNS、集群、云元数据）。 */
    private static final String[] BLOCKED_SUFFIXES = {
            ".localhost",
            ".local",
            ".localdomain",
            ".internal",
            ".intranet",
            ".lan",
            ".home",
            ".corp",
            ".svc"
    };

    private TranslationBaseUrlPolicy() {
    }

    /**
     * 保存、连通性自检、以及每次出站调用前：语法 + 字面量 + DNS。
     *
     * @throws BusinessException 目标不是可接受的公网 https
     */
    public static void assertAllowed(String baseUrl, HostResolver resolver) {
        inspect(baseUrl, resolver, true);
    }

    /**
     * 启动加载：不做 DNS。危险字面量、明文 http、元数据主机名仍然拒绝。
     *
     * @throws BusinessException 一眼就能判定的非法目标
     */
    public static void assertAllowedWithoutDns(String baseUrl) {
        inspect(baseUrl, null, false);
    }

    private static void inspect(String raw, HostResolver resolver, boolean resolveDns) {
        if (raw == null || raw.isBlank()) {
            throw reject("baseUrl 不能为空，已拒绝");
        }
        String url = canonicalizeScheme(raw.strip());
        if (url.regionMatches(true, 0, "http://", 0, 7)) {
            throw reject("baseUrl 只允许 https，明文 http 已拒绝（" + safeEcho(url) + "）");
        }
        if (!url.startsWith("https://")) {
            throw reject("baseUrl 必须以 https:// 开头，已拒绝（" + safeEcho(url) + "）");
        }
        if (!SHAPE.matcher(url).matches()) {
            throw reject("baseUrl 结构不合法，已拒绝（不要用户信息、查询串、片段或百分号编码）");
        }
        URI uri;
        try {
            uri = new URI(url);
        } catch (URISyntaxException e) {
            throw reject("baseUrl 结构不合法，已拒绝（不要用户信息、查询串、片段或百分号编码）");
        }
        if (uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null) {
            throw reject("baseUrl 结构不合法，已拒绝（不要用户信息、查询串、片段或百分号编码）");
        }
        int port = uri.getPort();
        if (port == 0 || port > 65535) {
            throw reject("baseUrl 端口不合法，已拒绝");
        }
        String host = normalizeHost(uri.getHost());
        if (host.isEmpty()) {
            throw reject("baseUrl 缺少主机，已拒绝");
        }
        if (isCanonicalIpv4(host) || host.indexOf(':') >= 0) {
            assertLiteralAllowed(host);
            return;
        }
        if (isAmbiguousNumeric(host)) {
            throw reject("baseUrl 的主机是有歧义的数字地址，已拒绝（" + host + "）");
        }
        if (isBlockedHostname(host)) {
            throw reject("baseUrl 的主机属于回环或云元数据名称，已拒绝（" + host + "）");
        }
        assertHostnameShape(host);
        if (!resolveDns) {
            return;
        }
        if (resolver == null) {
            throw new IllegalArgumentException("baseUrl 解析器不能为空");
        }
        assertResolved(host, resolver);
    }

    private static void assertLiteralAllowed(String host) {
        final InetAddress address;
        try {
            address = InetAddress.getByName(host);
        } catch (UnknownHostException e) {
            throw reject("baseUrl 的地址无法识别，已拒绝（" + host + "）");
        }
        if (isDisallowed(address)) {
            throw reject("baseUrl 指向回环、链路本地、内网或云元数据地址，已拒绝（" + host + "）");
        }
    }

    private static void assertResolved(String host, HostResolver resolver) {
        final InetAddress[] answers;
        try {
            answers = resolver.resolve(host);
        } catch (UnknownHostException e) {
            throw reject("baseUrl 无法解析，已拒绝（" + host + "）");
        }
        if (answers == null || answers.length == 0) {
            throw reject("baseUrl 无法解析，已拒绝（" + host + "）");
        }
        for (InetAddress answer : answers) {
            if (answer == null || isDisallowed(answer)) {
                String where = answer == null ? "空地址" : answer.getHostAddress();
                throw reject("baseUrl 解析到回环、链路本地、内网或云元数据地址，已拒绝（"
                        + host + " → " + where + "）");
            }
        }
    }

    private static void assertHostnameShape(String host) {
        if (!host.contains(".")) {
            throw reject("baseUrl 的主机名必须是完整域名，已拒绝（" + host + "）");
        }
        if (host.length() > 253) {
            throw reject("baseUrl 主机名过长，已拒绝");
        }
        String[] labels = host.split("\\.", -1);
        for (String label : labels) {
            if (label.isEmpty() || label.length() > 63
                    || label.startsWith("-") || label.endsWith("-")
                    || !label.matches("[a-z0-9-]+")) {
                throw reject("baseUrl 主机名不合法，已拒绝（" + host + "）");
            }
        }
    }

    private static boolean isBlockedHostname(String host) {
        if (BLOCKED_HOSTS.contains(host)) {
            return true;
        }
        for (String suffix : BLOCKED_SUFFIXES) {
            if (host.endsWith(suffix) || host.equals(suffix.substring(1))) {
                return true;
            }
        }
        return false;
    }

    private static boolean isCanonicalIpv4(String host) {
        String[] parts = host.split("\\.", -1);
        if (parts.length != 4) {
            return false;
        }
        for (String part : parts) {
            if (!part.matches("0|[1-9]\\d{0,2}")) {
                return false;
            }
            if (Integer.parseInt(part) > 255) {
                return false;
            }
        }
        return true;
    }

    /** 十进制、八进制前导零、十六进制：不同栈解释不一致，直接拒绝。 */
    private static boolean isAmbiguousNumeric(String host) {
        if (host.matches("(?i).*0x[0-9a-f].*")) {
            return true;
        }
        if (host.matches("\\d+")) {
            return true;
        }
        return host.indexOf('.') >= 0 && host.matches("[0-9.]+");
    }

    private static boolean isDisallowed(InetAddress address) {
        if (address == null) {
            return true;
        }
        byte[] raw = address.getAddress();
        if (raw != null && raw.length == 16 && (isIpv4Mapped(raw) || isIpv4Compatible(raw))) {
            return isDisallowed(ipv4(raw, 12));
        }
        return isDisallowedSingle(address);
    }

    private static boolean isDisallowedSingle(InetAddress address) {
        if (address.isAnyLocalAddress()
                || address.isLoopbackAddress()
                || address.isLinkLocalAddress()
                || address.isSiteLocalAddress()
                || address.isMulticastAddress()) {
            return true;
        }
        byte[] raw = address.getAddress();
        if (raw == null) {
            return true;
        }
        if (address instanceof Inet4Address || raw.length == 4) {
            int a = raw[0] & 0xff;
            int b = raw[1] & 0xff;
            int c = raw[2] & 0xff;
            if (a == 0) {
                return true;
            }
            // 100.64.0.0/10：运营商级 NAT，阿里云元数据 100.100.100.200 在这里，不在链路本地里。
            if (a == 100 && b >= 64 && b <= 127) {
                return true;
            }
            if (a == 192 && b == 0 && c == 0) {
                return true;
            }
            if (a == 192 && b == 0 && c == 2) {
                return true;
            }
            if (a == 198 && (b == 18 || b == 19)) {
                return true;
            }
            if (a == 198 && b == 51 && c == 100) {
                return true;
            }
            if (a == 203 && b == 0 && c == 113) {
                return true;
            }
            return a >= 240;
        }
        if (raw.length == 16) {
            int b0 = raw[0] & 0xff;
            int b1 = raw[1] & 0xff;
            // fc00::/7：唯一本地，含 AWS 元数据 fd00:ec2::254。Java 的 isSiteLocal 只认已废弃的 fec0::/10。
            if ((b0 & 0xfe) == 0xfc) {
                return true;
            }
            if (b0 == 0x20 && b1 == 0x02) {
                return true; // 2002::/16 6to4，可把私网 IPv4 嵌进去
            }
            if (b0 == 0x20 && b1 == 0x01 && raw[2] == 0 && raw[3] == 0) {
                return true; // 2001:0000::/32 Teredo
            }
            if (b0 == 0x20 && b1 == 0x01 && (raw[2] & 0xff) == 0x0d && (raw[3] & 0xff) == 0xb8) {
                return true; // 2001:db8::/32 文档前缀
            }
            if (b0 == 0x00 && b1 == 0x64 && (raw[2] & 0xff) == 0xff && (raw[3] & 0xff) == 0x9b) {
                boolean wellKnown = true;
                for (int i = 4; i < 12; i++) {
                    if (raw[i] != 0) {
                        wellKnown = false;
                        break;
                    }
                }
                if (wellKnown || ((raw[4] & 0xff) == 0x00 && (raw[5] & 0xff) == 0x01)) {
                    return true; // 64:ff9b::/96 与 64:ff9b:1::/48 NAT64
                }
            }
            return false;
        }
        return true;
    }

    private static boolean isIpv4Mapped(byte[] raw) {
        for (int i = 0; i < 10; i++) {
            if (raw[i] != 0) {
                return false;
            }
        }
        return (raw[10] & 0xff) == 0xff && (raw[11] & 0xff) == 0xff;
    }

    private static boolean isIpv4Compatible(byte[] raw) {
        if (isIpv4Mapped(raw)) {
            return false;
        }
        for (int i = 0; i < 12; i++) {
            if (raw[i] != 0) {
                return false;
            }
        }
        return true;
    }

    private static InetAddress ipv4(byte[] raw, int offset) {
        try {
            return InetAddress.getByAddress(new byte[] {
                    raw[offset], raw[offset + 1], raw[offset + 2], raw[offset + 3]
            });
        } catch (UnknownHostException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String canonicalizeScheme(String url) {
        if (url.length() >= 8 && url.regionMatches(true, 0, "https://", 0, 8)) {
            return "https://" + url.substring(8);
        }
        return url;
    }

    private static String normalizeHost(String host) {
        if (host == null) {
            return "";
        }
        String normalized = host.toLowerCase(Locale.ROOT);
        if (normalized.endsWith(".")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        if (normalized.startsWith("[") && normalized.endsWith("]") && normalized.length() >= 2) {
            normalized = normalized.substring(1, normalized.length() - 1);
        }
        return normalized;
    }

    private static String safeEcho(String url) {
        if (url.indexOf('@') >= 0) {
            return "(已隐藏)";
        }
        return url.length() > 180 ? url.substring(0, 180) + "…" : url;
    }

    private static BusinessException reject(String message) {
        return new BusinessException(message);
    }
}
