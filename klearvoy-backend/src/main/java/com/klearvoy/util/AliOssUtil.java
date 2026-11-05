package com.klearvoy.util;

import com.aliyun.oss.OSS;
import com.aliyun.oss.OSSClientBuilder;
import com.klearvoy.exception.OssNotConfiguredException;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.URL;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * OSS 访问封装。
 *
 * <p><b>刻意不为带 {@code sensitive} 的方法提供"少参便捷重载"</b>（历史上曾有
 * {@code upload(file, type)} / {@code delete(path)} / {@code exists(path)} /
 * {@code getFileSize(path)} 四个，2026-09-15 删除）。两个原因：
 *
 * <ol>
 *   <li><b>漏传标记会静默走公共桶。</b>少参重载只能把 {@code sensitive} 默认成 false，
 *       而"敏感"是安全属性——默认成"不敏感"意味着调用方少写一个参数，含密钥的文档就悄悄
 *       落进公共读桶。宁可编译不过，也不要"看起来传了"。</li>
 *   <li><b>重载会让 Mockito 桩静默失配。</b>加参数时，旧的 {@code upload(a, b)} 桩在
 *       三参调用下既不匹配也不报错（编译仍通过，因为重载还在），只在运行期表现为
 *       {@code PotentialStubbingProblem} / {@code Wanted but not invoked}——
 *       一处签名漂移会连带打掉一批测试桩，且失败信息指向的是测试而不是被改的方法。
 *       只保留单一签名后，同样的漂移直接变成**编译错误**。</li>
 * </ol>
 *
 * <p><b>未配置时不再"自动降级为 mock"，mock 必须显式开启</b>（{@code app.oss.mock-enabled}，默认
 * {@code false}）。此前五个方法各自 {@code if (!isConfigured())} 返回假结果，与同类
 * {@link #resolveBucket(boolean)} 的"宁抛异常也不降级"正好相反——同一份文件两种失败哲学，
 * 而前者的后果是**静默的数据损坏**：假 URL 落进 {@code files.file_url}、对象名落进
 * {@code file_path}、删除假装成功。现在未配置且未开开关 → 抛
 * {@link OssNotConfiguredException}，把"配置缺失"变成一次**可见的**失败。
 * 判定口径与{@link #resolveBucket(boolean)} 一致：**只有真的写坏了才叫问题，假装成功不是。**
 */
@Slf4j
@Component
public class AliOssUtil {

    @Value("${aliyun.oss.endpoint}")
    private String endpoint;

    @Value("${aliyun.oss.bucket-name}")
    private String bucketName;

    /**
     * 私有 bucket（可选）。含密钥/凭据的文档必须放这里——OSS 的 ACL 是**桶级**的，
     * 公共读桶里换个前缀并不能让对象变私有：只要 URL 被知道（转发、日志、浏览器历史）
     * 就永久可读。只有独立私有桶 + 预签名下载才真正收得回来。
     * 未配置时（留空）**或与公共桶同名时**，敏感文件的上传会被拒绝，而不是悄悄存进公共桶
     * （同名不算私有桶，见 {@link #hasPrivateBucket()}）。
     */
    @Value("${aliyun.oss.private-bucket-name:}")
    private String privateBucketName;

    @Value("${aliyun.oss.access-key-id}")
    private String accessKeyId;

    @Value("${aliyun.oss.access-key-secret}")
    private String accessKeySecret;

    /**
     * 未配置 OSS 时是否允许返回 mock 结果。**默认 false**，必须由环境显式打开（本地
     * {@code config/application-dev.yml}、CI 的 job env）。
     *
     * <p>刻意**不**放进 {@code application.yml}：那个文件是所有环境共享的，把开关写在那儿等于
     * "默认全局 mock"，本类加严的目的（让配置缺失可见）当场归零。{@code MockOssFlagGuardTest}
     * 有一条用例守着这个约定——谁把它挪进 {@code application.yml}，测试就红。
     *
     * <p>开关只放行 mock，不放行"假装配置好了"：真实的 OSS 调用仍然需要可用凭据。
     */
    @Value("${app.oss.mock-enabled:false}")
    private boolean mockEnabled;

    private OSS ossClient;

    @PostConstruct
    public void init() {
        if (isConfigured()) {
            this.ossClient = new OSSClientBuilder().build(endpoint, accessKeyId, accessKeySecret);
            log.info("OSS client initialized for bucket: {}", bucketName);
            // 刻意**先判"同名"再判 hasPrivateBucket()**：hasPrivateBucket() 已把"同名"并入 false，
            // 若把它放在前面，同名会被吞进"已配置"或"未配置"两支，运维看到的文案与事实不符。
            // 先判同名也让这一支独立于 hasPrivateBucket() 的实现，可被测试单独钉住。
            if (isSameBucket(bucketName, privateBucketName)) {
                // 同名：私有桶配置指向了公共桶本身。它不是私有桶——ACL 是桶级的，写进去等于写进公共读桶。
                log.warn("私有 bucket（aliyun.oss.private-bucket-name）与公共桶配成了同一个（{}）——"
                        + "它不是私有桶，敏感文档的上传将被拒绝", privateBucketName);
            } else if (hasPrivateBucket()) {
                log.info("OSS private bucket configured: {}", privateBucketName);
            } else {
                log.warn("未配置私有 bucket（aliyun.oss.private-bucket-name）——敏感文档的上传将被拒绝");
            }
        } else {
            // 未配置不是"运行模式"，是**配置缺失**。两句话分开写，是因为它们的修法完全不同：
            // 开了一条要查"凭据为什么没注入"，没开的要查"要不要 mock"。合成一句会让人两头跑。
            //
            // 级别取 WARN 而不是 ERROR：本地 checkout 与 CI 天然没有凭据，每次启动都刷 ERROR 会让
            // 告警被当噪声忽略（OssCredentialProductionCheckTest 的类注释里写了同一条判据）。
            // "响"的位置在**调用点**——那里抛 OssNotConfiguredException，落到 500 + log.error。
            if (mockEnabled) {
                log.warn("OSS not configured — mock 已由 app.oss.mock-enabled=true 显式开启（仅限开发/CI）："
                        + "上传/删除/存在性检查/预签名下载都返回 mock 结果，这些结果不可当真");
            } else {
                log.warn("OSS not configured — 且未开启 mock（app.oss.mock-enabled=false）："
                        + "上传/删除/存在性检查/预签名下载都会抛 OssNotConfiguredException，不再返回假 URL");
            }
        }
    }

    @PreDestroy
    public void destroy() {
        if (ossClient != null) {
            ossClient.shutdown();
        }
    }

    /**
     * 某个配置值是否"真的可用"——空值、未解析的 {@code ${...}}、以及 {@code application.yml} 里的
     * {@code your-} 形态占位符，都不算。
     *
     * <p><b>为什么抽成 static 单一来源</b>：这套判定原先在 {@link #isConfigured()} 与
     * {@link #hasPrivateBucket()} 里各写了一遍，第三个使用点（{@code OssCredentialProductionCheck}
     * 的生产启动自检）如果再抄一遍，就变成"同一口径三个实现点"——任一处漏改，都会让
     * "生产拿占位符凭据静默跑 mock"这条缺陷从某个入口溜回来。
     *
     * <p>空白串按"未配置"处理（原实现用 {@code isEmpty()}；只有全空白值的行为变了，方向更严）。
     */
    public static boolean isUsableValue(String value) {
        return value != null && !value.isBlank()
            && !value.startsWith("${")
            && !value.startsWith("your-");
    }

    /**
     * 两个 OSS 桶名是否**指向同一个桶**——把"公共桶与私有桶必须不同"这条此前只写在注释里的不变量，
     * 变成运行期可执行的断言（部署期那一道在 {@code deploy/release.sh}，不在这里）。
     *
     * <p><b>为什么任一侧不是可用值就返回 false（不算同名冲突）</b>：缺私有桶由
     * {@code OssCredentialProductionCheck} 已有的 WARN 覆盖，缺公共桶由 {@code deploy/release.sh}
     * 的必填自检覆盖——这里若再报一次，真正的冲突会被这些噪声淹掉。只有两侧都是"真的可用值"时，
     * "它们是不是同一个桶"才是个有意义的问题。
     *
     * <p><b>为什么 {@code trim()} 后比较</b>：占位符解析 / 环境变量都可能带空白（例如 systemd 的
     * {@code KEY=value } 尾部空格），而 OSS 桶名规范不允许空白字符 ⇒ 两侧带不同空白仍是同一个桶。
     *
     * <p><b>为什么用 {@code equalsIgnoreCase} 而不是 {@code equals}</b>：OSS 桶名规范只允许**小写**
     * 字母、数字、连字符 ⇒ 大小写差异**不可能**对应两个不同的桶；用 {@code equals} 会把
     * {@code Klearvoy} / {@code klearvoy} 这个真实同桶场景漏掉。
     *
     * <p><b>为什么放在本类而不是新开一个 util</b>：与 {@link #isUsableValue(String)} 同处，
     * "什么算可用值"的口径只有一个来源，避免两处实现漂移。
     */
    public static boolean isSameBucket(String left, String right) {
        return isUsableValue(left) && isUsableValue(right)
            && left.trim().equalsIgnoreCase(right.trim());
    }

    /** OSS 是否已配置（未配置时服务层应跳过真实 OSS 校验，保持 dev mock 流程可用）。对服务层公开。 */
    public boolean isConfigured() {
        // OP-47：同时排除 application.yml 的 your-access-key-id 形态占位符——
        // 此前占位符会被判定为"已配置"，客户端拿垃圾凭据初始化后所有 OSS 调用失败。
        return isUsableValue(accessKeyId) && isUsableValue(accessKeySecret);
    }

    private OSS getClient() {
        if (ossClient == null) {
            throw new IllegalStateException("OSS client is not configured");
        }
        return ossClient;
    }

    /**
     * 未配置分支的守卫：只有 {@code app.oss.mock-enabled=true} 才放行，否则拒绝本次操作。
     *
     * <p><b>为什么每个方法各调一次，而不是抽一个 {@code mockXxx()} 装饰</b>：五个方法的 mock 返回值
     * 形状完全不同（{@code UploadResult} / void / boolean / Long / String），统一抽象只会把
     * 五种返回值塞进一个泛型里，读起来比现在更难。守卫只负责"准不准进"，返回值仍写在各自的分支里。
     *
     * @param operation 被拒绝的操作名，会进异常 message 与日志——排查时要能一眼看出是哪一步
     */
    private void requireMockEnabled(String operation) {
        if (!mockEnabled) {
            throw new OssNotConfiguredException(operation);
        }
    }

    /**
     * 是否配置了**一个可用的**私有 bucket——留空 / 占位符 / **与公共桶同名**都不算。
     *
     * <p><b>为什么把"同名"也算作不可用</b>：同名时它**不是**一个私有桶——OSS 的 ACL 是**桶级**的，
     * 写进去等于写进公共读桶（敏感文档会对全网可读）。判为 false 之后，
     * {@code FileService.validateSensitivity} 会明确 400 拒绝、{@link #resolveBucket(boolean)} 会抛异常，
     * 两条路都**不会**静默落进公共读桶。这正是 {@link #resolveBucket(boolean)} 已有判据的延伸：
     * 宁可上传失败，也不能让"以为存进了私有区"的文件实际对全网可读。
     */
    public boolean hasPrivateBucket() {
        return isUsableValue(privateBucketName) && !isSameBucket(bucketName, privateBucketName);
    }

    /**
     * 按是否敏感解析目标 bucket。
     *
     * <p>敏感但没有**可用的**私有桶时**抛异常**而不是回退到公共桶——静默降级会让"以为存进了私有区"
     * 的文件实际对全网可读，这比上传失败危险得多。文案覆盖 {@link #hasPrivateBucket()} 的两种否定
     * 原因（未配 / 与公共桶同名），避免同名时把人往"是不是忘了配"的方向带。
     */
    public String resolveBucket(boolean sensitive) {
        if (!sensitive) {
            return bucketName;
        }
        if (!hasPrivateBucket()) {
            throw new IllegalStateException(
                    "敏感文件需要配置一个可用的私有 bucket（aliyun.oss.private-bucket-name）："
                  + "留空/占位符、或与公共桶（aliyun.oss.bucket-name）配成同一个，都不算");
        }
        return privateBucketName;
    }

    /**
     * 产品图在公共桶里的对象前缀。上传（{@code businessType=products}）与
     * 产品 / 新闻 / 案例封面的写入校验必须是同一串，否则表单能存进一条
     * 彻底清除会当成公共桶键删掉的路径。
     */
    public static final String PRODUCT_OBJECT_PREFIX = "images/products/";

    /**
     * 业务类型到存储路径的映射
     */
    private static final Map<String, String> BUSINESS_PATH_MAP = new HashMap<>();

    static {
        BUSINESS_PATH_MAP.put("avatar", "images/avatar/");
        BUSINESS_PATH_MAP.put("products", PRODUCT_OBJECT_PREFIX);
        BUSINESS_PATH_MAP.put("videos", "videos/products/");
        BUSINESS_PATH_MAP.put("document", "files/document/");
    }

    /**
     * 根据业务类型获取存储路径
     */
    public String getBasePath(String businessType) {
        return BUSINESS_PATH_MAP.getOrDefault(businessType, "files/other/");
    }

    /**
     * 生成唯一文件名
     */
    public String generateFileName(String originalName) {
        String suffix = "";
        if (originalName != null && originalName.contains(".")) {
            suffix = originalName.substring(originalName.lastIndexOf("."));
        }
        return UUID.randomUUID().toString().replace("-", "") + suffix;
    }

    /**
     * 一次上传的结果：**实际写入 OSS 的对象 key**，以及（仅非敏感时的）公开访问 URL。
     *
     * <p><b>为什么把 {@code objectName} 显式回传，而不是只回 URL</b>：调用方落库的
     * {@code file_path} 必须与 {@code putObject} 用的对象名**逐字相同**。此前 {@code upload()}
     * 只回 URL，而调用方（{@code FileService}）在调它之前又自己 {@code generateFileName()}
     * 造了第二个名字落库——两次生成各用各的，{@code file_path} 永远指不到真实对象：
     * <ul>
     *   <li>按 {@code file_path} 删除 → 删的是**不存在**的对象 → 真实对象永不被删，
     *       存储只增不减（孤儿对象持续累积）；</li>
     *   <li>按 {@code file_path} 签预签名下载 → 签的是不存在对象的链接 → **404**
     *       （「私有桶 + 预签名下载」整条路不通）。</li>
     * </ul>
     * 现在对象名**只生成一次**、随结果显式回传，落库值与对象名不可能再分叉。
     *
     * <p>敏感文件的 {@code fileUrl} 为 {@code null}（私有桶没有可公开访问的地址），但
     * {@code objectName} 依然有效——私有桶那条路（删除 / 预签名下载）靠的正是它。
     */
    public record UploadResult(String objectName, String fileUrl) {}

    /**
     * 上传文件到 OSS。
     *
     * @param sensitive 是否敏感（含密钥/凭据的文档）。敏感文件写入私有 bucket，且结果的
     *                  {@code fileUrl} 为 {@code null}——调用方据此决定是否落库 fileUrl；
     *                  敏感文件一律走鉴权后的预签名下载（用结果的 {@code objectName}）。
     * @return {@link UploadResult}：{@code objectName} 是 {@code putObject} 实际使用的对象 key，
     *         调用方**必须原样**用它落库 {@code file_path}（{@code file_name} 取它的 basename）。
     */
    public UploadResult upload(MultipartFile file, String businessType, boolean sensitive) throws IOException {
        String originalName = file.getOriginalFilename();
        String fileName = generateFileName(originalName);
        String objectName = getBasePath(businessType) + fileName;

        if (!isConfigured()) {
            requireMockEnabled("upload");
            log.warn("OSS not configured, returning mock URL (app.oss.mock-enabled=true)");
            String mockUrl = sensitive ? null : "https://mock-oss.example.com/" + bucketName + "/" + objectName;
            return new UploadResult(objectName, mockUrl);
        }

        // 流必须由这里关闭：OSS SDK 的 putObject 只读取、不负责关闭调用方传入的 InputStream。
        // 不关会让每次上传漏一个文件句柄（批量上传时可在 ulimit 内把进程拖垮）。
        try (java.io.InputStream inputStream = file.getInputStream()) {
            getClient().putObject(resolveBucket(sensitive), objectName, inputStream);
        }
        String fileUrl = sensitive ? null : "https://" + bucketName + "." + endpoint + "/" + objectName;
        return new UploadResult(objectName, fileUrl);
    }

    /**
     * 删除 OSS 文件。敏感文件在私有 bucket，必须带上标记，否则会去公共桶里找同名对象——
     * 找不到就"删除成功"，而私有桶里的真身一直留着。
     */
    public void delete(String filePath, boolean sensitive) {
        if (!isConfigured()) {
            requireMockEnabled("delete");
            log.warn("OSS not configured, skipping delete (app.oss.mock-enabled=true)");
            return;
        }

        getClient().deleteObject(resolveBucket(sensitive), filePath);
    }

    /** 检查文件是否存在（敏感文件查私有 bucket）。 */
    public boolean exists(String filePath, boolean sensitive) {
        if (!isConfigured()) {
            requireMockEnabled("exists");
            log.warn("OSS not configured, returning false (app.oss.mock-enabled=true)");
            return false;
        }

        return getClient().doesObjectExist(resolveBucket(sensitive), filePath);
    }

    /**
     * 获取文件大小。OP-48：此前用 getObject 打开流且从不关闭——每次 confirm 泄漏一个
     * OSS HTTP 连接；改用 getObjectMetadata（HEAD 请求），无流需要管理。
     *
     * <p>⚠️ 当前**没有调用方**（{@code files.file_size} 取自 {@code MultipartFile.getSize()}，
     * 见 {@code FileService#uploadFile}）。保留它是因为它是对外 API 的一部分、且 OP-48 的修复
     * 在这里；未配置时的 mock 分支同样受 {@code app.oss.mock-enabled} 约束，口径与其他四个方法一致。
     */
    public Long getFileSize(String filePath, boolean sensitive) {
        if (!isConfigured()) {
            requireMockEnabled("getFileSize");
            log.warn("OSS not configured, returning 0 (app.oss.mock-enabled=true)");
            return 0L;
        }

        return getClient().getObjectMetadata(resolveBucket(sensitive), filePath).getContentLength();
    }

    /**
     * 生成**下载**用的预签名 URL（GET）。
     *
     * <p>针对**已存在**的对象，语义是"限时读一次"。敏感文档存私有 bucket、没有可直接访问的
     * 公开地址，这是它唯一的读取入口（由 ADMIN 鉴权后当场签发）。
     *
     * <p>有效期刻意取短（默认 10 分钟）——预签名 URL 一旦生成就是"谁拿到谁能读"，
     * 它出现在浏览器历史、日志、Referer 里的概率不低。
     */
    public String generatePresignedDownloadUrl(String filePath, boolean sensitive, long expirationSeconds) {
        if (!isConfigured()) {
            requireMockEnabled("generatePresignedDownloadUrl");
            log.warn("OSS not configured, returning mock download URL (app.oss.mock-enabled=true)");
            return "https://mock-oss.example.com/" + resolveBucketForMock(sensitive) + "/" + filePath;
        }

        Date expiration = new Date(System.currentTimeMillis() + expirationSeconds * 1000);
        URL url = getClient().generatePresignedUrl(resolveBucket(sensitive), filePath, expiration);
        return url.toString();
    }

    /** dev mock 模式下也要如实反映目标桶，便于日志里看出敏感文件本该去哪。 */
    private String resolveBucketForMock(boolean sensitive) {
        return sensitive ? (hasPrivateBucket() ? privateBucketName : "<无可用私有桶>") : bucketName;
    }
}
