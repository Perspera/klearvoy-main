package com.klearvoy.service;

import com.klearvoy.dto.request.DictCreateRequest;
import com.klearvoy.dto.request.DictUpdateRequest;
import com.klearvoy.dto.response.DictResponse;
import com.klearvoy.entity.Series;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.OptimisticLockConflictException;
import com.klearvoy.repository.SeriesRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * 系列的英文名与 URL 标识（V2 迁移新增）。
 *
 * 守的是三件容易静默出错的事：
 * 1. slug 的**归一化**（大小写/空格/中文都不能原样入库）；
 * 2. 纯中文系列名**不能**生成出一串连字符当 slug —— 那种"看起来有、实际是空壳"的
 *    值会让前台把所有中文系列都归到同一个 URL 键上；
 * 3. slug 的**唯一性**（它是 URL 的主键，重复会让两个系列共用一个地址）。
 */
@ExtendWith(MockitoExtension.class)
class SeriesServiceTest {

    @Mock
    private SeriesRepository repository;

    @Mock
    private OperationLogService logService;

    @InjectMocks
    private SeriesService service;

    private static Series series(Long id, String name, String nameEn, String slug) {
        Series s = new Series();
        s.setId(id);
        s.setName(name);
        s.setNameEn(nameEn);
        s.setSlug(slug);
        s.setDescription("");
        // 乐观锁（OP-49）：已落库的实体版本号非 null，测试实体要如实建模
        s.setVersion(0L);
        return s;
    }

    @Test
    @DisplayName("创建：只给中文名 → 不生成 slug（不能是空壳），英文名也为 null")
    void createChineseOnlyLeavesSlugNull() {
        when(repository.existsByName("旋钮")).thenReturn(false);
        when(repository.save(any(Series.class))).thenAnswer(inv -> inv.getArgument(0));

        DictResponse resp = service.create(new DictCreateRequest("旋钮", null, null, null, "旋钮拉手系列"));

        assertNull(resp.getSlug(), "纯中文名不该生成 slug");
        assertNull(resp.getNameEn());
        assertEquals("旋钮", resp.getName());
    }

    @Test
    @DisplayName("创建：给了英文名但没给 slug → 由英文名生成")
    void createDerivesSlugFromEnglishName() {
        when(repository.existsByName("Gola C型")).thenReturn(false);
        when(repository.existsBySlug("gola-c-handle-series")).thenReturn(false);
        when(repository.save(any(Series.class))).thenAnswer(inv -> inv.getArgument(0));

        DictResponse resp = service.create(
                new DictCreateRequest("Gola C型", null, "Gola C Handle Series", null, "C型拉手系列"));

        assertEquals("gola-c-handle-series", resp.getSlug());
        assertEquals("Gola C Handle Series", resp.getNameEn());
    }

    @Test
    @DisplayName("创建：显式 slug 会被归一化（大写、空格、下划线都折叠成连字符）")
    void createNormalizesProvidedSlug() {
        when(repository.existsByName("旋钮")).thenReturn(false);
        when(repository.existsBySlug("knob-handle")).thenReturn(false);
        when(repository.save(any(Series.class))).thenAnswer(inv -> inv.getArgument(0));

        DictResponse resp = service.create(new DictCreateRequest("旋钮", null, "Knob", "  Knob_Handle  ", "d"));

        assertEquals("knob-handle", resp.getSlug());
    }

    @Test
    @DisplayName("创建：slug 重复直接拒绝（它是 URL 的主键）")
    void createRejectsDuplicateSlug() {
        when(repository.existsByName("新系列")).thenReturn(false);
        when(repository.existsBySlug("knob")).thenReturn(true);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.create(new DictCreateRequest("新系列", null, "New", "knob", "d")));
        assertTrue(ex.getMessage().contains("knob"));
        verify(repository, never()).save(any(Series.class));
    }

    @Test
    @DisplayName("创建：系列名重复仍然拒绝（既有行为不变）")
    void createRejectsDuplicateName() {
        when(repository.existsByName("旋钮")).thenReturn(true);
        assertThrows(BusinessException.class,
                () -> service.create(new DictCreateRequest("旋钮", null, null, null, "d")));
    }

    @Test
    @DisplayName("更新：可单独改英文名/描述，不动 slug")
    void updateOnlyTouchesProvidedFields() {
        when(repository.findById(1L)).thenReturn(Optional.of(series(1L, "旋钮", "Knob", "knob")));
        when(repository.save(any(Series.class))).thenAnswer(inv -> inv.getArgument(0));

        DictResponse resp = service.update(1L, new DictUpdateRequest(null, null, "Knob Handle Series", null, null, 0L));

        assertEquals("knob", resp.getSlug(), "没传 slug 不该被动");
        assertEquals("Knob Handle Series", resp.getNameEn());
        assertEquals("旋钮", resp.getName(), "没传 name 不该被动");
    }

    @Test
    @DisplayName("更新：传空串可清空 slug（前台回退按中文名匹配）")
    void updateCanClearSlug() {
        when(repository.findById(1L)).thenReturn(Optional.of(series(1L, "旋钮", "Knob", "knob")));
        when(repository.save(any(Series.class))).thenAnswer(inv -> inv.getArgument(0));

        DictResponse resp = service.update(1L, new DictUpdateRequest(null, null, null, "", null, 0L));

        assertNull(resp.getSlug());
    }

    @Test
    @DisplayName("更新：改成别的系列已占用的 slug 会被拒绝，改成自己原来的 slug 不算冲突")
    void updateSlugUniqueness() {
        when(repository.findById(1L)).thenReturn(Optional.of(series(1L, "旋钮", "Knob", "knob")));
        when(repository.existsBySlugAndIdNot("taken", 1L)).thenReturn(true);
        assertThrows(BusinessException.class,
                () -> service.update(1L, new DictUpdateRequest(null, null, null, "taken", null, 0L)));

        when(repository.existsBySlugAndIdNot("knob", 1L)).thenReturn(false);
        when(repository.save(any(Series.class))).thenAnswer(inv -> inv.getArgument(0));
        assertEquals("knob", service.update(1L, new DictUpdateRequest(null, null, null, "knob", null, 0L)).getSlug());
    }

    @Test
    @DisplayName("乐观锁：字典更新同样比对版本，落后即 409（三个字典服务共用同一处守卫）")
    void updateStaleVersionConflicts() {
        Series existing = series(1L, "旋钮", "Knob", "knob");
        existing.setVersion(2L);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        assertThrows(OptimisticLockConflictException.class,
                () -> service.update(1L, new DictUpdateRequest("新名", null, null, null, null, 1L)));
        verify(repository, never()).save(any(Series.class));
    }
}
