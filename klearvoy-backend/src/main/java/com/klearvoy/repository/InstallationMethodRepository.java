
package com.klearvoy.repository;

import com.klearvoy.entity.InstallationMethod;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface InstallationMethodRepository extends JpaRepository<InstallationMethod, Long> {
    
    Optional<InstallationMethod> findByCode(String code);
    
    boolean existsByCode(String code);
}
