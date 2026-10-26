package com.klearvoy.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

import java.nio.file.Files;
import java.nio.file.Path;

/**
 * 生产启动自检：{@code dev} profile 却**跑在生产服务器上**时打一条 ERROR 并**中止启动**
 * （fail-fast；逃生阀见下文 {@code KLEARVOY_ALLOW_UNSAFE_PROD}）。
 *
 * <p><b>为什么需要它</b>：{@code application.yml} 里 {@code spring.profiles.active} 的默认值是
 * {@code dev}（为了让本地开发零环境变量启动）。走 systemd 没问题——单元里有
 * {@code Environment=SPRING_PROFILES_ACTIVE=prod}。但**手工 {@code java -jar} 时若忘了带上这个
 * 环境变量**（而 DB/OSS 凭据已经通过 {@code /etc/klearvoy/env} 注入），{@code application-prod.yml}
 * 就不会加载，整套生产配置静默回落：
 * <ul>
 *   <li><b>CORS</b>：白名单回落成通配 {@code *}，且 {@code WebConfig} 仍设
 *       {@code allowCredentials(true)} → 任意站点都能发携带凭据的跨域请求（{@code WebConfig} 的
 *       fail-fast 只在 prod 下生效，dev 下不触发）；</li>
 *   <li><b>OSS</b>：凭据回落成 {@code application.yml} 里的 {@code your-*} 占位符 →
 *       {@code AliOssUtil.isConfigured()} 为假、服务层走 dev mock → 上传接口返回成功但文件没落 OSS；</li>
 *   <li><b>ddl-auto</b>：回落成 {@code update} → Hibernate 有权改生产表结构（与 Flyway 双轨演进）；</li>
 *   <li><b>Cookie</b>：{@code app.jwt.cookie-secure} 回落成 {@code false} → 会话 Cookie 不带 Secure。</li>
 * </ul>
 * 这四条都是**静默**的（服务照常起来），所以必须被看见。
 *
 * <p><b>判据为什么不会误报</b>：条件 = "active profiles 含 {@code dev}" **且**
 * "marker 文件可读"。marker 取 {@code /etc/klearvoy/env} —— 它由 {@code deploy/release.sh init}
 * 安装、且正是 systemd 单元的 {@code EnvironmentFile=}，**只在生产服务器上存在**：
 * <ul>
 *   <li>本地开发 checkout（Win/mac/Linux）：没有该文件 → 不触发；</li>
 *   <li>CI（ubuntu runner，H2、{@code spring.flyway.enabled=false}）：没有该文件 → 不触发；</li>
 *   <li>生产走 systemd：profile=prod → dev 条件为假 → 不触发；</li>
 *   <li>生产手工 {@code java -jar} 忘 profile：dev 活跃 + 该文件在 → **触发**（正是要抓的场景）。</li>
 * </ul>
 * 唯一"可能误报"的情形是某台 Linux 开发机真的跑过 {@code release.sh init} —— 但那台机器本就
 * 应按生产对待，报 ERROR 也是对的。
 *
 * <p><b>为什么 fail-fast</b>（2026-10-26 定案）：与 {@link DdlAutoProductionCheck}、
 * {@link OssCredentialProductionCheck} 同一判据——"这条如果为真，继续启动的后果是否可逆"。
 * 本类命中的是**更严重的那一档**：它一次带出上面四条回落，其中 ③ 会在线上库执行
 * {@code ALTER TABLE}（MySQL 的 DDL 隐式提交，不可回滚，只能靠备份恢复），② 会把
 * {@code mock-oss.example.com} 写进 {@code files.file_url}。这两条与
 * {@link DdlAutoProductionCheck} 判为 fail-fast 的是**同一件事**——既然"prod 下 ddl-auto 不是
 * validate"要中断启动，那"根本没加载 prod 配置、四条一起回落"没有理由更宽松。
 * 换句话说：同一条链上更严重的形态，不该反而只告警。
 *
 * <p><b>"判据是启发式"这层顾虑怎么办</b>：marker 文件存在确实是启发式，但它只可能**漏报**、
 * 不会**误报**——漏报（部署方式变了、文件搬走）由 {@code DevProfileProductionGuardTest} 那条
 * "常量与 systemd 单元逐字一致"的用例兜住；误报面只有"某台 Linux 开发机真的跑过
 * {@code release.sh init}"，而那台机器本就该按生产对待。误报方向安全、后果不可逆 ⇒ 该 fail-fast。
 *
 * <p><b>逃生阀</b>：环境变量 {@code KLEARVOY_ALLOW_UNSAFE_PROD=1} 把 fail-fast 降回 WARN，并在
 * 启动横幅里逐条列出"你放行了什么、为什么这不是修复"。它是给"必须在这台机器上用 dev profile
 * 抢修"的人留的一个**写出来才生效**的动作，不是给 CI/脚本随手带的开关——所以有意**不**写进
 * {@code deploy/env.prod.example}。
 *
 * <p>ERROR 落在 {@code com.klearvoy} logger 上，prod 下 root 级别为 INFO，因此会同时进
 * {@code logs/klearvoy-backend.log} 与只收 ERROR 的 {@code logs/klearvoy-backend-error.log}；
 * 走逃生阀时降为 WARN，只进主日志（这条差异本身就说明"放行"是降级）。
 */
@Component
public class DevProfileProductionGuard implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DevProfileProductionGuard.class);

    static final String DEV_PROFILE = "dev";

    /**
     * 判据用的 marker 文件路径：只在生产服务器上存在（见类注释）。
     *
     * <p>与 {@code deploy/systemd/klearvoy-backend.service} 的 {@code EnvironmentFile=} 必须一致；
     * {@code DevProfileProductionGuardTest} 有一条用例读那个单元文件比对，防止有人改了 systemd
     * 而这里还在看旧路径（那样本守卫就成了空转）。
     */
    static final String DEFAULT_PROD_ENV_FILE = "/etc/klearvoy/env";

    /**
     * 逃生阀：唯一放行的取值是 {@code 1}。
     *
     * <p>只认 {@code 1}、不认 {@code true}/{@code yes}，是有意的：写错值会**继续** fail-fast，
     * 即"手滑"落在安全方向；放宽成多值反而让真正的 typo（{@code =ture}）被静默接受，
     * 等于把阀门口径交给运气。
     */
    static final String ALLOW_UNSAFE_PROD_ENV = "KLEARVOY_ALLOW_UNSAFE_PROD";

    private final Environment environment;
    private final String prodEnvFile;

    @Autowired
    public DevProfileProductionGuard(Environment environment) {
        this(environment, DEFAULT_PROD_ENV_FILE);
    }

    /** 供测试注入 marker 路径（生产用上面那个单参构造）。 */
    DevProfileProductionGuard(Environment environment, String prodEnvFile) {
        this.environment = environment;
        this.prodEnvFile = prodEnvFile;
    }

    @Override
    public void run(String... args) {
        if (!environment.acceptsProfiles(Profiles.of(DEV_PROFILE))) {
            return;
        }
        if (!isOnProductionHost()) {
            return;
        }
        String diagnosis = "application-prod.yml 不会加载，以下配置会**静默**回落 —— "
                + "① CORS 白名单 → 通配 `*` 且 allowCredentials(true)（任意站点可发携带凭据的跨域请求）；"
                + "② OSS 凭据 → your-* 占位符（上传接口返回成功但文件不落 OSS）；"
                + "③ spring.jpa.hibernate.ddl-auto → update（Hibernate 可改生产表结构，DDL 隐式提交不可回滚）；"
                + "④ app.jwt.cookie-secure → false（会话 Cookie 不带 Secure）。"
                + "修法：给服务进程设置环境变量 SPRING_PROFILES_ACTIVE=prod 后重启"
                + "（systemd 单元已含该行；手工 java -jar 必须显式带上）。";
        if (isUnsafeProdAllowed()) {
            String banner = "\n========== 你正在绕过生产护栏，这不是修复 ==========\n"
                    + "  · 放行后果：" + diagnosis + "\n"
                    + "  · 其中 ③ 会改生产表结构（MySQL DDL 隐式提交，不可回滚，只能靠备份恢复）；\n"
                    + "  · 正确做法仍是设 SPRING_PROFILES_ACTIVE=prod 后重启，本阀只为抢修时临时放行；\n"
                    + "  · 抢修结束请立刻 unset " + ALLOW_UNSAFE_PROD_ENV + " 并重启。\n"
                    + "====================================================";
            log.warn("检测到 {} profile 正在**生产服务器**上运行（存在 {}），但逃生阀 {} 已设置，"
                            + "本次**放行启动**（fail-fast 降级为 WARN）：{}",
                    DEV_PROFILE, prodEnvFile, ALLOW_UNSAFE_PROD_ENV, banner);
            return;
        }
        log.error("检测到 {} profile 正在**生产服务器**上运行（存在 {}）：{}"
                        + "本检查现已 fail-fast，随后将中止启动（「忘了设环境变量」不该被静默容忍："
                        + "它会一次放行上面四条回落）。确需放行请显式设置 {} = 1，并接受上述全部后果。",
                DEV_PROFILE, prodEnvFile, diagnosis, ALLOW_UNSAFE_PROD_ENV);
        throw new IllegalStateException("dev profile 正在生产服务器上运行（" + prodEnvFile
                + " 存在）：中止启动（fail-fast）。" + diagnosis
                + " 逃生阀（不推荐，且不修复任何回落）：" + ALLOW_UNSAFE_PROD_ENV + "=1");
    }

    /** 逃生阀判据：只认 {@code 1}（见 {@link #ALLOW_UNSAFE_PROD_ENV} 的注释）。 */
    private boolean isUnsafeProdAllowed() {
        return "1".equals(environment.getProperty(ALLOW_UNSAFE_PROD_ENV));
    }

    private boolean isOnProductionHost() {
        if (prodEnvFile == null || prodEnvFile.isBlank()) {
            return false;
        }
        try {
            return Files.isReadable(Path.of(prodEnvFile));
        } catch (RuntimeException e) {
            // 路径非法（如含 NUL）不该把启动搞挂：按"不是生产机"处理，静默跳过。
            return false;
        }
    }
}
