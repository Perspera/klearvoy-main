package com.klearvoy.config;

import com.klearvoy.entity.User;
import com.klearvoy.repository.UserRepository;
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

    public AdminBootstrapInitializer(UserRepository userRepository,
                                     PasswordEncoder passwordEncoder,
                                     Environment environment) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.environment = environment;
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

        User admin = new User();
        admin.setEmail(email);
        admin.setPassword(passwordEncoder.encode(rawPassword));
        admin.setName(DEFAULT_ADMIN_NAME);
        admin.setRole("ADMIN");
        admin.setEnabled(true);

        userRepository.save(admin);
        log.info("已创建默认管理员账号：{}", email);
    }

    private String trimToNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }
}
