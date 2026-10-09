package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.SeriesCreateRequest;
import com.klearvoy.dto.request.SeriesTranslationRequest;
import com.klearvoy.dto.request.SeriesUpdateRequest;
import com.klearvoy.dto.response.SeriesResponse;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.OptimisticLockConflictException;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import com.klearvoy.service.translation.SeriesTranslationStore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * 系列服务（多语言改造后）：slug 必填/唯一、译文 upsert/删行、乐观锁、旧链接兼容。
 */
@ExtendWith(MockitoExtension.class)
class SeriesServiceTest {

    @Mock
    private SeriesRepository repository;

    @Mock
    private SeriesTranslationRepository translationRepository;

    @Mock
    private OperationLogService logService;

    /**
     * 手工构造优于 {@code @InjectMocks}：翻译行存取器由 mock 仓储现场组装，
     * 字段注入看不见它，会让服务里那根依赖恒为 null（测试转而对着 NPE 说话）。
     */
    private SeriesService service;

    @BeforeEach
    void setUpService() {
        service = new SeriesService(repository, translationRepository,
                new SeriesTranslationStore(repository, translationRepository), logService);
    }

    private static Series series(Long id, String slug) {
        Series s = new Series();
        s.setId(id);
        s.setSlug(slug);
        s.setVersion(0L);
        return s;
    }

    private static SeriesTranslationRequest tr(String name, String description) {
        return new SeriesTranslationRequest(name, description);
    }

    // ==================== 创建 ====================

    @Test
    @DisplayName("创建：slug 必填 —— 空白/null（归一化后为空）→ 400，且不落库")
    void createRequiresSlug() {
        assertThrows(BusinessException.class,
                () -> service.create(new SeriesCreateRequest("  ", Map.of("zh", tr("旋钮", null)))));
        assertThrows(BusinessException.class,
                () -> service.create(new SeriesCreateRequest(null, Map.of("zh", tr("旋钮", null)))));
        verify(repository, never()).save(any(Series.class));
    }

    @Test
    @DisplayName("创建：slug 含非法字符（中文 / 下划线）→ 400（响亮失败，不再静默折叠成退化值）")
    void createRejectsNonSlugChars() {
        // 旧实现把 "1条形" 折叠成 "1"（非空）——一个能通过唯一键检查、却把 /series/1 这种
        // 退化 URL 当正常值写进库的隐患。现在必须在归一化阶段就响亮拒绝。
        assertThrows(BusinessException.class,
                () -> service.create(new SeriesCreateRequest("1条形", Map.of("zh", tr("旋钮", null)))));
        // 下划线同样不再被折叠成连字符，而是要求运营直接写 knob-handle。
        assertThrows(BusinessException.class,
                () -> service.create(new SeriesCreateRequest("Knob_Handle", Map.of("zh", tr("旋钮", null)))));
        assertThrows(BusinessException.class,
                () -> service.create(new SeriesCreateRequest("条形", Map.of("zh", tr("旋钮", null)))));
        verify(repository, never()).save(any(Series.class));
    }

    @Test
    @DisplayName("创建：slug 被归一化（大写/首尾空格 → 小写）")
    void createNormalizesSlug() {
        when(repository.existsBySlug("knob-handle")).thenReturn(false);
        when(repository.save(any(Series.class))).thenAnswer(inv -> {
            Series s = inv.getArgument(0);
            s.setId(1L);
            return s;
        });
        when(translationRepository.findBySeriesId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findBySeriesIdIn(any())).thenReturn(new ArrayList<>());

        SeriesResponse resp = service.create(
                new SeriesCreateRequest("  Knob-Handle  ", Map.of("zh", tr("旋钮", "拉手系列"))));

        assertEquals("knob-handle", resp.getSlug());
    }

    @Test
    @DisplayName("创建：slug 重复 → 400，且不落库")
    void createRejectsDuplicateSlug() {
        when(repository.existsBySlug("knob")).thenReturn(true);

        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.create(new SeriesCreateRequest("knob", Map.of("zh", tr("旋钮", null)))));
        assertTrue(ex.getMessage().contains("knob"));
        verify(repository, never()).save(any(Series.class));
    }

    @Test
    @DisplayName("创建：缺 zh 名称 → 400（延续旧 name 的 @NotBlank 不变量）")
    void createRequiresZhName() {
        when(repository.existsBySlug("knob")).thenReturn(false);

        assertThrows(BusinessException.class,
                () -> service.create(new SeriesCreateRequest("knob", Map.of("en", tr("Knob", null)))));
        verify(repository, never()).save(any(Series.class));
    }

    @Test
    @DisplayName("创建：非白名单语言码 → 400（避免写入永远读不到的死数据）")
    void createRejectsUnsupportedLang() {
        when(repository.existsBySlug("knob")).thenReturn(false);

        Map<String, SeriesTranslationRequest> translations = new LinkedHashMap<>();
        translations.put("zh", tr("旋钮", null));
        translations.put("de", tr("Knopf", null));

        assertThrows(BusinessException.class,
                () -> service.create(new SeriesCreateRequest("knob", translations)));
    }

    @Test
    @DisplayName("创建：zh 译文写成 reviewed（人工内容）")
    void createWritesReviewedZhRow() {
        when(repository.existsBySlug("knob")).thenReturn(false);
        when(repository.save(any(Series.class))).thenAnswer(inv -> {
            Series s = inv.getArgument(0);
            s.setId(1L);
            return s;
        });
        when(translationRepository.findBySeriesId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findBySeriesIdIn(any())).thenReturn(new ArrayList<>());

        service.create(new SeriesCreateRequest("knob", Map.of("zh", tr("旋钮", "拉手系列"))));

        ArgumentCaptor<SeriesTranslation> captor = ArgumentCaptor.forClass(SeriesTranslation.class);
        verify(translationRepository).save(captor.capture());
        assertEquals("zh", captor.getValue().getLang());
        assertEquals("旋钮", captor.getValue().getName());
        assertEquals("拉手系列", captor.getValue().getDescription());
        assertEquals(ReviewStatus.REVIEWED, captor.getValue().getReviewStatus());
    }

    // ==================== 更新 ====================

    @Test
    @DisplayName("更新：乐观锁版本落后 → 409，且不落库")
    void updateStaleVersionConflicts() {
        Series existing = series(1L, "knob");
        existing.setVersion(2L);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        assertThrows(OptimisticLockConflictException.class,
                () -> service.update(1L, new SeriesUpdateRequest(null, null, 1L)));
        verify(repository, never()).save(any(Series.class));
    }

    @Test
    @DisplayName("更新：译文 upsert —— 已存在行就地更新并保持校对状态")
    void updateUpsertsTranslationKeepingReviewStatus() {
        Series existing = series(1L, "knob");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(Series.class))).thenAnswer(inv -> inv.getArgument(0));

        SeriesTranslation zhRow = new SeriesTranslation();
        zhRow.setId(11L);
        zhRow.setSeries(existing);
        zhRow.setLang("zh");
        zhRow.setName("旧名");
        zhRow.setReviewStatus(ReviewStatus.REVIEWED);
        when(translationRepository.findBySeriesId(1L)).thenReturn(new ArrayList<>(List.of(zhRow)));
        when(translationRepository.findBySeriesIdIn(any())).thenReturn(new ArrayList<>());

        service.update(1L, new SeriesUpdateRequest(null, Map.of("zh", tr("新名", "新描述")), 0L));

        assertEquals("新名", zhRow.getName());
        assertEquals("新描述", zhRow.getDescription());
        assertEquals(ReviewStatus.REVIEWED, zhRow.getReviewStatus());
        verify(translationRepository).save(zhRow);
    }

    @Test
    @DisplayName("更新：某语言名为空 → 删除该语言行")
    void updateBlankNameDeletesRow() {
        Series existing = series(1L, "knob");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(Series.class))).thenAnswer(inv -> inv.getArgument(0));

        SeriesTranslation ruRow = new SeriesTranslation();
        ruRow.setId(21L);
        ruRow.setSeries(existing);
        ruRow.setLang("ru");
        ruRow.setName("Русский");
        ruRow.setReviewStatus(ReviewStatus.DRAFT);
        when(translationRepository.findBySeriesId(1L)).thenReturn(new ArrayList<>(List.of(ruRow)));
        when(translationRepository.findBySeriesIdIn(any())).thenReturn(new ArrayList<>());

        service.update(1L, new SeriesUpdateRequest(null, Map.of("ru", tr("", null)), 0L));

        verify(translationRepository).delete(ruRow);
        verify(translationRepository, never()).save(any(SeriesTranslation.class));
    }

    @Test
    @DisplayName("更新：zh 名为空 → 400（zh/en 不可清空）")
    void updateBlankZhRejected() {
        Series existing = series(1L, "knob");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        assertThrows(BusinessException.class,
                () -> service.update(1L, new SeriesUpdateRequest(null, Map.of("zh", tr("", null)), 0L)));
        verify(repository, never()).save(any(Series.class));
    }

    @Test
    @DisplayName("更新：改 slug 且与别的系列冲突 → 400")
    void updateSlugUniqueness() {
        Series existing = series(1L, "knob");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.existsBySlugAndIdNot("taken", 1L)).thenReturn(true);

        assertThrows(BusinessException.class,
                () -> service.update(1L, new SeriesUpdateRequest("taken", null, 0L)));
        verify(repository, never()).save(any(Series.class));
    }

    // ==================== 删除 / 旧链接 ====================

    @Test
    @DisplayName("删除：显式删除译文行（ddl-auto 不生成 CASCADE，必须显式删）")
    void deleteRemovesTranslations() {
        when(repository.existsById(1L)).thenReturn(true);

        service.delete(1L);

        verify(translationRepository).deleteBySeriesId(1L);
        verify(repository).deleteById(1L);
    }

    @Test
    @DisplayName("旧链接兼容：findByKey 委托 findBySlugOrTranslationName（slug 或任一语言译文名）")
    void findByKeyDelegates() {
        Series s = series(1L, "one-bar");
        when(repository.findBySlugOrTranslationName("1条形")).thenReturn(Optional.of(s));
        when(translationRepository.findBySeriesIdIn(any())).thenReturn(new ArrayList<>());

        assertTrue(service.findByKey("1条形").isPresent());
        verify(repository).findBySlugOrTranslationName("1条形");
    }
}
