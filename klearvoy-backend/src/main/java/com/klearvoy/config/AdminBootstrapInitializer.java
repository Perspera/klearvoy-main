package com.klearvoy.config;

import com.klearvoy.entity.User;
import com.klearvoy.repository.UserRepository;
import com.klearvoy.security.BcryptPasswordLimit;
import com.klearvoy.service.OperationLogService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * 首次启动时按环境变量创建默认管理员账号（幂等）。
 *
 * <p>读取 {@code ADMIN_EMAIL} / {@code ADMIN_PASSWORD}：两者都存在且该邮箱尚未注册时，
 * 创建一个 role=ADMIN、enabled=true 的账号；否则仅记录提示后跳过，不硬编码任何密码。
 * 全新环境部署时注入这两个环境变量即可获得可登录后台的管理员。
 */
@Component
public class AdminBootstrapInitializer implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminBootstrapInitializer.class);

    private static final String ENV_EMAIL = "ADMIN_EMAIL";
    private static final String ENV_PASSWORD = "ADMIN_PASSWORD";
    private static final String DEFAULT_ADMIN_NAME = "系统管理员";

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final Environment environment;
    private final OperationLogService operationLogService;

    public AdminBootstrapInitializer(UserRepository userRepository,
                                     PasswordEncoder passwordEncoder,
                                     Environment environment,
                                     OperationLogService operationLogService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.environment = environment;
        this.operationLogService = operationLogService;
    }

    @Override
    public void run(String... args) {
        String email = trimToNull(environment.getProperty(ENV_EMAIL));
        String rawPassword = trimToNull(environment.getProperty(ENV_PASSWORD));

        if (email == null || rawPassword == null) {
            log.info("未检测到环境变量 {}/{}，跳过默认管理员初始化（如需创建请设置后重启）",
                    ENV_EMAIL, ENV_PASSWORD);
            return;
        }

        if (userRepository.existsByEmail(email)) {
            log.info("邮箱 {} 已存在，跳过默认管理员创建（幂等）", email);
            return;
        }

        // BCrypt 只取前 72 个 UTF-8 字节；超长时 encode 会抛 IllegalArgumentException，
        // 启动阶段直接炸掉会让人误以为是配置错误。这里提前拒绝并给出可操作的提示。
        if (BcryptPasswordLimit.exceeds(rawPassword)) {
            log.error("环境变量 {} 超过 BCrypt 上限（{} 字节）：已跳过默认管理员创建，以免编码器抛异常",
                    ENV_PASSWORD, BcryptPasswordLimit.MAX_UTF8_BYTES);
            return;
        }

        User admin = new User();
        admin.setEmail(email);
        admin.setPassword(passwordEncoder.encode(rawPassword));
        admin.setName(DEFAULT_ADMIN_NAME);
        admin.setRole("ADMIN");
        admin.setEnabled(true);

        userRepository.save(admin);
        // 默认管理员是启动期自动创建的高权限账号，必须留审计痕迹（此前无任何记录）。
        operationLogService.logAfterCommit("CREATE", "USER", admin.getId(), admin.getName(),
                "启动初始化创建默认管理员：" + email);
        log.info("已创建默认管理员账号：{}", email);
    }

    private String trimToNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }
}
