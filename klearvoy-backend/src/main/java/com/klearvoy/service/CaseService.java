package com.klearvoy.service;

import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.VersionGuard;
import com.klearvoy.dto.request.CaseRequest;
import com.klearvoy.dto.response.CaseResponse;
import com.klearvoy.entity.CaseEntity;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.CaseRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.stream.Collectors;

@Service
public class CaseService {

    private final CaseRepository repository;
    private final OperationLogService logService;

    public CaseService(CaseRepository repository, OperationLogService logService) {
        this.repository = repository;
        this.logService = logService;
    }

    public List<CaseResponse> getPublished() {
        return repository.findByStatusOrderBySortOrderAscCreatedAtDesc("PUBLISHED")
                .stream().map(CaseResponse::fromEntity).collect(Collectors.toList());
    }

    /**
     * 前台单条读取（OP-09）：只认已发布。草稿与不存在的 id 都抛
     * {@link ResourceNotFoundException}（→ 404），理由同 {@code NewsService#getPublishedById}。
     */
    public CaseResponse getPublishedById(Long id) {
        return repository.findByIdAndStatus(id, "PUBLISHED")
                .map(CaseResponse::fromEntity)
                .orElseThrow(() -> new ResourceNotFoundException("案例", "id", id));
    }

    public Page<CaseResponse> getAll(int page, int size) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), Sort.by("createdAt").descending()) /* OP-44 */;
        return repository.findAll(pageable).map(CaseResponse::fromEntity);
    }

    public CaseResponse getById(Long id) {
        CaseEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("案例", "id", id));
        return CaseResponse.fromEntity(entity);
    }

    @Transactional
    public CaseResponse create(CaseRequest request) {
        CaseEntity entity = new CaseEntity();
        entity.setTitle(request.getTitle());
        entity.setTitleEn(request.getTitleEn());
        entity.setDescription(request.getDescription());
        entity.setDescriptionEn(request.getDescriptionEn());
        entity.setSector(request.getSector());
        entity.setImage(request.getImage());
        entity.setStatus(request.getStatus() != null ? request.getStatus() : "PUBLISHED");
        entity.setSortOrder(request.getSortOrder() != null ? request.getSortOrder() : 0);
        CaseEntity saved = repository.save(entity);
        logService.log("CREATE", "CASE", saved.getId(), saved.getTitle(), "创建案例：" + saved.getTitle());
        return CaseResponse.fromEntity(saved);
    }

    @Transactional
    public CaseResponse update(Long id, CaseRequest request) {
        CaseEntity entity = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("案例", "id", id));
        // OP-49 遗留：先比对版本再改字段，否则后提交者会静默覆盖前者的全部改动。
        VersionGuard.requireMatch(request.getVersion(), entity.getVersion());
        if (request.getTitle() != null) entity.setTitle(request.getTitle());
        if (request.getTitleEn() != null) entity.setTitleEn(request.getTitleEn());
        if (request.getDescription() != null) entity.setDescription(request.getDescription());
        if (request.getDescriptionEn() != null) entity.setDescriptionEn(request.getDescriptionEn());
        if (request.getSector() != null) entity.setSector(request.getSector());
        if (request.getImage() != null) entity.setImage(request.getImage());
        if (request.getStatus() != null) entity.setStatus(request.getStatus());
        if (request.getSortOrder() != null) entity.setSortOrder(request.getSortOrder());
        CaseEntity saved = repository.save(entity);
        logService.log("UPDATE", "CASE", saved.getId(), saved.getTitle(), "更新案例：" + saved.getTitle());
        return CaseResponse.fromEntity(saved);
    }

    @Transactional
    public void delete(Long id) {
        if (!repository.existsById(id)) {
            throw new ResourceNotFoundException("案例", "id", id);
        }
        repository.deleteById(id);
        logService.log("DELETE", "CASE", id, null, "删除案例 (ID: " + id + ")");
    }
}
