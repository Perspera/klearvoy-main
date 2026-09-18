package com.klearvoy.service;

import com.klearvoy.dto.request.CaseRequest;
import com.klearvoy.dto.response.CaseResponse;
import com.klearvoy.entity.CaseEntity;
import com.klearvoy.exception.OptimisticLockConflictException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.CaseRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * 案例服务的默认值与部分更新语义。
 *
 * <p>案例没有 publishedAt（实体里不存在该列），前台排序仍按 sortOrder + createdAt，
 * 因此这里只守默认值与"未提供的字段不被清空"这两件事。
 */
@ExtendWith(MockitoExtension.class)
class CaseServiceTest {

    @Mock
    private CaseRepository repository;

    @Mock
    private OperationLogService logService;

    @InjectMocks
    private CaseService service;

    private static CaseEntity caseEntity(Long id, String title, String status) {
        CaseEntity e = new CaseEntity();
        e.setId(id);
        e.setTitle(title);
        e.setStatus(status);
        e.setSortOrder(0);
        // 乐观锁（OP-49）：已落库的实体版本号非 null，测试实体要如实建模
        e.setVersion(0L);
        return e;
    }

    private static CaseRequest request(String title, String status) {
        CaseRequest r = new CaseRequest();
        r.setTitle(title);
        r.setStatus(status);
        r.setVersion(0L);
        return r;
    }

    @Test
    @DisplayName("前台列表按 sortOrder + createdAt 取 PUBLISHED")
    void getPublishedFiltersOnStatus() {
        when(repository.findByStatusOrderBySortOrderAscCreatedAtDesc("PUBLISHED"))
                .thenReturn(List.of(caseEntity(1L, "案例甲", "PUBLISHED")));

        List<CaseResponse> result = service.getPublished();

        assertEquals(1, result.size());
        assertEquals("案例甲", result.get(0).getTitle());
        verify(repository).findByStatusOrderBySortOrderAscCreatedAtDesc("PUBLISHED");
    }

    @Test
    @DisplayName("前台单条（OP-09）：已发布 → 返回，且状态是**查询条件**而不是取回来再判")
    void getPublishedByIdReturnsPublishedItem() {
        when(repository.findByIdAndStatus(7L, "PUBLISHED"))
                .thenReturn(Optional.of(caseEntity(7L, "案例甲", "PUBLISHED")));

        CaseResponse resp = service.getPublishedById(7L);

        assertEquals("案例甲", resp.getTitle());
        // 守死口径：状态随 id 一起下推到查询；若改成 findById + 手工判状态，
        // "忘了判"就重新变成运行期能悄悄发生的事。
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
    @DisplayName("后台列表按 createdAt 倒序分页")
    void getAllSortsByCreatedAtDescending() {
        when(repository.findAll(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(caseEntity(1L, "案例甲", "DRAFT")), PageRequest.of(0, 10), 1));

        Page<CaseResponse> page = service.getAll(0, 10);

        assertEquals(1, page.getTotalElements());
        verify(repository).findAll(argThat((Pageable p) ->
                p.getSort().getOrderFor("createdAt") != null
                        && p.getSort().getOrderFor("createdAt").isDescending()));
    }

    @Test
    @DisplayName("按 id 取不到时抛 ResourceNotFoundException")
    void getByIdNotFound() {
        when(repository.findById(404L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.getById(404L));
    }

    @Test
    @DisplayName("创建时不传状态 → 默认 PUBLISHED，sortOrder 默认 0")
    void createAppliesDefaults() {
        when(repository.save(any(CaseEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        CaseResponse resp = service.create(request("新案例", null));

        assertEquals("PUBLISHED", resp.getStatus());
        assertEquals(0, resp.getSortOrder());
        verify(logService).log(eq("CREATE"), eq("CASE"), any(), eq("新案例"), anyString());
    }

    @Test
    @DisplayName("创建为草稿 → 保留 DRAFT")
    void createDraftKeepsStatus() {
        when(repository.save(any(CaseEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        assertEquals("DRAFT", service.create(request("草稿案例", "DRAFT")).getStatus());
    }

    @Test
    @DisplayName("更新：字段为 null 时保持原值（部分更新）")
    void updateOnlyTouchesProvidedFields() {
        CaseEntity existing = caseEntity(1L, "原标题", "PUBLISHED");
        existing.setSector("汽车");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(CaseEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        CaseRequest req = new CaseRequest();
        req.setTitle("新标题");
        req.setVersion(0L);

        CaseResponse resp = service.update(1L, req);

        assertEquals("新标题", resp.getTitle());
        assertEquals("汽车", resp.getSector(), "未提供的字段不应被清空");
        assertEquals("PUBLISHED", resp.getStatus(), "未提供的状态不应被改写");
    }

    @Test
    @DisplayName("更新不存在的 id → ResourceNotFoundException，且不落库")
    void updateMissingThrows() {
        when(repository.findById(404L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.update(404L, request("x", null)));
        verify(repository, never()).save(any(CaseEntity.class));
    }

    @Test
    @DisplayName("乐观锁：提交的版本落后于库中版本 → 409 冲突，且不落库")
    void updateStaleVersionConflicts() {
        CaseEntity existing = caseEntity(1L, "原标题", "PUBLISHED");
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
        CaseEntity existing = caseEntity(1L, "原标题", "PUBLISHED");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        CaseRequest req = request("我的改动", "PUBLISHED");
        req.setVersion(null);

        assertThrows(OptimisticLockConflictException.class, () -> service.update(1L, req));
        verify(repository, never()).save(any(CaseEntity.class));
    }

    @Test
    @DisplayName("删除成功：先 existsById 再 deleteById，并记日志")
    void deleteSuccess() {
        when(repository.existsById(1L)).thenReturn(true);

        assertDoesNotThrow(() -> service.delete(1L));

        verify(repository).deleteById(1L);
        verify(logService).log(eq("DELETE"), eq("CASE"), eq(1L), isNull(), anyString());
    }

    @Test
    @DisplayName("删除不存在的 id → 抛异常且不调用 deleteById")
    void deleteMissingThrows() {
        when(repository.existsById(404L)).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () -> service.delete(404L));
        verify(repository, never()).deleteById(anyLong());
    }
}
