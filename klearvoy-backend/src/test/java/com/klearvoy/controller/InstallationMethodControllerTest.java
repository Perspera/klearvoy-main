package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.entity.InstallationMethod;
import com.klearvoy.repository.InstallationMethodRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
public class InstallationMethodControllerTest {

    @Mock
    private InstallationMethodRepository installationMethodRepository;

    @InjectMocks
    private InstallationMethodController installationMethodController;

    private List<InstallationMethod> testMethods;

    @BeforeEach
    void setUp() {
        InstallationMethod method1 = new InstallationMethod();
        method1.setCode("LM");
        method1.setName("螺钉安装");

        InstallationMethod method2 = new InstallationMethod();
        method2.setCode("LQ");
        method2.setName("粘接安装");

        InstallationMethod method3 = new InstallationMethod();
        method3.setCode("ZA");
        method3.setName("自攻螺丝安装");

        InstallationMethod method4 = new InstallationMethod();
        method4.setCode("LJ");
        method4.setName("铆钉安装");

        InstallationMethod method5 = new InstallationMethod();
        method5.setCode("LT");
        method5.setName("卡扣安装");

        InstallationMethod method6 = new InstallationMethod();
        method6.setCode("WL");
        method6.setName("无孔安装");

        testMethods = Arrays.asList(method1, method2, method3, method4, method5, method6);
    }

    @Test
    @DisplayName("测试获取所有安装方式 - 成功")
    void testGetAllInstallationMethods_Success() {
        when(installationMethodRepository.findAll()).thenReturn(testMethods);

        ResponseEntity<ApiResponse<List<InstallationMethod>>> response = installationMethodController.getAllInstallationMethods();

        assertNotNull(response);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().isSuccess());
        assertEquals("查询成功", response.getBody().getMessage());
        assertNotNull(response.getBody().getData());
        assertEquals(6, response.getBody().getData().size());
        assertEquals("LM", response.getBody().getData().get(0).getCode());
        assertEquals("螺钉安装", response.getBody().getData().get(0).getName());
    }

    @Test
    @DisplayName("测试获取所有安装方式 - 空列表")
    void testGetAllInstallationMethods_Empty() {
        when(installationMethodRepository.findAll()).thenReturn(Arrays.asList());

        ResponseEntity<ApiResponse<List<InstallationMethod>>> response = installationMethodController.getAllInstallationMethods();

        assertNotNull(response);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().isSuccess());
        assertNotNull(response.getBody().getData());
        assertEquals(0, response.getBody().getData().size());
    }

    @Test
    @DisplayName("测试获取所有安装方式 - 单个安装方式")
    void testGetAllInstallationMethods_Single() {
        InstallationMethod singleMethod = new InstallationMethod();
        singleMethod.setCode("LM");
        singleMethod.setName("螺钉安装");

        when(installationMethodRepository.findAll()).thenReturn(Arrays.asList(singleMethod));

        ResponseEntity<ApiResponse<List<InstallationMethod>>> response = installationMethodController.getAllInstallationMethods();

        assertNotNull(response);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(1, response.getBody().getData().size());
        assertEquals("LM", response.getBody().getData().get(0).getCode());
    }

    @Test
    @DisplayName("测试获取所有安装方式 - 数据库异常")
    void testGetAllInstallationMethods_Exception() {
        when(installationMethodRepository.findAll()).thenThrow(new RuntimeException("数据库连接失败"));

        assertThrows(RuntimeException.class, () -> {
            installationMethodController.getAllInstallationMethods();
        });
    }

    @Test
    @DisplayName("测试获取所有安装方式 - 常用安装方式")
    void testGetAllInstallationMethods_CommonMethods() {
        List<InstallationMethod> commonMethods = Arrays.asList(
                testMethods.get(0), // LM - 螺钉安装
                testMethods.get(1)  // LQ - 粘接安装
        );

        when(installationMethodRepository.findAll()).thenReturn(commonMethods);

        ResponseEntity<ApiResponse<List<InstallationMethod>>> response = installationMethodController.getAllInstallationMethods();

        assertNotNull(response);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(2, response.getBody().getData().size());
        assertEquals("LM", response.getBody().getData().get(0).getCode());
        assertEquals("LQ", response.getBody().getData().get(1).getCode());
    }

    @Test
    @DisplayName("测试获取所有安装方式 - 验证所有预置数据")
    void testGetAllInstallationMethods_AllPreset() {
        when(installationMethodRepository.findAll()).thenReturn(testMethods);

        ResponseEntity<ApiResponse<List<InstallationMethod>>> response = installationMethodController.getAllInstallationMethods();

        assertNotNull(response);
        assertEquals(6, response.getBody().getData().size());

        // 验证每个安装方式
        assertEquals("LM", response.getBody().getData().get(0).getCode());
        assertEquals("LQ", response.getBody().getData().get(1).getCode());
        assertEquals("ZA", response.getBody().getData().get(2).getCode());
        assertEquals("LJ", response.getBody().getData().get(3).getCode());
        assertEquals("LT", response.getBody().getData().get(4).getCode());
        assertEquals("WL", response.getBody().getData().get(5).getCode());
    }
}
