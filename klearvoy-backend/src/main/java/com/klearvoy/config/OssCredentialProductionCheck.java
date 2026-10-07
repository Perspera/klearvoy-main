package com.klearvoy.config;

import com.klearvoy.util.AliOssUtil;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * 生产启动自检：{@code prod} profile 下若 OSS 凭据不是"真的可用值"
 * （空、未解析的 {@code ${...}}、或 {@code your-} 形态占位符）就打一条 ERROR。
 *
 * <p><b>为什么需要它</b>：{@code AliOssUtil.isConfigured()} 为假时，服务层会**跳过真实 OSS 校验、
 * 保持 dev mock 流程可用**——这在开发环境是特性，在生产环境却是静默降级：上传接口照常返回成功，
 * 文件却根本没落到 OSS，站点上是一批打不开的图。首个踩到的人（通常是上传资料的管理员）看到的是
 * "上传成功但图裂了"，排查要从上传接口一路查到 OSS 控制台。
 *
 * <p><b>这条自检到底兜哪个形态</b>：{@code application-prod.yml} 写的是 {@code ${OSS_ACCESS_KEY_ID}}。
 * 变量**缺失**时占位符解析失败，应用在更早的启动阶段（{@code @Value} 绑定）就挂了，根本走不到这里；
 * 变量被设成**空串**（{@code OSS_ACCESS_KEY_ID=}）时占位符解析成功、值为空，启动照过、缺陷照旧静默
 * ——**这才是本自检真正兜的缺口**。判定里保留 {@code ${...}} 分支是防御性的（与
 * {@code AliOssUtil} 共用同一份实现，见 {@link AliOssUtil#isUsableValue(String)}），
 * 在 Environment 取值这条路径上不可达——该行为由 {@code OssCredentialProductionCheckTest}
 * 的一条用例显式钉住，免得后来者以为"未解析占位符由本自检兜着"。
 *
 * <p><b>为什么现在 fail-fast（OP-135，2026-10-07 拍板）</b>：与 {@link DdlAutoProductionCheck} 同一
 * 取向——凭据不可用 + 两桶同名都是"静默失效 = 数据/上传真实风险"，继续跑下去比"启动即崩、由部署门禁拦下"
 * 更糟。改为 fail-fast 后，ERROR 日志先落盘（进 {@code logs/klearvoy-backend-error.log}，运维日志监控
 * 能捞到），再抛出令应用启动失败；{@code release.sh} 的 readiness 门禁会因此失败、中止本次发布。
 * 私有 bucket 缺失保持 WARN（不中断）：上传已被 {@code FileService.validateSensitivity} fail-closed
 * 为 HTTP 400，不是静默降级，故不占用 fail-fast。
 *
 * <p>告警落在 {@code com.klearvoy} logger 上，prod 下 root 级别为 INFO，因此会同时进
 * {@code logs/klearvoy-backend.log} 与只收 ERROR 的 {@code logs/klearvoy-backend-error.log}。
 *
 * <p>占位符判定与 {@code AliOssUtil} 共用同一份实现（{@link AliOssUtil#isUsableValue(String)}），
 * 避免两边口径漂移。凭据清单见 {@code deploy/env.prod.example}。
 *
 * <p><b>本类同时检查私有 bucket，但级别是 WARN 而不是 ERROR</b>（2026-09-23 补）。
 * 判据不是"哪个更重要"，而是"这条缺陷**静不静默**"——上面两条 ERROR 的共同点都是静默降级
 * （AK 缺失 → 上传假装成功；ddl-auto 不是 validate → Hibernate 静默改表），而私有 bucket 缺失
 * 会让 {@code FileService.validateSensitivity} **明确抛出** {@code BusinessException}（HTTP 400 +
 * 可执行文案），管理员当场就能看见。**fail-closed 且响亮 ⇒ 不满足 ERROR 的判据。**
 *
 * <p>为什么仍需检查：缺私有桶时首个踩到的是运营（上传含密钥的文档时才报错），而运营在交付压力下
 * 最可能的绕行是"不勾敏感重传一次"——那一次会**静默落进公共读桶**。所以它必须在启动时被看见，
 * 只是不该占用 ERROR 通道（那会让真正的静默失效被淹没）。要更"响"的杠杆在**部署期**
 * （{@code deploy/release.sh} 的自检），不在运行期的日志级别。
 *
 * <p><b>本类还会检查"公共桶与私有桶是否被配成同一个"，级别是 ERROR</b>（2026-10-04 补）。
 *
 * <p><b>判据修订（2026-10-04 二次补）</b>：本条最初的理由是"两桶同名时
 * {@code AliOssUtil.hasPrivateBucket()} 返回 true，敏感文档被放行、静默落进公共读桶"。此后
 * {@code hasPrivateBucket()} 已改为在同名时返回 false（fail-closed），**那条泄漏路径已被堵住**，
 * 故判据改为下面两条：
 *
 * <ol>
 *   <li><b>第二条后果仍然静默</b>：为满足该桶的 private ACL，运维会把公共桶设成 private →
 *       **全站产品图 403**，而这件事在后端日志里**一个字都不会出现**（后端不设 ACL）。"静默"这条
 *       判据在这里依然成立。</li>
 *   <li>它不是"少配了一项"，而是"**配错到自相矛盾**"：运维**以为**配好了，看到的现象却是"上传被拒"，
 *       需要一条点名根因的 ERROR 才不会查错方向。</li>
 * </ol>
 *
 * <p>放在 ERROR 通道还意味着它会同时进只收 ERROR 的 {@code logs/klearvoy-backend-error.log}，被运维的
 * 日志监控捞到；降成 WARN 会淹在普通的"未配置"告警里。**故不因泄漏路径被堵住而降级为 WARN。**
 *
 * <p>这条不变量此前只写在注释里（"私有桶必须独立于公共桶"），代码里没有任何一处断言它——本分支把它变成
 * 运行期断言（判定见 {@link AliOssUtil#isSameBucket(String, String)}）；部署期那一道在
 * {@code deploy/release.sh}。
 */
@Component
public class OssCredentialProductionCheck implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(OssCredentialProductionCheck.class);

    static final String ACCESS_KEY_ID_PROPERTY = "aliyun.oss.access-key-id";
    static final String ACCESS_KEY_SECRET_PROPERTY = "aliyun.oss.access-key-secret";
    static final String PUBLIC_BUCKET_PROPERTY = "aliyun.oss.bucket-name";
    static final String PRIVATE_BUCKET_PROPERTY = "aliyun.oss.private-bucket-name";
    static final String PROD_PROFILE = "prod";

    private final Environment environment;

    public OssCredentialProductionCheck(Environment environment) {
        this.environment = environment;
    }

    @Override
    public void run(String... args) {
        if (!environment.acceptsProfiles(Profiles.of(PROD_PROFILE))) {
            return;
        }
        // ① 收集"静默失效"类致命缺陷（fail-fast，OP-135）：凭据不可用 + 两桶同名。
        //    两者共同点都是"缺陷静默、且是数据/上传真实风险"，故改为中止启动。
        List<String> errors = new ArrayList<>();
        List<String> unusable = new ArrayList<>();
        if (!AliOssUtil.isUsableValue(environment.getProperty(ACCESS_KEY_ID_PROPERTY))) {
            unusable.add(ACCESS_KEY_ID_PROPERTY);
        }
        if (!AliOssUtil.isUsableValue(environment.getProperty(ACCESS_KEY_SECRET_PROPERTY))) {
            unusable.add(ACCESS_KEY_SECRET_PROPERTY);
        }
        if (!unusable.isEmpty()) {
            errors.add("OSS 凭据不是可用值（" + String.join(" / ", unusable)
                    + "）：OSS 客户端不会初始化，上传接口仍返回成功但文件不落 OSS，站点是一批打不开的图"
                    + "——请设置 OSS_ACCESS_KEY_ID 与 OSS_ACCESS_KEY_SECRET（清单见 deploy/env.prod.example）后重启，"
                    + "并确认启动日志出现 \"OSS client initialized for bucket\"。");
        }
        if (AliOssUtil.isSameBucket(environment.getProperty(PUBLIC_BUCKET_PROPERTY),
                environment.getProperty(PRIVATE_BUCKET_PROPERTY))) {
            errors.add("公共桶与私有桶被配成了同一个（" + PUBLIC_BUCKET_PROPERTY + " / " + PRIVATE_BUCKET_PROPERTY
                    + " 指向 " + environment.getProperty(PUBLIC_BUCKET_PROPERTY) + "）：为满足该桶的 private ACL"
                    + " 会把公共桶设成 private → 全站产品图 403（这件事在后端日志里不会出现）；"
                    + "且它是\"配错到自相矛盾\"——请在 OSS 控制台另建一个 ACL=private 的独立桶，"
                    + "把 OSS_PRIVATE_BUCKET_NAME 改成它（OSS_BUCKET_NAME 保持指向公共读桶），重跑 deploy/release.sh init。");
        }
        // ② 先落盘所有 ERROR（fail-fast 前确保运维能看到）
        StringBuilder detail = new StringBuilder();
        for (String e : errors) {
            log.error("{} profile 下 OSS 配置缺陷（fail-fast 终止启动）：{}", PROD_PROFILE, e);
            if (detail.length() > 0) {
                detail.append("；");
            }
            detail.append(e);
        }
        // ③ 私有 bucket 缺失：WARN（fail-closed，上传被 400 明确拒绝，不静默）→ 同时报，不中断。
        //    仍要报，是因为缺它时首个踩到的是运营，而运营最可能的绕行是"不勾敏感重传一次"——
        //    那一次会静默落进公共读桶（见类注释）。
        if (!AliOssUtil.isUsableValue(environment.getProperty(PRIVATE_BUCKET_PROPERTY))) {
            log.warn("{} profile 下未接线私有 bucket（{}）：含密钥/凭据的敏感文档（files.sensitive=true）"
                            + "将**无法上传**——上传会被明确拒绝（HTTP 400），不会落到公共读桶。"
                            + "启用方式：在 OSS 控制台创建一个 ACL=private 的独立桶，给服务进程设置环境变量 "
                            + "OSS_PRIVATE_BUCKET_NAME（清单见 deploy/env.prod.example），重启后确认启动日志"
                            + "出现 \"OSS private bucket configured\"。",
                    PROD_PROFILE, PRIVATE_BUCKET_PROPERTY);
        }
        // ④ 有致命缺陷时，在 WARN 之后抛出（确保全部信息落盘）
        if (!errors.isEmpty()) {
            throw new IllegalStateException("prod profile 下发现 " + errors.size()
                    + " 项 OSS 配置缺陷，中止启动（fail-fast）：" + detail
                    + " —— 修复后重启；部署门禁会因 readiness 失败而中止本次发布，不会把错配服务放上线。");
        }
    }
}
