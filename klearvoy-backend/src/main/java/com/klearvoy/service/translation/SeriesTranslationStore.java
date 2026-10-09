package com.klearvoy.service.translation;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.SeriesTranslationRequest;
import com.klearvoy.dto.response.SeriesTranslationResponse;
import com.klearvoy.entity.Series;
import com.klearvoy.entity.SeriesTranslation;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.SeriesTranslationRepository;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * {@link TranslationStore} 的系列实现。
 *
 * <p>与产品同形：{@code name}(必填, **≤100**——系列的 DDL 上限比产品紧) + {@code description}。
 * 长度上限不在本类表达，而由 {@code TranslationEntityType} 这个唯一来源管（机翻侧）。
 */
@Component
public class SeriesTranslationStore implements TranslationStore<Series, SeriesTranslation, SeriesTranslationRequest, SeriesTranslationResponse> {

    private final SeriesRepository repository;
    private final SeriesTranslationRepository translationRepository;

    public SeriesTranslationStore(SeriesRepository repository,
                                  SeriesTranslationRepository translationRepository) {
        this.repository = repository;
        this.translationRepository = translationRepository;
    }

    @Override
    public Optional<Series> findOwner(Long ownerId) {
        return repository.findById(ownerId);
    }

    @Override
    public Long ownerIdOf(Series owner) {
        return owner.getId();
    }

    @Override
    public SeriesTranslation newRow(Series owner, String lang) {
        SeriesTranslation row = new SeriesTranslation();
        row.setSeries(owner);
        row.setLang(lang);
        return row;
    }

    @Override
    public List<SeriesTranslation> findAllByOwner(Long ownerId) {
        return translationRepository.findBySeriesId(ownerId);
    }

    @Override
    public List<SeriesTranslation> findAllByOwnerIn(Collection<Long> ownerIds) {
        return translationRepository.findBySeriesIdIn(ownerIds);
    }

    @Override
    public Long ownerIdOfRow(SeriesTranslation row) {
        return row.getSeries().getId();
    }

    @Override
    public String langOf(SeriesTranslation row) {
        return row.getLang();
    }

    @Override
    public ReviewStatus statusOf(SeriesTranslation row) {
        return row.getReviewStatus();
    }

    @Override
    public void setStatus(SeriesTranslation row, ReviewStatus status) {
        row.setReviewStatus(status);
    }

    @Override
    public Map<String, String> fieldsOf(SeriesTranslation row) {
        Map<String, String> fields = new LinkedHashMap<>();
        if (row.getName() != null) {
            fields.put("name", row.getName());
        }
        if (row.getDescription() != null) {
            fields.put("description", row.getDescription());
        }
        return fields;
    }

    @Override
    public String requiredTextOf(SeriesTranslation row) {
        return row.getName();
    }

    @Override
    public String requiredTextOfRequest(SeriesTranslationRequest request) {
        return request == null || request.getName() == null ? "" : request.getName().trim();
    }

    @Override
    public void applyOptionalFields(SeriesTranslation row, SeriesTranslationRequest request) {
        row.setDescription(request == null ? null : request.getDescription());
    }

    @Override
    public void setRequiredText(SeriesTranslation row, String text) {
        row.setName(text);
    }

    @Override
    public void applyFields(SeriesTranslation row, Map<String, String> fields) {
        row.setName(fields.get(FIELD_NAME));
        row.setDescription(fields.get(FIELD_DESCRIPTION));
    }

    @Override
    public SeriesTranslationResponse toResponse(SeriesTranslation row) {
        return SeriesTranslationResponse.fromEntity(row);
    }

    @Override
    public String requiredTextOfResponse(SeriesTranslationResponse response) {
        return response == null ? null : response.getName();
    }

    @Override
    public void save(SeriesTranslation row) {
        translationRepository.save(row);
    }

    @Override
    public void delete(SeriesTranslation row) {
        translationRepository.delete(row);
    }
}
