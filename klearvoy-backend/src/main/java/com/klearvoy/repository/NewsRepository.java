package com.klearvoy.repository;

import com.klearvoy.entity.NewsEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface NewsRepository extends JpaRepository<NewsEntity, Long> {

    Page<NewsEntity> findAllByOrderBySortOrderAscCreatedAtDesc(Pageable pageable);

    List<NewsEntity> findByStatusOrderBySortOrderAscCreatedAtDesc(String status);
}
