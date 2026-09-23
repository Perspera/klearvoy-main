package com.klearvoy.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

/**
 * 生产启动自检：{@code prod} profile 下若 Hibernate 仍能改表结构
 * （{@code spring.jpa.hibernate.ddl-auto} 不是 {@code validate}）就打一条 ERROR。
 *
 * <p><b>为什么需要它</b>：{@code application.yml} 里该项是 {@code ${JPA_DDL_AUTO:update}}。默认值必须保守
 * ——新 clone 的仓库、CI、任何没配环境变量的环境都要能起来——代价是"忘了在服务器上设环境变量"会
 * <b>静默</b>退回"Hibernate 可以改生产表结构"：Flyway 与 Hibernate 双轨演进，库会被改成迁移脚本里
 * 没有的样子，而这件事直到下次部署做 schema 校验时才在启动阶段炸出来。这里把那个静默失败变成可见。
 *
 * <p><b>为什么只告警、不 fail-fast</b>：这条拦的是"生产库结构可以被改写"的机会窗口，不是"启动即崩"
 * 的错误；因为一个环境变量把线上服务拒之门外，比让它在响亮告警下多跑一会儿更糟。真正该 fail-fast 的
 * 是"实体与库不一致"，那由 {@code validate} 自己负责，不需要这里重复兜底。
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
        log.error("{} profile 下 {} = {}（期望 {}）：Hibernate 仍有权修改生产表结构，"
                        + "与 Flyway 双轨演进会把库改成迁移脚本里没有的样子，"
                        + "下次部署做 schema 校验时才会在启动阶段失败。"
                        + "请给服务进程设置环境变量 JPA_DDL_AUTO=validate 后重启；"
                        + "切换前先按 docs/handbook/Flyway现网核验与ddl-auto切换手顺.md §2.1 确认 "
                        + "flyway_schema_history 已写入 V1/BASELINE/success=1，通过后按 §五 操作。"
                        + "（本检查只报错不中断启动：「忘了设环境变量」不该把线上打挂，但它必须被看见。）",
                PROD_PROFILE, DDL_AUTO_PROPERTY, actual, REQUIRED_DDL_AUTO);
    }
}
