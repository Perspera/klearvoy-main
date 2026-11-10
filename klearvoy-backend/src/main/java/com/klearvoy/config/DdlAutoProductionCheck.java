package com.klearvoy.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

/**
 * 生产启动自检：{@code prod} profile 下若 Hibernate 仍能改表结构
 * （{@code spring.jpa.hibernate.ddl-auto} 不是 {@code validate}）就打一条 ERROR 并中止启动。
 *
 * <p><b>为什么需要它</b>：{@code application.yml} 里该项是 {@code ${JPA_DDL_AUTO:validate}}。
 * 漏配环境变量时默认已经是 {@code validate}。若有人在 prod 把 {@code JPA_DDL_AUTO} 设成
 * {@code update}、{@code none} 或 {@code create-drop}，Hibernate 会改生产表或跳过校验，
 * 与 Flyway 双轨。这里在 prod profile 下发现不是 {@code validate} 就先打 ERROR，
 * 再抛出 {@link IllegalStateException}，让启动失败。
 *
 * <p><b>为什么现在 fail-fast（OP-135，2026-10-07 拍板）</b>：原先这里只打 ERROR 不中断——理由是
 * "一个环境变量把线上服务拒之门外，比让它在响亮告警下多跑一会儿更糟"。但"Hibernate 仍在改生产表结构"
 * 是<b>数据损坏风险</b>，不是"可容忍的降级"：库会被改成迁移脚本里没有的样子，且直到下次部署 schema 校验
 * 才暴露。改为 fail-fast 后，ERROR 日志先落盘（进 {@code logs/klearvoy-backend-error.log}，运维日志监控
 * 能捞到），再抛出令应用启动失败；{@code release.sh} 的 readiness 门禁会因此失败、中止本次发布，
 * 不会把错配的服务放上线。这比"响亮告警下多跑一会儿、然后在下次部署才炸"更可控。
 * 真正该 fail-fast 的"实体与库不一致"仍由 {@code validate} 自己负责，这里只兜底"ddl-auto 没设成 validate"。
 *
 * <p>告警落在 {@code com.klearvoy} logger 上，prod 下 root 级别为 INFO，因此会同时进
 * {@code logs/klearvoy-backend.log} 与只收 ERROR 的 {@code logs/klearvoy-backend-error.log}。
 *
 * <p>切换步骤见 {@code docs/handbook/Flyway现网核验与ddl-auto切换手顺.md}（§2.1 现网核验、§五 切换）。
 */
@Component
public class DdlAutoProductionCheck implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DdlAutoProductionCheck.class);

    /** 唯一放行的取值：只校验、不改结构。 */
    static final String REQUIRED_DDL_AUTO = "validate";

    /**
     * 其余取值一律告警，包括 {@code none}——它虽然不改表，但连校验都不做，实体与库的漂移同样会
     * 一路潜伏到线上（表现为运行时找不到列，而不是启动失败），比 {@code update} 更难查。
     */
    static final String DDL_AUTO_PROPERTY = "spring.jpa.hibernate.ddl-auto";

    static final String PROD_PROFILE = "prod";

    private final Environment environment;

    public DdlAutoProductionCheck(Environment environment) {
        this.environment = environment;
    }

    @Override
    public void run(String... args) {
        if (!environment.acceptsProfiles(Profiles.of(PROD_PROFILE))) {
            return;
        }
        String actual = environment.getProperty(DDL_AUTO_PROPERTY);
        if (REQUIRED_DDL_AUTO.equalsIgnoreCase(actual)) {
            return;
        }
        // fail-fast（OP-135）：prod 上 ddl-auto 不是 validate 是"配置错误"而非"可容忍的降级"——
        // Hibernate 改生产表结构是数据损坏风险，比"启动即崩、由部署门禁拦下"更糟。ERROR 日志先落盘
        // （进 klearvoy-backend-error.log，运维的日志监控能捞到），再抛出让应用启动失败；
        // release.sh 的 readiness 门禁会因此判定失败、中止本次发布，不会把错配的服务放上线。
        log.error("{} profile 下 {} = {}（期望 {}）：Hibernate 仍有权修改生产表结构，"
                        + "与 Flyway 双轨演进会把库改成迁移脚本里没有的样子。"
                        + "请给服务进程设置环境变量 JPA_DDL_AUTO=validate 后重启；"
                        + "切换前先按 docs/handbook/Flyway现网核验与ddl-auto切换手顺.md §2.1 确认 "
                        + "flyway_schema_history 已写入 V1/BASELINE/success=1，通过后按 §五 操作。",
                PROD_PROFILE, DDL_AUTO_PROPERTY, actual, REQUIRED_DDL_AUTO);
        throw new IllegalStateException("prod profile 下 " + DDL_AUTO_PROPERTY + " = " + actual
                + "（期望 " + REQUIRED_DDL_AUTO + "）：中止启动（fail-fast）。详见上方 ERROR 日志；"
                + "修复：设置环境变量 JPA_DDL_AUTO=validate 后重启。");
    }
}
