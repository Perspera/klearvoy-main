package com.klearvoy.service.translation;

import com.klearvoy.common.ReviewStatus;
import com.klearvoy.dto.request.ProductTranslationRequest;
import com.klearvoy.dto.response.ProductTranslationResponse;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.ProductTranslation;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.ProductTranslationRepository;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * {@link TranslationStore} 的产品实现。
 *
 * <p>产品是本仓译文最完整的实体：字段是 {@code name}(必填, ≤200) + {@code description}(可选 TEXT)，
 * 与系列同形；新闻/案例的区别只在字段名与个数，均在本接口的方法里表达。
 *
 * <p>{@code getReferenceById} 只取代理、不查库——写译文行时父实体已在同一事务里，
 * 拿代理挂外键即可，避免多余的一次 SELECT。
 */
@Component
public class ProductTranslationStore implements TranslationStore<Product, ProductTranslation, ProductTranslationRequest, ProductTranslationResponse> {

    private final ProductRepository repository;
    private final ProductTranslationRepository translationRepository;

    public ProductTranslationStore(ProductRepository repository,
                                   ProductTranslationRepository translationRepository) {
        this.repository = repository;
        this.translationRepository = translationRepository;
    }

    @Override
    public Optional<Product> findOwner(Long ownerId) {
        return repository.findById(ownerId);
    }

    @Override
    public Long ownerIdOf(Product owner) {
        return owner.getId();
    }

    @Override
    public ProductTranslation newRow(Product owner, String lang) {
        ProductTranslation row = new ProductTranslation();
        row.setProduct(owner);
        row.setLang(lang);
        return row;
    }

    @Override
    public List<ProductTranslation> findAllByOwner(Long ownerId) {
        return translationRepository.findByProductId(ownerId);
    }

    @Override
    public List<ProductTranslation> findAllByOwnerIn(Collection<Long> ownerIds) {
        return translationRepository.findByProductIdIn(ownerIds);
    }

    @Override
    public Long ownerIdOfRow(ProductTranslation row) {
        return row.getProduct().getId();
    }

    @Override
    public String langOf(ProductTranslation row) {
        return row.getLang();
    }

    @Override
    public ReviewStatus statusOf(ProductTranslation row) {
        return row.getReviewStatus();
    }

    @Override
    public void setStatus(ProductTranslation row, ReviewStatus status) {
        row.setReviewStatus(status);
    }

    @Override
    public Map<String, String> fieldsOf(ProductTranslation row) {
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
    public String requiredTextOf(ProductTranslation row) {
        return row.getName();
    }

    @Override
    public String requiredTextOfRequest(ProductTranslationRequest request) {
        return request == null || request.getName() == null ? "" : request.getName().trim();
    }

    @Override
    public void applyOptionalFields(ProductTranslation row, ProductTranslationRequest request) {
        row.setDescription(request == null ? null : request.getDescription());
    }

    @Override
    public void setRequiredText(ProductTranslation row, String text) {
        row.setName(text);
    }

    @Override
    public void applyFields(ProductTranslation row, Map<String, String> fields) {
        row.setName(fields.get(FIELD_NAME));
        row.setDescription(fields.get(FIELD_DESCRIPTION));
    }

    @Override
    public ProductTranslationResponse toResponse(ProductTranslation row) {
        return ProductTranslationResponse.fromEntity(row);
    }

    @Override
    public String requiredTextOfResponse(ProductTranslationResponse response) {
        return response == null ? null : response.getName();
    }

    @Override
    public void save(ProductTranslation row) {
        translationRepository.save(row);
    }

    @Override
    public void delete(ProductTranslation row) {
        translationRepository.delete(row);
    }
}
