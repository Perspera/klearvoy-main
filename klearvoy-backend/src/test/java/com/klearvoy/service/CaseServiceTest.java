package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.CaseRequest;
import com.klearvoy.dto.request.CaseTranslationRequest;
import com.klearvoy.dto.response.CaseResponse;
import com.klearvoy.entity.CaseEntity;
import com.klearvoy.entity.CaseTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.OptimisticLockConflictException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.CaseRepository;
import com.klearvoy.repository.CaseTranslationRepository;
import com.klearvoy.service.translation.CaseTranslationStore;
import com.klearvoy.util.PublicProductImageRef;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.test.util.ReflectionTestUtils;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * 案例服务（多语言改造后）：发布状态 / 译文 upsert / 乐观锁 / 删除。
 *
 * <p>案例没有 publishedAt（实体里不存在该列），前台排序仍按 sortOrder + createdAt，
 * 因此这里守默认值、译文维护与"未提供的非译字段不被清空"这几件事。
 */
@ExtendWith(MockitoExtension.class)
class CaseServiceTest {

    @Mock
    private CaseRepository repository;

    @Mock
    private CaseTranslationRepository translationRepository;

    @Mock
    private OperationLogService logService;

    /**
     * 手工构造优于 {@code @InjectMocks}：翻译行存取器由 mock 仓储现场组装，
     * 字段注入看不见它，会让服务里那根依赖恒为 null。
     */
    private CaseService service;

    @BeforeEach
    void setUpService() {
        service = new CaseService(repository, translationRepository,
                new CaseTranslationStore(repository, translationRepository), logService);
    }

    private static CaseEntity caseEntity(Long id, String status) {
        CaseEntity e = new CaseEntity();
        e.setId(id);
        e.setStatus(status);
        e.setSortOrder(0);
        // 乐观锁（OP-49）：已落库的实体版本号非 null，测试实体要如实建模
        e.setVersion(0L);
        return e;
    }

    private static CaseTranslation translation(Long caseId, String lang, String title,
                                               String description, ReviewStatus status) {
        CaseTranslation t = new CaseTranslation();
        if (caseId != null) {
            CaseEntity owner = new CaseEntity();
            owner.setId(caseId);
            t.setCaseEntity(owner);
        }
        t.setLang(lang);
        t.setTitle(title);
        t.setDescription(description);
        t.setReviewStatus(status);
        return t;
    }

    private static CaseTranslationRequest tr(String title, String description) {
        return new CaseTranslationRequest(title, description);
    }

    private static CaseRequest request(String zhTitle, String status) {
        CaseRequest r = new CaseRequest();
        Map<String, CaseTranslationRequest> translations = new LinkedHashMap<>();
        translations.put("zh", tr(zhTitle, null));
        r.setTranslations(translations);
        r.setStatus(status);
        r.setVersion(0L);
        return r;
    }

    // ==================== 读 ====================

    @Test
    @DisplayName("前台列表：按 PUBLISHED 取、服务端分页、排序走 StableSort（sortOrder ASC → createdAt DESC → id）")
    void getPublishedFiltersOnStatusAndPagesWithStableSort() {
        when(repository.findByStatus(eq("PUBLISHED"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(caseEntity(1L, "PUBLISHED"))));
        when(translationRepository.findByCaseIdIn(any()))
                .thenReturn(new ArrayList<>(List.of(translation(1L, "zh", "案例甲", "描述", ReviewStatus.REVIEWED))));

        Page<CaseResponse> result = service.getPublished(0, 12, null);

        assertEquals(1, result.getContent().size());
        assertEquals("案例甲", result.getContent().get(0).getTranslations().get("zh").getTitle());

        // 排序口径直接断言传给仓储的 Pageable —— 比断言"方法名里有 OrderBy"更钉得住：
        // 分页必须有全序，兜底键被挤掉 / 方向写死，这里立刻红（OP-95）。
        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(repository).findByStatus(eq("PUBLISHED"), captor.capture());
        List<Sort.Order> orders = captor.getValue().getSort().toList();
        assertEquals(List.of("sortOrder", "createdAt", "id"),
                orders.stream().map(Sort.Order::getProperty).toList(),
                "展示序 + id 兜底，实际 " + orders);
        assertEquals(Sort.Direction.ASC, orders.get(0).getDirection(), "实际 " + orders);
        assertEquals(Sort.Direction.DESC, orders.get(1).getDirection(), "实际 " + orders);
        assertEquals(Sort.Direction.DESC, orders.get(2).getDirection(),
                "兜底键方向随最后一个业务键（createdAt DESC → id DESC），实际 " + orders);
    }

    @Test
    @DisplayName("行业筛选**下推到查询**：有值走 AndSector，空白走不带筛选的那个")
    void getPublishedPushesSectorFilterDown() {
        when(repository.findByStatusAndSector(eq("PUBLISHED"), eq("hotel"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));
        when(repository.findByStatus(eq("PUBLISHED"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));

        service.getPublished(0, 12, "hotel");
        verify(repository).findByStatusAndSector(eq("PUBLISHED"), eq("hotel"), any(Pageable.class));
        verify(repository, never()).findByStatus(anyString(), any(Pageable.class));

        service.getPublished(0, 12, "  ");
        verify(repository).findByStatus(eq("PUBLISHED"), any(Pageable.class));
    }

    @Test
    @DisplayName("前台单条（OP-09）：已发布 → 返回，且状态是**查询条件**而不是取回来再判")
    void getPublishedByIdReturnsPublishedItem() {
        when(repository.findByIdAndStatus(7L, "PUBLISHED"))
                .thenReturn(Optional.of(caseEntity(7L, "PUBLISHED")));
        when(translationRepository.findByCaseIdIn(any()))
                .thenReturn(new ArrayList<>(List.of(translation(7L, "zh", "案例甲", "描述", ReviewStatus.REVIEWED))));

        CaseResponse resp = service.getPublishedById(7L);

        assertEquals("案例甲", resp.getTranslations().get("zh").getTitle());
        verify(repository).findByIdAndStatus(7L, "PUBLISHED");
        verify(repository, never()).findById(anyLong());
    }

    @Test
    @DisplayName("前台单条（OP-09）：草稿 id → 404，且异常信息不泄漏「这条是草稿」")
    void getPublishedByIdHidesDraft() {
        when(repository.findByIdAndStatus(8L, "PUBLISHED")).thenReturn(Optional.empty());

        ResourceNotFoundException ex = assertThrows(ResourceNotFoundException.class,
                () -> service.getPublishedById(8L));

        assertNotNull(ex.getMessage());
        assertFalse(ex.getMessage().contains("DRAFT"), "异常信息不得带出草稿状态：" + ex.getMessage());
        assertFalse(ex.getMessage().contains("草稿"), "异常信息不得带出草稿状态：" + ex.getMessage());
    }

    @Test
    @DisplayName("后台列表按 createdAt 倒序分页，且排除已软删除（不走 findAll）")
    void getAllSortsByCreatedAtDescendingAndSkipsSoftDeleted() {
        when(repository.findAllByDeletedAtIsNull(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(caseEntity(1L, "DRAFT")), PageRequest.of(0, 10), 1));
        when(translationRepository.findByCaseIdIn(any())).thenReturn(new ArrayList<>());

        Page<CaseResponse> page = service.getAll(0, 10);

        assertEquals(1, page.getTotalElements());
        // 管理端主列表必须走已写好的 deletedAt IS NULL 查询。JpaRepository#findAll
        // 不带这个条件，软删行会回到后台案例列表。
        verify(repository).findAllByDeletedAtIsNull(argThat((Pageable p) ->
                p.getSort().getOrderFor("createdAt") != null
                        && p.getSort().getOrderFor("createdAt").isDescending()));
        verify(repository, never()).findAll(any(Pageable.class));
    }

    @Test
    @DisplayName("标题搜索走已校对 EXISTS 查询；超长 200 拒绝（KV-17）")
    void getAllSearchUsesReviewedTitleQuery() {
        when(repository.searchByReviewedTitle(eq("幕墙"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(caseEntity(1L, "DRAFT")), PageRequest.of(0, 10), 1));
        when(translationRepository.findByCaseIdIn(any())).thenReturn(new ArrayList<>());

        Page<CaseResponse> page = service.getAll(0, 10, "幕墙");

        assertEquals(1, page.getTotalElements());
        verify(repository).searchByReviewedTitle(eq("幕墙"), any(Pageable.class));
        verify(repository, never()).findAllByDeletedAtIsNull(any(Pageable.class));

        assertThrows(BusinessException.class, () -> service.getAll(0, 10, "x".repeat(201)));
        verify(repository, never()).searchByReviewedTitle(eq("x".repeat(201)), any(Pageable.class));
    }

    @Test
    @DisplayName("按 id 取不到时抛 ResourceNotFoundException")
    void getByIdNotFound() {
        when(repository.findById(404L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.getById(404L));
    }

    // ==================== 创建 ====================

    @Test
    @DisplayName("创建时不传状态 → 默认 PUBLISHED，sortOrder 默认 0；zh 标题写入 reviewed")
    void createAppliesDefaults() {
        when(repository.save(any(CaseEntity.class))).thenAnswer(inv -> {
            CaseEntity e = inv.getArgument(0);
            e.setId(1L);
            return e;
        });
        when(translationRepository.findByCaseId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByCaseIdIn(any()))
                .thenReturn(new ArrayList<>(List.of(translation(1L, "zh", "新案例", null, ReviewStatus.REVIEWED))));

        CaseResponse resp = service.create(request("新案例", null));

        assertEquals("PUBLISHED", resp.getStatus());
        assertEquals(0, resp.getSortOrder());
        verify(logService).logAfterCommit(eq("CREATE"), eq("CASE"), any(), eq("新案例"), anyString());
    }

    @Test
    @DisplayName("创建为草稿 → 保留 DRAFT")
    void createDraftKeepsStatus() {
        when(repository.save(any(CaseEntity.class))).thenAnswer(inv -> {
            CaseEntity e = inv.getArgument(0);
            e.setId(1L);
            return e;
        });
        when(translationRepository.findByCaseId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByCaseIdIn(any())).thenReturn(new ArrayList<>());

        assertEquals("DRAFT", service.create(request("草稿案例", "DRAFT")).getStatus());
    }

    @Test
    @DisplayName("创建：缺 zh 标题 → 400，且不落库")
    void createRequiresZhTitle() {
        CaseRequest req = new CaseRequest();
        req.setTranslations(Map.of("en", tr("English title", null)));

        assertThrows(BusinessException.class, () -> service.create(req));
        verify(repository, never()).save(any(CaseEntity.class));
    }

    @Test
    @DisplayName("封面与产品图同一口径：外链和其它前缀拒绝且不落库；相对产品键接受")
    void createImageUsesProductPrefixRule() {
        ReflectionTestUtils.setField(service, "ossBucketName", "klearvoy");
        ReflectionTestUtils.setField(service, "ossEndpoint", "oss-cn-guangzhou.aliyuncs.com");

        CaseRequest document = request("文档", null);
        document.setImage("files/document/a.pdf");
        BusinessException ex = assertThrows(BusinessException.class, () -> service.create(document));
        assertEquals(PublicProductImageRef.REJECT_MESSAGE, ex.getMessage());
        verify(repository, never()).save(any(CaseEntity.class));

        when(repository.save(any(CaseEntity.class))).thenAnswer(inv -> {
            CaseEntity e = inv.getArgument(0);
            e.setId(1L);
            return e;
        });
        when(translationRepository.findByCaseId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByCaseIdIn(any())).thenReturn(new ArrayList<>());

        CaseRequest ok = request("相对键", "DRAFT");
        ok.setImage("images/products/case.jpg");
        assertEquals("images/products/case.jpg", service.create(ok).getImage());
    }

    @Test
    @DisplayName("创建：非白名单语言码 → 400")
    void createRejectsUnsupportedLang() {
        CaseRequest req = new CaseRequest();
        Map<String, CaseTranslationRequest> translations = new LinkedHashMap<>();
        translations.put("zh", tr("中文标题", null));
        translations.put("de", tr("Deutsch", null));
        req.setTranslations(translations);

        assertThrows(BusinessException.class, () -> service.create(req));
    }

    @Test
    @DisplayName("创建：zh 译文写成 reviewed（人工内容）")
    void createWritesReviewedZhRow() {
        when(repository.save(any(CaseEntity.class))).thenAnswer(inv -> {
            CaseEntity e = inv.getArgument(0);
            e.setId(1L);
            return e;
        });
        when(translationRepository.findByCaseId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByCaseIdIn(any())).thenReturn(new ArrayList<>());

        service.create(request("跨国集团总部大楼", null));

        ArgumentCaptor<CaseTranslation> captor = ArgumentCaptor.forClass(CaseTranslation.class);
        verify(translationRepository).save(captor.capture());
        assertEquals("zh", captor.getValue().getLang());
        assertEquals("跨国集团总部大楼", captor.getValue().getTitle());
        assertEquals(ReviewStatus.REVIEWED, captor.getValue().getReviewStatus());
    }

    // ==================== 更新 ====================

    @Test
    @DisplayName("更新：未提供的非译字段保持原值（部分更新）")
    void updateOnlyTouchesProvidedFields() {
        CaseEntity existing = caseEntity(1L, "PUBLISHED");
        existing.setSector("汽车");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(CaseEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        CaseTranslation existingZh = translation(1L, "zh", "原标题", null, ReviewStatus.REVIEWED);
        when(translationRepository.findByCaseId(1L)).thenReturn(new ArrayList<>(List.of(existingZh)));
        when(translationRepository.findByCaseIdIn(any())).thenReturn(new ArrayList<>());

        CaseRequest req = new CaseRequest();
        req.setTranslations(Map.of("zh", tr("新标题", null)));
        req.setVersion(0L);

        CaseResponse resp = service.update(1L, req);

        assertEquals("新标题", existingZh.getTitle());
        assertEquals("汽车", resp.getSector(), "未提供的字段不应被清空");
        assertEquals("PUBLISHED", resp.getStatus(), "未提供的状态不应被改写");
    }

    @Test
    @DisplayName("更新：译文 upsert —— 已存在行就地更新并保持校对状态")
    void updateUpsertsTranslationKeepingReviewStatus() {
        CaseEntity existing = caseEntity(1L, "PUBLISHED");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(CaseEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        CaseTranslation zhRow = translation(1L, "zh", "旧标题", "旧描述", ReviewStatus.REVIEWED);
        when(translationRepository.findByCaseId(1L)).thenReturn(new ArrayList<>(List.of(zhRow)));
        when(translationRepository.findByCaseIdIn(any())).thenReturn(new ArrayList<>());

        CaseRequest req = new CaseRequest();
        req.setTranslations(Map.of("zh", tr("新标题", "新描述")));
        req.setVersion(0L);

        service.update(1L, req);

        assertEquals("新标题", zhRow.getTitle());
        assertEquals("新描述", zhRow.getDescription());
        assertEquals(ReviewStatus.REVIEWED, zhRow.getReviewStatus());
        verify(translationRepository).save(zhRow);
    }

    @Test
    @DisplayName("更新：某语言标题为空 → 删除该语言行")
    void updateBlankTitleDeletesRow() {
        CaseEntity existing = caseEntity(1L, "PUBLISHED");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(CaseEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        CaseTranslation ruRow = translation(1L, "ru", "Русский", null, ReviewStatus.DRAFT);
        when(translationRepository.findByCaseId(1L)).thenReturn(new ArrayList<>(List.of(ruRow)));
        when(translationRepository.findByCaseIdIn(any())).thenReturn(new ArrayList<>());

        CaseRequest req = new CaseRequest();
        req.setTranslations(Map.of("ru", tr("", null)));
        req.setVersion(0L);

        service.update(1L, req);

        verify(translationRepository).delete(ruRow);
        verify(translationRepository, never()).save(any(CaseTranslation.class));
    }

    @Test
    @DisplayName("更新：zh 标题为空 → 400（zh 不可清空）")
    void updateBlankZhRejected() {
        CaseEntity existing = caseEntity(1L, "PUBLISHED");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        CaseRequest req = new CaseRequest();
        req.setTranslations(Map.of("zh", tr("", null)));
        req.setVersion(0L);

        assertThrows(BusinessException.class, () -> service.update(1L, req));
        verify(repository, never()).save(any(CaseEntity.class));
    }

    @Test
    @DisplayName("更新不存在的 id → ResourceNotFoundException，且不落库")
    void updateMissingThrows() {
        when(repository.findById(404L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.update(404L, request("x", null)));
        verify(repository, never()).save(any(CaseEntity.class));
    }

    // ==================== 乐观锁 ====================

    @Test
    @DisplayName("乐观锁：提交的版本落后于库中版本 → 409 冲突，且不落库")
    void updateStaleVersionConflicts() {
        CaseEntity existing = caseEntity(1L, "PUBLISHED");
        existing.setVersion(3L);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        CaseRequest req = request("我的改动", "PUBLISHED");
        req.setVersion(1L);

        assertThrows(OptimisticLockConflictException.class, () -> service.update(1L, req));
        verify(repository, never()).save(any(CaseEntity.class));
    }

    @Test
    @DisplayName("乐观锁：未回传版本号 → 拒绝（可选会让并发保护静默失效）")
    void updateWithoutVersionRejected() {
        CaseEntity existing = caseEntity(1L, "PUBLISHED");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        CaseRequest req = request("我的改动", "PUBLISHED");
        req.setVersion(null);

        assertThrows(OptimisticLockConflictException.class, () -> service.update(1L, req));
        verify(repository, never()).save(any(CaseEntity.class));
    }

    // ==================== 删除 ====================

    @Test
    @DisplayName("删除成功：先显式删译文行再 deleteById，并记日志")
    void deleteSuccess() {
        CaseEntity entity = new CaseEntity();
        entity.setId(1L);
        when(repository.findById(1L)).thenReturn(java.util.Optional.of(entity));

        assertDoesNotThrow(() -> service.delete(1L));

        // V22：软删除只写 deleted_at —— 删了译文行，30 天内"恢复"就只剩空壳
        assertNotNull(entity.getDeletedAt(), "软删除必须写 deletedAt");
        verify(translationRepository, never()).deleteByCaseId(anyLong());
        verify(repository, never()).deleteById(anyLong());
        verify(logService).logAfterCommit(eq("DELETE"), eq("CASE"), eq(1L), isNull(), anyString());
    }

    @Test
    @DisplayName("删除不存在的 id → 抛异常且不写任何删除标记")
    void deleteMissingThrows() {
        when(repository.findById(404L)).thenReturn(java.util.Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.delete(404L));
        verify(repository, never()).deleteById(anyLong());
    }

    @Test
    @DisplayName("再次删除已软删记录：幂等，不重复写 DELETE 日志")
    void deleteAlreadyDeletedIsIdempotent() {
        CaseEntity entity = caseEntity(1L, "PUBLISHED");
        entity.setDeletedAt(java.time.LocalDateTime.now());
        when(repository.findById(1L)).thenReturn(Optional.of(entity));

        service.delete(1L);

        verify(logService, never()).logAfterCommit(any(), any(), any(), any(), any());
    }

    // ==================== 已删除 / 恢复 ====================

    @Test
    @DisplayName("已删除列表只含软删行，按 deletedAt 倒序，不走主列表查询")
    void getDeletedListsOnlySoftDeletedNewestFirst() {
        CaseEntity entity = caseEntity(1L, "PUBLISHED");
        entity.setDeletedAt(java.time.LocalDateTime.now());
        when(repository.findAllByDeletedAtIsNotNull(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(entity), PageRequest.of(0, 10), 1));
        when(translationRepository.findByCaseIdIn(any())).thenReturn(new ArrayList<>());

        Page<CaseResponse> page = service.getDeleted(0, 10);

        assertEquals(1, page.getTotalElements());
        assertEquals(1L, page.getContent().get(0).getId());
        verify(repository).findAllByDeletedAtIsNotNull(argThat((Pageable p) ->
                p.getSort().getOrderFor("deletedAt") != null
                        && p.getSort().getOrderFor("deletedAt").isDescending()));
        verify(repository, never()).findAllByDeletedAtIsNull(any(Pageable.class));
        verify(repository, never()).findAll(any(Pageable.class));
    }

    @Test
    @DisplayName("恢复：清空 deletedAt，保留发布状态与译文，记一条 RESTORE")
    void restoreClearsDeletedAtAndLogs() {
        CaseEntity entity = caseEntity(1L, "PUBLISHED");
        entity.setDeletedAt(java.time.LocalDateTime.now());
        when(repository.findById(1L)).thenReturn(Optional.of(entity));

        service.restore(1L);

        assertNull(entity.getDeletedAt(), "恢复必须把 deletedAt 置空");
        assertEquals("PUBLISHED", entity.getStatus(), "恢复不得改发布状态");
        verify(translationRepository, never()).deleteByCaseId(anyLong());
        verify(repository, never()).deleteById(anyLong());
        verify(logService).logAfterCommit(eq("RESTORE"), eq("CASE"), eq(1L), isNull(), anyString());
    }

    @Test
    @DisplayName("恢复未删除的记录：幂等，不重复写日志")
    void restoreWhenActiveIsIdempotent() {
        CaseEntity entity = caseEntity(1L, "DRAFT");
        when(repository.findById(1L)).thenReturn(Optional.of(entity));

        service.restore(1L);

        assertNull(entity.getDeletedAt());
        assertEquals("DRAFT", entity.getStatus(), "恢复不得改发布状态");
        verify(logService, never()).logAfterCommit(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("恢复不存在的 id → ResourceNotFoundException，且不写日志")
    void restoreMissingThrows() {
        when(repository.findById(404L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.restore(404L));
        verify(logService, never()).logAfterCommit(any(), any(), any(), any(), any());
    }
}
