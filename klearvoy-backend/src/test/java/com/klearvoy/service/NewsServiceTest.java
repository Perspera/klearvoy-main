package com.klearvoy.service;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.NewsRequest;
import com.klearvoy.dto.request.NewsTranslationRequest;
import com.klearvoy.dto.response.NewsResponse;
import com.klearvoy.entity.NewsEntity;
import com.klearvoy.entity.NewsTranslation;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.OptimisticLockConflictException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.NewsRepository;
import com.klearvoy.repository.NewsTranslationRepository;
import com.klearvoy.service.translation.NewsTranslationStore;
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

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * 新闻服务（多语言改造后）：排序口径 / 发布状态 / 译文 upsert / 乐观锁 / 删除。
 *
 * <p>可译内容已迁到 {@code news_translations}，故"标题"断言改为读 {@code translations.zh.title}；
 * 排序口径（publishedAt）与发布状态（PUBLISHED）这两条不变量不变。
 */
@ExtendWith(MockitoExtension.class)
class NewsServiceTest {

    @Mock
    private NewsRepository repository;

    @Mock
    private NewsTranslationRepository translationRepository;

    @Mock
    private OperationLogService logService;

    /**
     * 手工构造优于 {@code @InjectMocks}：翻译行存取器由 mock 仓储现场组装，
     * 字段注入看不见它，会让服务里那根依赖恒为 null。
     */
    private NewsService service;

    @BeforeEach
    void setUpService() {
        service = new NewsService(repository, translationRepository,
                new NewsTranslationStore(repository, translationRepository), logService);
    }

    private static NewsEntity news(Long id, String status, LocalDateTime publishedAt) {
        NewsEntity e = new NewsEntity();
        e.setId(id);
        e.setStatus(status);
        e.setPublishedAt(publishedAt);
        e.setFeatured(false);
        e.setSortOrder(0);
        // 乐观锁（OP-49）：已落库的实体版本号非 null，测试实体要如实建模
        e.setVersion(0L);
        return e;
    }

    private static NewsTranslation translation(Long newsId, String lang, String title,
                                               String summary, String content, ReviewStatus status) {
        NewsTranslation t = new NewsTranslation();
        if (newsId != null) {
            NewsEntity owner = new NewsEntity();
            owner.setId(newsId);
            t.setNews(owner);
        }
        t.setLang(lang);
        t.setTitle(title);
        t.setSummary(summary);
        t.setContent(content);
        t.setReviewStatus(status);
        return t;
    }

    private static NewsTranslationRequest tr(String title, String summary, String content) {
        return new NewsTranslationRequest(title, summary, content);
    }

    /** 只带 zh 标题的请求（英文可省）。 */
    private static NewsRequest request(String zhTitle, String status) {
        NewsRequest r = new NewsRequest();
        Map<String, NewsTranslationRequest> translations = new LinkedHashMap<>();
        translations.put("zh", tr(zhTitle, null, null));
        r.setTranslations(translations);
        r.setStatus(status);
        r.setVersion(0L);
        return r;
    }

    // ==================== 排序口径（OP-14） ====================

    @Test
    @DisplayName("前台列表按 publishedAt 排序（不是 createdAt），且服务端分页 + id 兜底")
    void getPublishedUsesPublishedAtOrdering() {
        LocalDateTime published = LocalDateTime.of(2026, 9, 1, 10, 0);
        when(repository.findByStatus(eq("PUBLISHED"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(news(1L, "PUBLISHED", published))));
        when(translationRepository.findByNewsIdIn(any()))
                .thenReturn(new ArrayList<>(List.of(translation(1L, "zh", "已发布", null, "正文", ReviewStatus.REVIEWED))));

        Page<NewsResponse> result = service.getPublished(0, 12, null);

        assertEquals(1, result.getContent().size());
        assertEquals("已发布", result.getContent().get(0).getTranslations().get("zh").getTitle());
        assertEquals(published, result.getContent().get(0).getPublishedAt());

        // 排序口径直接断言传给仓储的 Pageable（OP-14 + OP-95）
        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(repository).findByStatus(eq("PUBLISHED"), captor.capture());
        List<Sort.Order> orders = captor.getValue().getSort().toList();
        assertEquals(List.of("sortOrder", "publishedAt", "createdAt", "id"),
                orders.stream().map(Sort.Order::getProperty).toList(),
                "必须是 sortOrder → publishedAt → createdAt，再加 id 兜底；实际 " + orders);
        assertEquals(Sort.Direction.DESC, orders.get(1).getDirection(),
                "publishedAt 必须倒序（页面展示的就是它），实际 " + orders);
        assertEquals(Sort.Direction.DESC, orders.get(3).getDirection(),
                "兜底键方向随最后一个业务键，实际 " + orders);
    }

    @Test
    @DisplayName("分类筛选**下推到查询**：有值走 AndCategory，空白走不带筛选的那个")
    void getPublishedPushesCategoryFilterDown() {
        when(repository.findByStatusAndCategory(eq("PUBLISHED"), eq("company"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));
        when(repository.findByStatus(eq("PUBLISHED"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));

        service.getPublished(0, 12, "company");
        verify(repository).findByStatusAndCategory(eq("PUBLISHED"), eq("company"), any(Pageable.class));
        verify(repository, never()).findByStatus(anyString(), any(Pageable.class));

        service.getPublished(0, 12, "  ");
        verify(repository).findByStatus(eq("PUBLISHED"), any(Pageable.class));
    }

    // ==================== 前台单条（OP-09） ====================

    @Test
    @DisplayName("前台单条：已发布 → 返回，且状态是**查询条件**而不是取回来再判")
    void getPublishedByIdReturnsPublishedItem() {
        LocalDateTime published = LocalDateTime.of(2026, 9, 1, 10, 0);
        when(repository.findByIdAndStatus(7L, "PUBLISHED"))
                .thenReturn(Optional.of(news(7L, "PUBLISHED", published)));
        when(translationRepository.findByNewsIdIn(any()))
                .thenReturn(new ArrayList<>(List.of(translation(7L, "zh", "已发布", null, "正文", ReviewStatus.REVIEWED))));

        NewsResponse resp = service.getPublishedById(7L);

        assertEquals("已发布", resp.getTranslations().get("zh").getTitle());
        assertEquals(published, resp.getPublishedAt());
        // 守死口径：状态必须随 id 一起下推到查询。若有人改成 findById + service 里再判一次，
        // "忘了判"就重新变成运行期可以悄悄发生的事；never() 那条让这种改法直接红。
        verify(repository).findByIdAndStatus(7L, "PUBLISHED");
        verify(repository, never()).findById(anyLong());
    }

    @Test
    @DisplayName("前台单条：草稿 id → 404，且异常信息不泄漏「这条是草稿」")
    void getPublishedByIdHidesDraft() {
        when(repository.findByIdAndStatus(8L, "PUBLISHED")).thenReturn(Optional.empty());

        ResourceNotFoundException ex = assertThrows(ResourceNotFoundException.class,
                () -> service.getPublishedById(8L));

        assertNotNull(ex.getMessage());
        assertFalse(ex.getMessage().contains("DRAFT"), "异常信息不得带出草稿状态：" + ex.getMessage());
        assertFalse(ex.getMessage().contains("草稿"), "异常信息不得带出草稿状态：" + ex.getMessage());
    }

    // ==================== 后台分页 ====================

    @Test
    @DisplayName("后台列表按 createdAt 倒序分页，且排除已软删除（不走 findAll）")
    void getAllSortsByCreatedAtDescendingAndSkipsSoftDeleted() {
        NewsEntity entity = news(1L, "DRAFT", null);
        when(repository.findAllByDeletedAtIsNull(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(entity), PageRequest.of(0, 10), 1));
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

        Page<NewsResponse> page = service.getAll(0, 10);

        assertEquals(1, page.getTotalElements());
        // 管理端主列表必须走已写好的 deletedAt IS NULL 查询。JpaRepository#findAll
        // 不带这个条件，软删行会回到后台新闻列表。
        verify(repository).findAllByDeletedAtIsNull(argThat((Pageable p) ->
                p.getSort().getOrderFor("createdAt") != null
                        && p.getSort().getOrderFor("createdAt").isDescending()));
        verify(repository, never()).findAll(any(Pageable.class));
    }

    @Test
    @DisplayName("标题搜索走已校对 EXISTS 查询；超长 200 拒绝（KV-17）")
    void getAllSearchUsesReviewedTitleQuery() {
        NewsEntity entity = news(1L, "DRAFT", null);
        when(repository.searchByReviewedTitle(eq("铰链"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(entity), PageRequest.of(0, 10), 1));
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

        Page<NewsResponse> page = service.getAll(0, 10, "铰链");

        assertEquals(1, page.getTotalElements());
        verify(repository).searchByReviewedTitle(eq("铰链"), any(Pageable.class));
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

    // ==================== 创建默认值 ====================

    @Test
    @DisplayName("创建时不传状态 → 默认 PUBLISHED，并盖上 publishedAt；zh 标题写入 reviewed")
    void createDefaultsToPublishedAndStampsTime() {
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> {
            NewsEntity e = inv.getArgument(0);
            e.setId(1L);
            return e;
        });
        when(translationRepository.findByNewsId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByNewsIdIn(any()))
                .thenReturn(new ArrayList<>(List.of(translation(1L, "zh", "新稿", null, null, ReviewStatus.REVIEWED))));

        NewsResponse resp = service.create(request("新稿", null));

        assertEquals("PUBLISHED", resp.getStatus());
        assertNotNull(resp.getPublishedAt(), "发布即应盖上 publishedAt，否则前台排序会掉到末尾");
        assertEquals(Boolean.FALSE, resp.getFeatured());
        assertEquals(0, resp.getSortOrder());
        verify(logService).logAfterCommit(eq("CREATE"), eq("NEWS"), any(), eq("新稿"), anyString());
    }

    @Test
    @DisplayName("创建为草稿 → 不盖 publishedAt")
    void createDraftLeavesPublishedAtNull() {
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> {
            NewsEntity e = inv.getArgument(0);
            e.setId(1L);
            return e;
        });
        when(translationRepository.findByNewsId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

        NewsResponse resp = service.create(request("草稿", "DRAFT"));

        assertEquals("DRAFT", resp.getStatus());
        assertNull(resp.getPublishedAt(), "草稿不该有发布时间");
    }

    @Test
    @DisplayName("创建时显式给出的 featured / sortOrder 不被默认值覆盖")
    void createKeepsExplicitFlags() {
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> {
            NewsEntity e = inv.getArgument(0);
            e.setId(1L);
            return e;
        });
        when(translationRepository.findByNewsId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

        NewsRequest req = request("置顶稿", null);
        req.setFeatured(true);
        req.setSortOrder(5);

        NewsResponse resp = service.create(req);

        assertEquals(Boolean.TRUE, resp.getFeatured());
        assertEquals(5, resp.getSortOrder());
    }

    @Test
    @DisplayName("创建：缺 zh 标题 → 400，且不落库（延续旧 title 的 @NotBlank 不变量）")
    void createRequiresZhTitle() {
        NewsRequest req = new NewsRequest();
        req.setTranslations(Map.of("en", tr("English title", null, null))); // 只有 en

        assertThrows(BusinessException.class, () -> service.create(req));
        verify(repository, never()).save(any(NewsEntity.class));
    }

    @Test
    @DisplayName("封面与产品图同一口径：外链和其它前缀拒绝且不落库；本桶产品前缀与空白接受")
    void createImageUsesProductPrefixRule() {
        ReflectionTestUtils.setField(service, "ossBucketName", "klearvoy");
        ReflectionTestUtils.setField(service, "ossEndpoint", "oss-cn-guangzhou.aliyuncs.com");

        NewsRequest foreign = request("外链", null);
        foreign.setImage("https://evil.example/a.jpg");
        BusinessException ex = assertThrows(BusinessException.class, () -> service.create(foreign));
        assertEquals(PublicProductImageRef.REJECT_MESSAGE, ex.getMessage());

        NewsRequest video = request("视频", null);
        video.setImage("videos/products/a.mp4");
        assertThrows(BusinessException.class, () -> service.create(video));
        verify(repository, never()).save(any(NewsEntity.class));

        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> {
            NewsEntity e = inv.getArgument(0);
            e.setId(1L);
            return e;
        });
        when(translationRepository.findByNewsId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

        String cover = "https://klearvoy.oss-cn-guangzhou.aliyuncs.com/images/products/cover.jpg";
        NewsRequest ok = request("本桶", "DRAFT");
        ok.setImage(cover);
        assertEquals(cover, service.create(ok).getImage());

        NewsRequest blank = request("无封面", "DRAFT");
        blank.setImage("  ");
        assertEquals("  ", service.create(blank).getImage());
    }

    @Test
    @DisplayName("创建：非白名单语言码 → 400（避免写入永远读不到的死数据）")
    void createRejectsUnsupportedLang() {
        NewsRequest req = new NewsRequest();
        Map<String, NewsTranslationRequest> translations = new LinkedHashMap<>();
        translations.put("zh", tr("中文标题", null, null));
        translations.put("de", tr("Deutsch", null, null)); // 非白名单
        req.setTranslations(translations);

        assertThrows(BusinessException.class, () -> service.create(req));
    }

    @Test
    @DisplayName("创建：zh 译文写成 reviewed（人工内容）")
    void createWritesReviewedZhRow() {
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> {
            NewsEntity e = inv.getArgument(0);
            e.setId(1L);
            return e;
        });
        when(translationRepository.findByNewsId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

        service.create(request("工厂通过 ISO 复审", null));

        ArgumentCaptor<NewsTranslation> captor = ArgumentCaptor.forClass(NewsTranslation.class);
        verify(translationRepository).save(captor.capture());
        assertEquals("zh", captor.getValue().getLang());
        assertEquals("工厂通过 ISO 复审", captor.getValue().getTitle());
        assertEquals(ReviewStatus.REVIEWED, captor.getValue().getReviewStatus());
    }

    // ==================== 更新语义 ====================

    @Test
    @DisplayName("更新：未提供的非译字段保持原值（部分更新）")
    void updateOnlyTouchesProvidedFields() {
        NewsEntity existing = news(1L, "PUBLISHED", LocalDateTime.of(2026, 1, 1, 0, 0));
        existing.setCategory("company");
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        NewsTranslation existingZh = translation(1L, "zh", "原标题", null, null, ReviewStatus.REVIEWED);
        when(translationRepository.findByNewsId(1L)).thenReturn(new ArrayList<>(List.of(existingZh)));
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

        NewsRequest req = new NewsRequest();
        req.setTranslations(Map.of("zh", tr("新标题", null, null)));
        req.setVersion(0L);

        NewsResponse resp = service.update(1L, req);

        assertEquals("新标题", existingZh.getTitle(), "zh 译文被就地更新");
        assertEquals("company", resp.getCategory(), "未提供的非译字段不应被清空");
    }

    @Test
    @DisplayName("更新：译文 upsert —— 已存在行就地更新并保持校对状态")
    void updateUpsertsTranslationKeepingReviewStatus() {
        NewsEntity existing = news(1L, "PUBLISHED", null);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        NewsTranslation zhRow = translation(1L, "zh", "旧标题", "旧摘要", null, ReviewStatus.REVIEWED);
        when(translationRepository.findByNewsId(1L)).thenReturn(new ArrayList<>(List.of(zhRow)));
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

        NewsRequest req = new NewsRequest();
        req.setTranslations(Map.of("zh", tr("新标题", "新摘要", "新正文")));
        req.setVersion(0L);

        service.update(1L, req);

        assertEquals("新标题", zhRow.getTitle());
        assertEquals("新摘要", zhRow.getSummary());
        assertEquals("新正文", zhRow.getContent());
        assertEquals(ReviewStatus.REVIEWED, zhRow.getReviewStatus(), "编辑内容不应改已校对状态");
        verify(translationRepository).save(zhRow);
    }

    @Test
    @DisplayName("更新：某语言标题为空 → 删除该语言行（清空只能是删行）")
    void updateBlankTitleDeletesRow() {
        NewsEntity existing = news(1L, "PUBLISHED", null);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> inv.getArgument(0));

        NewsTranslation ruRow = translation(1L, "ru", "Русский", null, null, ReviewStatus.DRAFT);
        when(translationRepository.findByNewsId(1L)).thenReturn(new ArrayList<>(List.of(ruRow)));
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

        NewsRequest req = new NewsRequest();
        req.setTranslations(Map.of("ru", tr("", null, null))); // 标题为空 = 删除
        req.setVersion(0L);

        service.update(1L, req);

        verify(translationRepository).delete(ruRow);
        verify(translationRepository, never()).save(any(NewsTranslation.class));
    }

    @Test
    @DisplayName("更新：zh 标题为空 → 400（zh 不可清空）")
    void updateBlankZhRejected() {
        NewsEntity existing = news(1L, "PUBLISHED", null);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        NewsRequest req = new NewsRequest();
        req.setTranslations(Map.of("zh", tr("", null, null)));
        req.setVersion(0L);

        assertThrows(BusinessException.class, () -> service.update(1L, req));
        verify(repository, never()).save(any(NewsEntity.class));
    }

    @Test
    @DisplayName("更新：草稿转为 PUBLISHED 时补上 publishedAt")
    void updateStampsPublishedAtOnFirstPublish() {
        NewsEntity existing = news(1L, "DRAFT", null);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByNewsId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

        NewsResponse resp = service.update(1L, request("待发布", "PUBLISHED"));

        assertEquals("PUBLISHED", resp.getStatus());
        assertNotNull(resp.getPublishedAt());
    }

    @Test
    @DisplayName("更新：已发布的记录再次保存不刷新 publishedAt（否则每次编辑都会顶到最前）")
    void updateKeepsOriginalPublishedAt() {
        LocalDateTime original = LocalDateTime.of(2026, 1, 1, 0, 0);
        NewsEntity existing = news(1L, "PUBLISHED", original);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));
        when(repository.save(any(NewsEntity.class))).thenAnswer(inv -> inv.getArgument(0));
        when(translationRepository.findByNewsId(1L)).thenReturn(new ArrayList<>());
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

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
        NewsEntity existing = news(1L, "PUBLISHED", null);
        existing.setVersion(3L); // 期间已被他人改过两次
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        NewsRequest req = request("我的改动", "PUBLISHED");
        req.setVersion(1L); // 我读到的是旧版本

        assertThrows(OptimisticLockConflictException.class, () -> service.update(1L, req));
        verify(repository, never()).save(any(NewsEntity.class));
    }

    @Test
    @DisplayName("乐观锁：未回传版本号 → 拒绝（可选会让并发保护静默失效）")
    void updateWithoutVersionRejected() {
        NewsEntity existing = news(1L, "PUBLISHED", null);
        when(repository.findById(1L)).thenReturn(Optional.of(existing));

        NewsRequest req = request("我的改动", "PUBLISHED");
        req.setVersion(null);

        assertThrows(OptimisticLockConflictException.class, () -> service.update(1L, req));
        verify(repository, never()).save(any(NewsEntity.class));
    }

    // ==================== 删除 ====================

    @Test
    @DisplayName("删除成功：软删除（写 deletedAt），不删译文行、不删记录、记日志")
    void deleteSuccess() {
        NewsEntity entity = new NewsEntity();
        entity.setId(1L);
        when(repository.findById(1L)).thenReturn(java.util.Optional.of(entity));

        assertDoesNotThrow(() -> service.delete(1L));

        // V22：软删除只写 deleted_at —— 删了译文行，30 天内"恢复"就只剩空壳
        assertNotNull(entity.getDeletedAt(), "软删除必须写 deletedAt");
        verify(translationRepository, never()).deleteByNewsId(anyLong());
        verify(repository, never()).deleteById(anyLong());
        verify(logService).logAfterCommit(eq("DELETE"), eq("NEWS"), eq(1L), isNull(), anyString());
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
        NewsEntity entity = news(1L, "PUBLISHED", null);
        entity.setDeletedAt(LocalDateTime.now());
        when(repository.findById(1L)).thenReturn(Optional.of(entity));

        service.delete(1L);

        verify(logService, never()).logAfterCommit(any(), any(), any(), any(), any());
    }

    // ==================== 已删除 / 恢复 ====================

    @Test
    @DisplayName("已删除列表只含软删行，按 deletedAt 倒序，不走主列表查询")
    void getDeletedListsOnlySoftDeletedNewestFirst() {
        NewsEntity entity = news(1L, "PUBLISHED", LocalDateTime.now());
        entity.setDeletedAt(LocalDateTime.now());
        when(repository.findAllByDeletedAtIsNotNull(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(entity), PageRequest.of(0, 10), 1));
        when(translationRepository.findByNewsIdIn(any())).thenReturn(new ArrayList<>());

        Page<NewsResponse> page = service.getDeleted(0, 10);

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
        NewsEntity entity = news(1L, "PUBLISHED", LocalDateTime.now());
        entity.setDeletedAt(LocalDateTime.now());
        when(repository.findById(1L)).thenReturn(Optional.of(entity));

        service.restore(1L);

        assertNull(entity.getDeletedAt(), "恢复必须把 deletedAt 置空");
        assertEquals("PUBLISHED", entity.getStatus(), "恢复不得改发布状态");
        verify(translationRepository, never()).deleteByNewsId(anyLong());
        verify(repository, never()).deleteById(anyLong());
        verify(logService).logAfterCommit(eq("RESTORE"), eq("NEWS"), eq(1L), isNull(), anyString());
    }

    @Test
    @DisplayName("恢复未删除的记录：幂等，不重复写日志")
    void restoreWhenActiveIsIdempotent() {
        NewsEntity entity = news(1L, "PUBLISHED", LocalDateTime.now());
        when(repository.findById(1L)).thenReturn(Optional.of(entity));

        service.restore(1L);

        assertNull(entity.getDeletedAt());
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
