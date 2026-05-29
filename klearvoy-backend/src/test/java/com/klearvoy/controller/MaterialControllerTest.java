package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.entity.Material;
import com.klearvoy.repository.MaterialRepository;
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
public class MaterialControllerTest {

    @Mock
    private MaterialRepository materialRepository;

    @InjectMocks
    private MaterialController materialController;

    private List<Material> testMaterials;

    @BeforeEach
    void setUp() {
        Material material1 = new Material();
        material1.setCode("ZA");
        material1.setName("锌合金");

        Material material2 = new Material();
        material2.setCode("SS");
        material2.setName("不锈钢");

        Material material3 = new Material();
        material3.setCode("AL");
        material3.setName("铝合金");

        Material material4 = new Material();
        material4.setCode("BR");
        material4.setName("黄铜");

        testMaterials = Arrays.asList(material1, material2, material3, material4);
    }

    @Test
    @DisplayName("测试获取所有材质 - 成功")
    void testGetAllMaterials_Success() {
        when(materialRepository.findAll()).thenReturn(testMaterials);

        ResponseEntity<ApiResponse<List<Material>>> response = materialController.getAllMaterials();

        assertNotNull(response);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().isSuccess());
        assertEquals("查询成功", response.getBody().getMessage());
        assertNotNull(response.getBody().getData());
        assertEquals(4, response.getBody().getData().size());
        assertEquals("ZA", response.getBody().getData().get(0).getCode());
        assertEquals("锌合金", response.getBody().getData().get(0).getName());
    }

    @Test
    @DisplayName("测试获取所有材质 - 空列表")
    void testGetAllMaterials_Empty() {
        when(materialRepository.findAll()).thenReturn(Arrays.asList());

        ResponseEntity<ApiResponse<List<Material>>> response = materialController.getAllMaterials();

        assertNotNull(response);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().isSuccess());
        assertNotNull(response.getBody().getData());
        assertEquals(0, response.getBody().getData().size());
    }

    @Test
    @DisplayName("测试获取所有材质 - 单个材质")
    void testGetAllMaterials_Single() {
        Material singleMaterial = new Material();
        singleMaterial.setCode("ZA");
        singleMaterial.setName("锌合金");

        when(materialRepository.findAll()).thenReturn(Arrays.asList(singleMaterial));

        ResponseEntity<ApiResponse<List<Material>>> response = materialController.getAllMaterials();

        assertNotNull(response);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(1, response.getBody().getData().size());
        assertEquals("ZA", response.getBody().getData().get(0).getCode());
    }

    @Test
    @DisplayName("测试获取所有材质 - 数据库异常")
    void testGetAllMaterials_Exception() {
        when(materialRepository.findAll()).thenThrow(new RuntimeException("数据库连接失败"));

        assertThrows(RuntimeException.class, () -> {
            materialController.getAllMaterials();
        });
    }

    @Test
    @DisplayName("测试获取所有材质 - 所有预置材质")
    void testGetAllMaterials_AllPreset() {
        Material material5 = new Material();
        material5.setCode("PL");
        material5.setName("塑料");

        Material material6 = new Material();
        material6.setCode("WO");
        material6.setName("实木");

        List<Material> allMaterials = Arrays.asList(
                testMaterials.get(0), testMaterials.get(1), 
                testMaterials.get(2), testMaterials.get(3), 
                material5, material6
        );
        when(materialRepository.findAll()).thenReturn(allMaterials);

        ResponseEntity<ApiResponse<List<Material>>> response = materialController.getAllMaterials();

        assertNotNull(response);
        assertEquals(6, response.getBody().getData().size());
    }
}
