package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.request.DictTranslationRequest;
import com.klearvoy.dto.request.DictUpdateRequest;
import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.entity.Material;
import com.klearvoy.entity.MaterialTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.MaterialRepository;
import com.klearvoy.repository.MaterialTranslationRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * 材质字典（代码型字典）的服务层校验。
 *
 * <p>材质是"代码 + 名称"的封闭枚举，被产品数据外键式引用，因此这里守的是：
 * code 与 name 都不可空、code 不可重复。这些校验只在服务层做
 * （{@code DictCreateRequest} 只对 name 有 {@code @NotBlank}，code 由服务兜底），
 * 一旦漏掉就会让产品挂到一个空壳或重码的材质上。
 */
@ExtendWith(MockitoExtension.class)
class MaterialServiceTest {

    @Mock
    private MaterialRepository repository;

    @Mock
    private MaterialTranslationRepository translationRepository;

    @Mock
    private OperationLogService logService;

    @InjectMocks
    private MaterialService service;

    private static Material material(Long id, String code, String name) {
        Material m = new Material();
        m.setId(id);
        m.setCode(code);
        m.setName(name);
        // 乐观锁（OP-49）：已落库的实体版本号非 null，测试实体要如实建模
        m.setVersion(0L);
        return m;
    }

    private static MaterialTranslation translation(Material material, String lang, String name, ReviewStatus status) {
        MaterialTranslation row = new MaterialTranslation();
        row.setMaterial(material);
        row.setLang(lang);
        row.setName(name);
        row.setReviewStatus(status);
        return row;
    }

    // ==================== 创建校验 ====================

    @Test
    @DisplayName("创建成功：落库并记日志")
    void createSuccess() {
        when(repository.existsByCode("AL")).thenReturn(false);
        when(repository.save(any(Material.class))).thenAnswer(inv -> {
            Material m = inv.getArgument(0);
            m.setId(7L);
            return m;
        });

        DictResponse resp = service.create(new DictCreateRequest("铝合金", "AL", null, null, null, null));

        assertEquals(7L, resp.getId());
        assertEquals("AL", resp.getCode());
        assertEquals("铝合金", resp.getName());
        verify(logService).logAfterCommit(eq("CREATE"), eq("MATERIAL"), eq(7L), eq("铝合金"), anyString());
    }

    @Test
    @DisplayName("创建：code 为空 → BusinessException，且不查重不落库")
    void createBlankCodeRejected() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.create(new DictCreateRequest("铝合金", null, null, null, null, null)));

        assertTrue(ex.getMessage().contains("编码不能为空"));
        verify(repository, never()).existsByCode(anyString());
        verify(repository, never()).save(any(Material.class));
    }

    @Test
    @DisplayName("创建：code 全为空白字符也算空 → 拒绝")
    void createWhitespaceCodeRejected() {
        assertThrows(BusinessException.class,
                () -> service.create(new DictCreateRequest("铝合金", "   ", null, null, null, null)));

        verify(repository, never()).save(any(Material.class));
    }

    @Test
    @DisplayName("创建：name 为空 → BusinessException（DTO 层漏网时服务兜底）")
    void createBlankNameRejected() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.create(new DictCreateRequest(null, "AL", null, null, null, null)));

        assertTrue(ex.getMessage().contains("名称不能为空"));
        verify(repository, never()).save(any(Material.class));
    }

    @Test
    @DisplayName("创建：code 重复 → BusinessException，且不落库")
    void createDuplicateCodeRejected() {
        when(repository.existsByCode("AL")).thenReturn(true);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.create(new DictCreateRequest("铝合金", "AL", null, null, null, null)));

        assertTrue(ex.getMessage().contains("编码已存在"));
        verify(repository, never()).save(any(Material.class));
    }

    // ==================== 查询 ====================

    @Test
    @DisplayName("全量查询按实体顺序映射 code/name")
    void getAllMapsFields() {
        when(repository.findAll()).thenReturn(List.of(material(1L, "AL", "铝合金"), material(2L, "SS", "不锈钢")));

        List<DictResponse> all = service.getAll();

        assertEquals(2, all.size());
        assertEquals("SS", all.get(1).getCode());
        assertEquals("不锈钢", all.get(1).getName());
    }

    @Test
    @DisplayName("按 id 取不到时抛 ResourceNotFoundException")
    void getByIdNotFound() {
        when(repository.findById(404L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.getById(404L));
    }

    // ==================== 更新 ====================

    @Test
    @DisplayName("更新：字段为 null 时保持原值（部分更新）")
    void updateOnlyTouchesProvidedFields() {
        Material existing = material(1L, "AL", "铝合金");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(Material.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByMaterialId(1L)).thenReturn(List.of());

        DictUpdateRequest req = new DictUpdateRequest();
        req.setName("阳极氧化铝"); // code 为 null
        req.setVersion(0L);

        DictResponse resp = service.update(1L, req);

        assertEquals("阳极氧化铝", resp.getName());
        assertEquals("AL", resp.getCode(), "未提供的 code 不应被清空");
    }

    @Test
    @DisplayName("只改 name：已有 zh/en 时 upsert reviewed 的 zh，en 不动")
    void updateNameOnlySyncsReviewedZhAndLeavesEn() {
        Material existing = material(1L, "AL", "铝合金");
        MaterialTranslation zh = translation(existing, "zh", "铝合金", ReviewStatus.DRAFT);
        MaterialTranslation en = translation(existing, "en", "Aluminum", ReviewStatus.REVIEWED);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(Material.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByMaterialId(1L)).thenReturn(List.of(zh, en));

        DictUpdateRequest req = new DictUpdateRequest();
        req.setName("阳极氧化铝");
        req.setVersion(0L);

        DictResponse resp = service.update(1L, req);

        assertEquals("阳极氧化铝", resp.getName());
        assertEquals("阳极氧化铝", zh.getName());
        assertEquals(ReviewStatus.REVIEWED, zh.getReviewStatus());
        assertEquals("Aluminum", en.getName());
        assertEquals(ReviewStatus.REVIEWED, en.getReviewStatus());
        verify(translationRepository, times(1)).save(any(MaterialTranslation.class));
        verify(translationRepository, never()).delete(any());
    }

    @Test
    @DisplayName("请求带了别的语言但没有 zh：name 变化仍同步 zh，并写入那条语言")
    void updateNameWithOtherLangStillSyncsZh() {
        Material existing = material(1L, "AL", "铝合金");
        MaterialTranslation zh = translation(existing, "zh", "铝合金", ReviewStatus.REVIEWED);
        MaterialTranslation en = translation(existing, "en", "Aluminum", ReviewStatus.REVIEWED);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(Material.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByMaterialId(1L)).thenReturn(List.of(zh, en));

        DictUpdateRequest req = new DictUpdateRequest();
        req.setName("阳极氧化铝");
        req.setVersion(0L);
        req.setTranslations(Map.of("en", new DictTranslationRequest("Anodized Aluminum")));

        service.update(1L, req);

        assertEquals("阳极氧化铝", existing.getName());
        assertEquals("阳极氧化铝", zh.getName());
        assertEquals(ReviewStatus.REVIEWED, zh.getReviewStatus());
        assertEquals("Anodized Aluminum", en.getName());
        verify(translationRepository, times(2)).save(any(MaterialTranslation.class));
    }

    @Test
    @DisplayName("显式 translations.zh 覆盖遗留列 name，不按请求里的 name 回写")
    void explicitZhOverridesLegacyName() {
        Material existing = material(1L, "AL", "铝合金");
        MaterialTranslation zh = translation(existing, "zh", "铝合金", ReviewStatus.REVIEWED);
        MaterialTranslation en = translation(existing, "en", "Aluminum", ReviewStatus.REVIEWED);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(Material.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByMaterialId(1L)).thenReturn(List.of(zh, en));

        DictUpdateRequest req = new DictUpdateRequest();
        req.setName("列上的新名");
        req.setVersion(0L);
        req.setTranslations(Map.of("zh", new DictTranslationRequest("译文指定名")));

        DictResponse resp = service.update(1L, req);

        assertEquals("译文指定名", resp.getName());
        assertEquals("译文指定名", zh.getName());
        assertEquals(ReviewStatus.REVIEWED, zh.getReviewStatus());
        assertEquals("Aluminum", en.getName());
    }

    @Test
    @DisplayName("name 未变（只改 code）时不碰译文")
    void updateCodeOnlyDoesNotTouchTranslations() {
        Material existing = material(1L, "AL", "铝合金");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(Material.class))).thenAnswer(inv -> inv.getArgument(0));

        DictUpdateRequest req = new DictUpdateRequest();
        req.setCode("ALU");
        req.setVersion(0L);

        DictResponse resp = service.update(1L, req);

        assertEquals("ALU", resp.getCode());
        assertEquals("铝合金", resp.getName());
        verify(translationRepository, never()).save(any());
        verify(translationRepository, never()).delete(any());
    }

    @Test
    @DisplayName("更新不存在的 id → ResourceNotFoundException，且不落库")
    void updateMissingThrows() {
        when(repository.findById(404L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class,
                () -> service.update(404L, new DictUpdateRequest("x", null, null, null, null, 0L, null)));
        verify(repository, never()).save(any(Material.class));
    }

    // ==================== 删除 ====================

    @Test
    @DisplayName("删除成功：先 existsById 再 deleteById，并记日志")
    void deleteSuccess() {
        when(repository.existsById(1L)).thenReturn(true);

        assertDoesNotThrow(() -> service.delete(1L));

        verify(repository).deleteById(1L);
        verify(logService).logAfterCommit(eq("DELETE"), eq("MATERIAL"), eq(1L), isNull(), anyString());
    }

    @Test
    @DisplayName("删除不存在的 id → 抛异常且不调用 deleteById")
    void deleteMissingThrows() {
        when(repository.existsById(404L)).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () -> service.delete(404L));
        verify(repository, never()).deleteById(anyLong());
    }
}
