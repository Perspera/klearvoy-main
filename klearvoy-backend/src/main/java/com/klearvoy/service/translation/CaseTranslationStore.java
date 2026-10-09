package com.klearvoy.service.translation;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.CaseTranslationRequest;
import com.klearvoy.dto.response.CaseTranslationResponse;
import com.klearvoy.entity.CaseEntity;
import com.klearvoy.entity.CaseTranslation;
import com.klearvoy.repository.CaseRepository;
import com.klearvoy.repository.CaseTranslationRepository;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * {@link TranslationStore} 的案例实现。
 *
 * <p>与新闻同形但字段名不同：必填 {@code title}，可选只有一个 {@code description}
 * （新闻是 {@code summary} + {@code content} 两个）。
 */
@Component
public class CaseTranslationStore implements TranslationStore<CaseEntity, CaseTranslation, CaseTranslationRequest, CaseTranslationResponse> {

    private final CaseRepository repository;
    private final CaseTranslationRepository translationRepository;

    public CaseTranslationStore(CaseRepository repository,
                                CaseTranslationRepository translationRepository) {
        this.repository = repository;
        this.translationRepository = translationRepository;
    }

    @Override
    public Optional<CaseEntity> findOwner(Long ownerId) {
        return repository.findById(ownerId);
    }

    @Override
    public Long ownerIdOf(CaseEntity owner) {
        return owner.getId();
    }

    @Override
    public CaseTranslation newRow(CaseEntity owner, String lang) {
        CaseTranslation row = new CaseTranslation();
        row.setCaseEntity(owner);
        row.setLang(lang);
        return row;
    }

    @Override
    public List<CaseTranslation> findAllByOwner(Long ownerId) {
        return translationRepository.findByCaseId(ownerId);
    }

    @Override
    public List<CaseTranslation> findAllByOwnerIn(Collection<Long> ownerIds) {
        return translationRepository.findByCaseIdIn(ownerIds);
    }

    @Override
    public Long ownerIdOfRow(CaseTranslation row) {
        return row.getCaseEntity().getId();
    }

    @Override
    public String langOf(CaseTranslation row) {
        return row.getLang();
    }

    @Override
    public ReviewStatus statusOf(CaseTranslation row) {
        return row.getReviewStatus();
    }

    @Override
    public void setStatus(CaseTranslation row, ReviewStatus status) {
        row.setReviewStatus(status);
    }

    @Override
    public Map<String, String> fieldsOf(CaseTranslation row) {
        Map<String, String> fields = new LinkedHashMap<>();
        if (row.getTitle() != null) {
            fields.put("title", row.getTitle());
        }
        if (row.getDescription() != null) {
            fields.put("description", row.getDescription());
        }
        return fields;
    }

    @Override
    public String requiredTextOf(CaseTranslation row) {
        return row.getTitle();
    }

    @Override
    public String requiredTextOfRequest(CaseTranslationRequest request) {
        return request == null || request.getTitle() == null ? "" : request.getTitle().trim();
    }

    @Override
    public void applyOptionalFields(CaseTranslation row, CaseTranslationRequest request) {
        row.setDescription(request == null ? null : request.getDescription());
    }

    @Override
    public void setRequiredText(CaseTranslation row, String text) {
        row.setTitle(text);
    }

    @Override
    public void applyFields(CaseTranslation row, Map<String, String> fields) {
        row.setTitle(fields.get(FIELD_TITLE));
        row.setDescription(fields.get(FIELD_DESCRIPTION));
    }

    @Override
    public CaseTranslationResponse toResponse(CaseTranslation row) {
        return CaseTranslationResponse.fromEntity(row);
    }

    @Override
    public String requiredTextOfResponse(CaseTranslationResponse response) {
        return response == null ? null : response.getTitle();
    }

    @Override
    public void save(CaseTranslation row) {
        translationRepository.save(row);
    }

    @Override
    public void delete(CaseTranslation row) {
        translationRepository.delete(row);
    }
}
