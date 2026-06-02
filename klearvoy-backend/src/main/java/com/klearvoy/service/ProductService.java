
package com.klearvoy.service;

import com.klearvoy.dto.request.ProductCreateRequest;
import com.klearvoy.dto.request.ProductUpdateRequest;
import com.klearvoy.dto.response.ProductResponse;
import com.klearvoy.entity.Product;
import com.klearvoy.entity.Series;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.SeriesRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class ProductService {

    private final ProductRepository productRepository;
    private final SeriesRepository seriesRepository;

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

        Product savedProduct = productRepository.save(product);
        return ProductResponse.fromEntity(savedProduct);
    }

    public Page<ProductResponse> getAllProducts(Pageable pageable) {
        return productRepository.findAll(pageable)
                .map(ProductResponse::fromEntity);
    }

    public ProductResponse getProductById(Long id) {
        Product product = productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "id", id));
        return ProductResponse.fromEntity(product);
    }

    public ProductResponse getProductByCompanyCode(String companyCode) {
        Product product = productRepository.findByCompanyCode(companyCode)
                .orElseThrow(() -> new ResourceNotFoundException("产品", "companyCode", companyCode));
        return ProductResponse.fromEntity(product);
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

        Product updatedProduct = productRepository.save(product);
        return ProductResponse.fromEntity(updatedProduct);
    }

    @Transactional
    public void deleteProduct(Long id) {
        if (!productRepository.existsById(id)) {
            throw new ResourceNotFoundException("产品", "id", id);
        }
        productRepository.deleteById(id);
    }

    public Page<ProductResponse> searchProducts(String keyword, Pageable pageable) {
        return productRepository.searchByKeyword(keyword, pageable)
                .map(ProductResponse::fromEntity);
    }

    public Page<ProductResponse> getProductsByMaterial(String material, Pageable pageable) {
        return productRepository.findByMaterial(material, pageable)
                .map(ProductResponse::fromEntity);
    }

    public Page<ProductResponse> getProductsByStatus(String status, Pageable pageable) {
        return productRepository.findByStatus(status, pageable)
                .map(ProductResponse::fromEntity);
    }
    
    public boolean checkCompanyCodeExists(String companyCode) {
        return productRepository.existsByCompanyCode(companyCode);
    }

    @Transactional
    public void batchDeleteProducts(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            throw new BusinessException("请选择要删除的产品");
        }
        productRepository.deleteAllById(ids);
    }

    public void exportProductsCsv(java.io.OutputStream outputStream, String search, String category) throws java.io.IOException {
        List<Product> products;
        if (search != null && !search.isEmpty()) {
            products = productRepository.searchByKeyword(search, Pageable.unpaged()).getContent();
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
