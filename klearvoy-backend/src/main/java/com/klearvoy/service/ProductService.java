
package com.klearvoy.service;

import com.klearvoy.dto.request.ProductCreateRequest;
import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.dto.response.ProductResponse;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.Series;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.SeriesRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class ProductService {

    private final ProductRepository productRepository;
    private final SeriesRepository seriesRepository;
    private final DictLookupService dictLookupService;
    private final OperationLogService logService;
    private final OssCleanupService ossCleanupService;
    private static final ObjectMapper objectMapper = new ObjectMapper();

    private Map<String, String> getMaterialNameMap() {
        return dictLookupService.materialNameMap();
    }

    private Map<String, String> getInstallationMethodNameMap() {
        return dictLookupService.installationMethodNameMap();
    }

    @Transactional
    public ProductResponse createProduct(ProductCreateRequest request) {
        if (productRepository.existsByCompanyCode(request.getCompanyCode())) {
            throw new BusinessException("产品编码已存在");
        }

        Series series = seriesRepository.findById(request.getSeriesId())
                .orElseThrow(() -> new ResourceNotFoundException("系列", "id", request.getSeriesId()));

        Product product = new Product();
        product.setCompanyCode(request.getCompanyCode());
        product.setNameCn(request.getNameCn());
        product.setNameEn(request.getNameEn());
        product.setInstallationMethod(request.getInstallationMethod());
        product.setMaterial(request.getMaterial());
        product.setSeries(series);
        product.setSubtype(request.getSubtype());
        product.setStatus(request.getStatus() != null ? request.getStatus() : "正常");
        product.setCreator(request.getCreator());
        product.setRemark(request.getRemark());
        product.setImagePath(request.getImagePath());

        // 保存图片（封面 + JSON多图）
        List<String> imagePaths = request.getImagePaths();
        if (!imagePaths.isEmpty()) {
            product.setImagePath(imagePaths.get(0));
            product.setImagePaths(toJson(imagePaths));
        }

        Product savedProduct = productRepository.save(product);
        logService.log("CREATE", "PRODUCT", savedProduct.getId(), savedProduct.getNameCn(),
                "创建产品：" + savedProduct.getNameCn() + " (" + savedProduct.getCompanyCode() + ")");
        return ProductResponse.fromEntity(savedProduct,
                getMaterialNameMap(), getInstallationMethodNameMap());
    }

    @Transactional
    public ProductResponse copyProduct(Long id) {
        Product source = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));

        // Generate unique copy code
        String baseCode = source.getCompanyCode() + "-副本";
        String newCode = baseCode;
        int suffix = 1;
        while (productRepository.existsByCompanyCode(newCode)) {
            newCode = baseCode + (++suffix);
        }

        Product copy = new Product();
        copy.setCompanyCode(newCode);
        copy.setNameCn(source.getNameCn());
        copy.setNameEn(source.getNameEn());
        copy.setInstallationMethod(source.getInstallationMethod());
        copy.setMaterial(source.getMaterial());
        copy.setSeries(source.getSeries());
        copy.setSubtype(source.getSubtype());
        copy.setStatus("正常");
        copy.setCreator(source.getCreator());
        copy.setRemark(source.getRemark());
        copy.setImagePath(source.getImagePath());
        copy.setImagePaths(source.getImagePaths());

        Product saved = productRepository.save(copy);
        logService.log("CREATE", "PRODUCT", saved.getId(), saved.getNameCn(),
                "复制产品：" + source.getNameCn() + " → " + saved.getNameCn() + " (" + saved.getCompanyCode() + ")");
        return ProductResponse.fromEntity(saved, getMaterialNameMap(), getInstallationMethodNameMap());
    }

    private String toJson(List<String> paths) {
        try {
            return objectMapper.writeValueAsString(paths);
        } catch (JsonProcessingException e) {
            return "[]";
        }
    }

    public Page<ProductResponse> getAllProducts(Pageable pageable) {
        var materialMap = getMaterialNameMap();
        var installMap = getInstallationMethodNameMap();
        return productRepository.findAll(pageable)
                .map(p -> ProductResponse.fromEntity(p, materialMap, installMap));
    }

    public ProductResponse getProductById(Long id) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));
        return ProductResponse.fromEntity(product,
                getMaterialNameMap(), getInstallationMethodNameMap());
    }

    public ProductResponse getProductByCompanyCode(String companyCode) {
        Product product = productRepository.findByCompanyCode(companyCode)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "companyCode", companyCode));
        return ProductResponse.fromEntity(product,
                getMaterialNameMap(), getInstallationMethodNameMap());
    }

    @Transactional
    public ProductResponse updateProduct(Long id, ProductUpdateRequest request) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));

        if (request.getNameCn() != null) {
            product.setNameCn(request.getNameCn());
        }
        if (request.getNameEn() != null) {
            product.setNameEn(request.getNameEn());
        }
        if (request.getInstallationMethod() != null) {
            product.setInstallationMethod(request.getInstallationMethod());
        }
        if (request.getMaterial() != null) {
            product.setMaterial(request.getMaterial());
        }
        if (request.getSeriesId() != null) {
            Series series = seriesRepository.findById(request.getSeriesId())
                    .orElseThrow(() -> new ResourceNotFoundException("系列", "id", request.getSeriesId()));
            product.setSeries(series);
        }
        if (request.getSubtype() != null) {
            product.setSubtype(request.getSubtype());
        }
        if (request.getStatus() != null) {
            product.setStatus(request.getStatus());
        }
        if (request.getCreator() != null) {
            product.setCreator(request.getCreator());
        }
        if (request.getRemark() != null) {
            product.setRemark(request.getRemark());
        }
        if (request.getImagePath() != null) {
            product.setImagePath(request.getImagePath());
        }

        // 处理多图：直接更新 JSON 列
        if (request.getImagePaths() != null && !request.getImagePaths().isEmpty()) {
            product.setImagePath(request.getImagePaths().get(0));
            product.setImagePaths(toJson(request.getImagePaths()));
        }

        Product updatedProduct = productRepository.save(product);
        logService.log("UPDATE", "PRODUCT", updatedProduct.getId(), updatedProduct.getNameCn(),
                "更新产品：" + updatedProduct.getNameCn());
        return ProductResponse.fromEntity(updatedProduct,
                getMaterialNameMap(), getInstallationMethodNameMap());
    }

    @Transactional
    public void deleteProduct(Long id) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));

        productRepository.deleteById(id);
        // DB 提交后再清理产品封面/多图引用的 OSS 对象，避免删除产品留下孤儿图片
        for (String key : collectImageObjectKeys(product)) {
            ossCleanupService.afterCommitDelete(key);
        }
        logService.log("DELETE", "PRODUCT", id, null, "删除产品 (ID: " + id + ")");
    }

    public Page<ProductResponse> searchProducts(String keyword, Pageable pageable) {
        var materialMap = getMaterialNameMap();
        var installMap = getInstallationMethodNameMap();
        return productRepository.searchByKeyword(escapeLike(keyword), pageable)
                .map(p -> ProductResponse.fromEntity(p, materialMap, installMap));
    }

    /** OP-44：LIKE 通配符转义（配合 ProductRepository 的 ESCAPE '\'）——防 `%%%` 全表扫描放大。 */
    private String escapeLike(String keyword) {
        return keyword.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    public Page<ProductResponse> getProductsByMaterial(String material, Pageable pageable) {
        var materialMap = getMaterialNameMap();
        var installMap = getInstallationMethodNameMap();
        return productRepository.findByMaterial(material, pageable)
                .map(p -> ProductResponse.fromEntity(p, materialMap, installMap));
    }

    public Page<ProductResponse> getProductsByStatus(String status, Pageable pageable) {
        var materialMap = getMaterialNameMap();
        var installMap = getInstallationMethodNameMap();
        return productRepository.findByStatus(status, pageable)
                .map(p -> ProductResponse.fromEntity(p, materialMap, installMap));
    }
    
    public boolean checkCompanyCodeExists(String companyCode) {
        return productRepository.existsByCompanyCode(companyCode);
    }

    @Transactional
    public void batchDeleteProducts(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            throw new BusinessException("请选择要删除的产品");
        }
        List<Product> products = productRepository.findAllById(ids);
        productRepository.deleteAllById(ids);
        for (Product product : products) {
            for (String key : collectImageObjectKeys(product)) {
                ossCleanupService.afterCommitDelete(key);
            }
        }
        logService.log("DELETE", "PRODUCT", null, null, "批量删除产品 (" + ids.size() + " 个)");
    }

    /** 从产品封面/多图字段解析 OSS 对象键（兼容完整 URL 与相对路径）。 */
    private List<String> collectImageObjectKeys(Product product) {
        List<String> keys = new ArrayList<>();
        addObjectKey(keys, product.getImagePath());
        String imagePathsJson = product.getImagePaths();
        if (imagePathsJson != null && !imagePathsJson.isBlank()) {
            try {
                List<String> parsed = objectMapper.readValue(imagePathsJson, new TypeReference<List<String>>() {});
                for (String ref : parsed) {
                    addObjectKey(keys, ref);
                }
            } catch (Exception ignored) {
                // JSON 解析失败时跳过，残留交由对账脚本兜底
            }
        }
        return keys;
    }

    private void addObjectKey(List<String> keys, String reference) {
        if (reference == null || reference.isBlank()) {
            return;
        }
        String ref = reference.trim();
        int scheme = ref.indexOf("://");
        if (scheme >= 0) {
            int slash = ref.indexOf('/', scheme + 3);
            ref = slash >= 0 ? ref.substring(slash + 1) : "";
        }
        if (!ref.isEmpty()) {
            keys.add(ref);
        }
    }

    @Transactional(readOnly = true)
    public void exportProductsCsv(java.io.OutputStream outputStream, String search, String category) throws java.io.IOException {
        List<Product> products;
        if (search != null && !search.isEmpty()) {
            products = productRepository.searchByKeyword(escapeLike(search), Pageable.unpaged()).getContent();
        } else if (category != null && !category.isEmpty() && !category.equals("all")) {
            products = productRepository.findByMaterial(category, Pageable.unpaged()).getContent();
        } else {
            products = productRepository.findAll();
        }

        java.io.PrintWriter writer = new java.io.PrintWriter(new java.io.OutputStreamWriter(outputStream, java.nio.charset.StandardCharsets.UTF_8));

        // CSV header
        writer.println("编码,中文名称,英文名称,材质,安装方式,产品系列,子类型,状态,创建时间");

        for (Product p : products) {
            writer.printf("%s,%s,%s,%s,%s,%s,%s,%s,%s%n",
                    csvEscape(p.getCompanyCode()),
                    csvEscape(p.getNameCn()),
                    csvEscape(p.getNameEn()),
                    csvEscape(p.getMaterial()),
                    csvEscape(p.getInstallationMethod()),
                    csvEscape(p.getSeries() != null ? p.getSeries().getName() : ""),
                    csvEscape(p.getSubtype()),
                    csvEscape(p.getStatus()),
                    p.getCreatedAt() != null ? p.getCreatedAt().toString() : ""
            );
        }
        writer.flush();
    }

    private String csvEscape(String value) {
        if (value == null) return "";
        if (value.contains(",") || value.contains("\"") || value.contains("\n")) {
            return "\"" + value.replace("\"", "\"\"") + "\"";
        }
        return value;
    }
}
