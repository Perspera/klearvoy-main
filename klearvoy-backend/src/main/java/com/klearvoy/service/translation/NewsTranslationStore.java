package com.klearvoy.service.translation;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.NewsTranslationRequest;
import com.klearvoy.dto.response.NewsTranslationResponse;
import com.klearvoy.entity.NewsEntity;
import com.klearvoy.entity.NewsTranslation;
import com.klearvoy.repository.NewsRepository;
import com.klearvoy.repository.NewsTranslationRepository;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * {@link TranslationStore} 的新闻实现。
 *
 * <p>与其它三个的差别：必填字段叫 {@code title}（不是 {@code name}），且有**两个**可选字段
 * （{@code summary} + {@code content}，都是 TEXT）。这正是把重复抽出来之后剩下的全部差异。
 */
@Component
public class NewsTranslationStore implements TranslationStore<NewsEntity, NewsTranslation, NewsTranslationRequest, NewsTranslationResponse> {

    private final NewsRepository repository;
    private final NewsTranslationRepository translationRepository;

    public NewsTranslationStore(NewsRepository repository,
                                NewsTranslationRepository translationRepository) {
        this.repository = repository;
        this.translationRepository = translationRepository;
    }

    @Override
    public Optional<NewsEntity> findOwner(Long ownerId) {
        return repository.findById(ownerId);
    }

    @Override
    public Long ownerIdOf(NewsEntity owner) {
        return owner.getId();
    }

    @Override
    public NewsTranslation newRow(NewsEntity owner, String lang) {
        NewsTranslation row = new NewsTranslation();
        row.setNews(owner);
        row.setLang(lang);
        return row;
    }

    @Override
    public List<NewsTranslation> findAllByOwner(Long ownerId) {
        return translationRepository.findByNewsId(ownerId);
    }

    @Override
    public List<NewsTranslation> findAllByOwnerIn(Collection<Long> ownerIds) {
        return translationRepository.findByNewsIdIn(ownerIds);
    }

    @Override
    public Long ownerIdOfRow(NewsTranslation row) {
        return row.getNews().getId();
    }

    @Override
    public String langOf(NewsTranslation row) {
        return row.getLang();
    }

    @Override
    public ReviewStatus statusOf(NewsTranslation row) {
        return row.getReviewStatus();
    }

    @Override
    public void setStatus(NewsTranslation row, ReviewStatus status) {
        row.setReviewStatus(status);
    }

    @Override
    public Map<String, String> fieldsOf(NewsTranslation row) {
        Map<String, String> fields = new LinkedHashMap<>();
        if (row.getTitle() != null) {
            fields.put("title", row.getTitle());
        }
        if (row.getSummary() != null) {
            fields.put("summary", row.getSummary());
        }
        if (row.getContent() != null) {
            fields.put("content", row.getContent());
        }
        return fields;
    }

    @Override
    public String requiredTextOf(NewsTranslation row) {
        return row.getTitle();
    }

    @Override
    public String requiredTextOfRequest(NewsTranslationRequest request) {
        return request == null || request.getTitle() == null ? "" : request.getTitle().trim();
    }

    @Override
    public void applyOptionalFields(NewsTranslation row, NewsTranslationRequest request) {
        row.setSummary(request == null ? null : request.getSummary());
        row.setContent(request == null ? null : request.getContent());
    }

    @Override
    public void setRequiredText(NewsTranslation row, String text) {
        row.setTitle(text);
    }

    @Override
    public void applyFields(NewsTranslation row, Map<String, String> fields) {
        row.setTitle(fields.get(FIELD_TITLE));
        row.setSummary(fields.get(FIELD_SUMMARY));
        row.setContent(fields.get(FIELD_CONTENT));
    }

    @Override
    public NewsTranslationResponse toResponse(NewsTranslation row) {
        return NewsTranslationResponse.fromEntity(row);
    }

    @Override
    public String requiredTextOfResponse(NewsTranslationResponse response) {
        return response == null ? null : response.getTitle();
    }

    @Override
    public void save(NewsTranslation row) {
        translationRepository.save(row);
    }

    @Override
    public void delete(NewsTranslation row) {
        translationRepository.delete(row);
    }
}
