package com.klearvoy.service;

import com.klearvoy.dto.request.NewsRequest;
import com.klearvoy.dto.response.NewsResponse;
import com.klearvoy.entity.NewsEntity;
import com.klearvoy.exception.OptimisticLockConflictException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.NewsRepository;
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

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/**
 * 新闻服务的默认值与排序口径。
 *
 * <p>守两类容易静默出错的事：
 * <ol>
 *   <li><b>排序口径</b>：前台列表展示的是 {@code publishedAt}，排序必须按它走。
 *       一旦退回按 {@code createdAt} 排，"先建草稿、后发布"的文章就会排到与显示日期
 *       自相矛盾的位置——页面上看不出报错，只是顺序悄悄错了。</li>
 *   <li><b>发布时间的落点</b>：草稿不该有 publishedAt；已发布的记录再次保存也不该被刷新，
 *       否则每次编辑都会把文章顶到列表最前。</li>
 * </ol>
 */
@ExtendWith(MockitoExtension.class)
class NewsServiceTest {

    @Mock
    private NewsRepository repository;

    @Mock
    private OperationLogService logService;

    @InjectMocks
    private NewsService service;

    private static NewsEntity news(Long id, String title, String status, LocalDateTime publishedAt) {
        NewsEntity e = new NewsEntity();
        e.setId(id);
        e.setTitle(title);
        e.setStatus(status);
        e.setPublishedAt(publishedAt);
        e.setFeatured(false);
        e.setSortOrder(0);
        // 乐观锁（OP-49）：已落库的实体版本号非 null，测试实体要如实建模
        e.setVersion(0L);
        return e;
    }

    private static NewsRequest request(String title, String status) {
        NewsRequest r = new NewsRequest();
        r.setTitle(title);
        r.setStatus(status);
        r.setVersion(0L);
        return r;
    }

    // ==================== 排序口径（OP-14） ====================

    @Test
    @DisplayName("前台列表按 publishedAt 排序，而不是 createdAt")
    void getPublishedUsesPublishedAtOrdering() {
        LocalDateTime published = LocalDateTime.of(2026, 9, 1, 10, 0);
        when(repository.findByStatusOrderBySortOrderAscPublishedAtDescCreatedAtDesc("PUBLISHED"))
                .thenReturn(List.of(news(1L, "已发布", "PUBLISHED", published)));

        List<NewsResponse> result = service.getPublished();

        assertEquals(1, result.size());
        assertEquals("已发布", result.get(0).getTitle());
        assertEquals(published, result.get(0).getPublishedAt());
        // 守死口径：只允许走含 publishedAt 的派生查询。
        // 旧的 createdAt 版派生方法已从 NewsRepository 删除，因此"退回旧口径"不再是运行期
        // 可以悄悄发生的事——它直接编译不过。这里只需正向确认走的是新方法。
        verify(repository).findByStatusOrderBySortOrderAscPublishedAtDescCreatedAtDesc("PUBLISHED");
    }

    @Test
    @DisplayName("前台列表只取 PUBLISHED 状态")
    void getPublishedFiltersOnPublishedStatus() {
        when(repository.findByStatusOrderBySortOrderAscPublishedAtDescCreatedAtDesc(eq("PUBLISHED")))
                .thenReturn(List.of());

        assertTrue(service.getPublished().isEmpty());
        verify(repository).findByStatusOrderBySortOrderAscPublishedAtDescCreatedAtDesc("PUBLISHED");
    }

    // ==================== 前台单条（OP-09） ====================

    @Test
    @DisplayName("前台单条：已发布 → 返回，且状态是**查询条件**而不是取回来再判")
    void getPublishedByIdReturnsPublishedItem() {
        LocalDateTime published = LocalDateTime.of(2026, 9, 1, 10, 0);
        when(repository.findByIdAndStatus(7L, "PUBLISHED"))
                .thenReturn(Optional.of(news(7L, "已发布", "PUBLISHED", published)));

        NewsResponse resp = service.getPublishedById(7L);

        assertEquals("已发布", resp.getTitle());
        assertEquals(published, resp.getPublishedAt());
        // 守死口径：状态必须随 id 一起下推到查询。
        // 若有人改成 `findById` + service 里再判一次，"忘了判"就重新变成运行期可以悄悄发生的事；
        // `never()` 那条断言让这种改法直接红——因为 findById 是管理端 getById 的路径，前台不该走。
        verify(repository).findByIdAndStatus(7L, "PUBLISHED");
        verify(repository, never()).findById(anyLong());
    }

    @Test
    @DisplayName("前台单条：草稿 id → 404，且异常信息不泄漏「这条是草稿」")
    void getPublishedByIdHidesDraft() {
        // 仓储因 status 不匹配返回空。草稿与不存在在这里**故意不可区分**：
        // 一旦能区分，接口就等于在回答"这个 id 存在，只是没发布"，未发布清单可以被枚举出来。
        when(repository.findByIdAndStatus(8L, "PUBLISHED")).thenReturn(Optional.empty());

        ResourceNotFoundException ex = assertThrows(ResourceNotFoundException.class,
                () -> service.getPublishedById(8L));

        assertNotNull(ex.getMessage());
        assertFalse(ex.getMessage().contains("DRAFT"),
                "异常信息不得带出草稿状态：" + ex.getMessage());
        assertFalse(ex.getMessage().contains("草稿"),
                "异常信息不得带出草稿状态：" + ex.getMessage());
    }

    // ==================== 后台分页 ====================

    @Test
    @DisplayName("后台列表按 createdAt 倒序分页（与前台口径不同，这是有意的）")
    void getAllSortsByCreatedAtDescending() {
        NewsEntity entity = news(1L, "稿件", "DRAFT", null);
        when(repository.findAll(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(entity), PageRequest.of(0, 10), 1));

        Page<NewsResponse> page = service.getAll(0, 10);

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

    // ==================== 创建默认值 ====================

    @Test
    @DisplayName("创建时不传状态 → 默认 PUBLISHED，并盖上 publishedAt")
    void createDefaultsToPublishedAndStampsTime() {
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        NewsResponse resp = service.create(request("新稿", null));

        assertEquals("PUBLISHED", resp.getStatus());
        assertNotNull(resp.getPublishedAt(), "发布即应盖上 publishedAt，否则前台排序会掉到末尾");
        assertEquals(Boolean.FALSE, resp.getFeatured());
        assertEquals(0, resp.getSortOrder());
        verify(logService).log(eq("CREATE"), eq("NEWS"), any(), eq("新稿"), anyString());
    }

    @Test
    @DisplayName("创建为草稿 → 不盖 publishedAt")
    void createDraftLeavesPublishedAtNull() {
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        NewsResponse resp = service.create(request("草稿", "DRAFT"));

        assertEquals("DRAFT", resp.getStatus());
        assertNull(resp.getPublishedAt(), "草稿不该有发布时间");
    }

    @Test
    @DisplayName("创建时显式给出的 featured / sortOrder 不被默认值覆盖")
    void createKeepsExplicitFlags() {
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        NewsRequest req = request("置顶稿", null);
        req.setFeatured(true);
        req.setSortOrder(5);

        NewsResponse resp = service.create(req);

        assertEquals(Boolean.TRUE, resp.getFeatured());
        assertEquals(5, resp.getSortOrder());
    }

    // ==================== 更新语义 ====================

    @Test
    @DisplayName("更新：字段为 null 时保持原值（部分更新）")
    void updateOnlyTouchesProvidedFields() {
        NewsEntity existing = news(1L, "原标题", "PUBLISHED", LocalDateTime.of(2026, 1, 1, 0, 0));
        existing.setSummary("原摘要");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        NewsRequest req = new NewsRequest();
        req.setTitle("新标题"); // 其余字段为 null
        req.setVersion(0L);

        NewsResponse resp = service.update(1L, req);

        assertEquals("新标题", resp.getTitle());
        assertEquals("原摘要", resp.getSummary(), "未提供的字段不应被清空");
    }

    @Test
    @DisplayName("更新：草稿转为 PUBLISHED 时补上 publishedAt")
    void updateStampsPublishedAtOnFirstPublish() {
        NewsEntity existing = news(1L, "待发布", "DRAFT", null);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        NewsResponse resp = service.update(1L, request("待发布", "PUBLISHED"));

        assertEquals("PUBLISHED", resp.getStatus());
        assertNotNull(resp.getPublishedAt());
    }

    @Test
    @DisplayName("更新：已发布的记录再次保存不刷新 publishedAt（否则每次编辑都会顶到最前）")
    void updateKeepsOriginalPublishedAt() {
        LocalDateTime original = LocalDateTime.of(2026, 1, 1, 0, 0);
        NewsEntity existing = news(1L, "已发布", "PUBLISHED", original);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        NewsResponse resp = service.update(1L, request("改个标题", "PUBLISHED"));

        assertEquals(original, resp.getPublishedAt(), "publishedAt 是首次发布时间，不应被后续编辑刷新");
    }

    @Test
    @DisplayName("更新不存在的 id → ResourceNotFoundException，且不落库")
    void updateMissingThrows() {
        when(repository.findById(404L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> service.update(404L, request("x", null)));
        verify(repository, never()).save(any(NewsEntity.class));
    }

    // ==================== 乐观锁（OP-49） ====================

    @Test
    @DisplayName("乐观锁：提交的版本落后于库中版本 → 409 冲突，且不落库（防后提交者覆盖前者）")
    void updateStaleVersionConflicts() {
        NewsEntity existing = news(1L, "原标题", "PUBLISHED", null);
        existing.setVersion(3L); // 期间已被他人改过两次
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        NewsRequest req = request("我的改动", "PUBLISHED");
        req.setVersion(1L); // 我读到的是旧版本

        assertThrows(OptimisticLockConflictException.class, () -> service.update(1L, req));
        verify(repository, never()).save(any(NewsEntity.class));
        assertEquals("原标题", existing.getTitle(), "冲突时不得改动实体");
    }

    @Test
    @DisplayName("乐观锁：未回传版本号 → 拒绝（可选会让并发保护静默失效）")
    void updateWithoutVersionRejected() {
        NewsEntity existing = news(1L, "原标题", "PUBLISHED", null);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        NewsRequest req = request("我的改动", "PUBLISHED");
        req.setVersion(null);

        assertThrows(OptimisticLockConflictException.class, () -> service.update(1L, req));
        verify(repository, never()).save(any(NewsEntity.class));
    }

    // ==================== 删除 ====================

    @Test
    @DisplayName("删除成功：先 existsById 再 deleteById，并记日志")
    void deleteSuccess() {
        when(repository.existsById(1L)).thenReturn(true);

        assertDoesNotThrow(() -> service.delete(1L));

        verify(repository).deleteById(1L);
        verify(logService).log(eq("DELETE"), eq("NEWS"), eq(1L), isNull(), anyString());
    }

    @Test
    @DisplayName("删除不存在的 id → 抛异常且不调用 deleteById")
    void deleteMissingThrows() {
        when(repository.existsById(404L)).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () -> service.delete(404L));
        verify(repository, never()).deleteById(anyLong());
    }
}
