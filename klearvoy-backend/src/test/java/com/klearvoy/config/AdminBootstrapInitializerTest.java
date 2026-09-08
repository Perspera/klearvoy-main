package com.klearvoy.config;

import com.klearvoy.entity.User;
import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.crypto.password.PasswordEncoder;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/**
 * 默认管理员初始化器：环境变量驱动、幂等、不硬编码密码。
 */
@ExtendWith(MockitoExtension.class)
public class AdminBootstrapInitializerTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    private AdminBootstrapInitializer initializer(MockEnvironment env) {
        return new AdminBootstrapInitializer(userRepository, passwordEncoder, env);
    }

    @Test
    @DisplayName("未设置环境变量 → 跳过初始化，不做任何写入")
    void run_withoutEnv_skips() throws Exception {
        MockEnvironment env = new MockEnvironment();

        initializer(env).run();

        verifyNoInteractions(userRepository);
    }

    @Test
    @DisplayName("邮箱已存在 → 幂等跳过，不重复创建")
    void run_existingEmail_skips() throws Exception {
        MockEnvironment env = new MockEnvironment();
        env.setProperty("ADMIN_EMAIL", "admin@klearvoy.com");
        env.setProperty("ADMIN_PASSWORD", "s3cret");
        when(userRepository.existsByEmail("admin@klearvoy.com")).thenReturn(true);

        initializer(env).run();

        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    @DisplayName("环境变量齐备且邮箱未注册 → 创建 role=ADMIN、enabled=true 的账号（密码加密后入库）")
    void run_withEnv_createsAdmin() throws Exception {
        MockEnvironment env = new MockEnvironment();
        env.setProperty("ADMIN_EMAIL", "admin@klearvoy.com");
        env.setProperty("ADMIN_PASSWORD", "s3cret");
        when(userRepository.existsByEmail("admin@klearvoy.com")).thenReturn(false);
        when(passwordEncoder.encode("s3cret")).thenReturn("encoded-password");

        initializer(env).run();

        ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(captor.capture());
        User saved = captor.getValue();
        assertEquals("admin@klearvoy.com", saved.getEmail());
        assertEquals("encoded-password", saved.getPassword());
        assertEquals("ADMIN", saved.getRole());
        assertEquals(true, saved.getEnabled());
    }

    @Test
    @DisplayName("邮箱/密码带空白 → 视为未设置并跳过")
    void run_blankValues_skips() throws Exception {
        MockEnvironment env = new MockEnvironment();
        env.setProperty("ADMIN_EMAIL", "   ");
        env.setProperty("ADMIN_PASSWORD", "  ");

        initializer(env).run();

        verifyNoInteractions(userRepository);
    }
}
