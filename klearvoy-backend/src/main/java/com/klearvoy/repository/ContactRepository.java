package com.klearvoy.repository;

import com.klearvoy.entity.Contact;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface ContactRepository extends JpaRepository<Contact, Long> {
    
    Page<Contact> findByStatus(String status, Pageable pageable);
    
    Page<Contact> findAllByOrderByCreatedAtDesc(Pageable pageable);
}
