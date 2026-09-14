package com.klearvoy.service;

import com.klearvoy.common.QueryGuard;
import com.klearvoy.dto.request.ContactCreateRequest;
import com.klearvoy.dto.request.ContactReplyRequest;
import com.klearvoy.dto.response.ContactResponse;
import com.klearvoy.entity.Contact;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.ContactRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class ContactService {

    private final ContactRepository contactRepository;
    private final OperationLogService logService;
    
    @Transactional
    public ContactResponse createContact(ContactCreateRequest request) {
        Contact contact = new Contact();
        contact.setName(request.getName());
        contact.setEmail(request.getEmail());
        contact.setPhone(request.getPhone());
        contact.setCompany(request.getCompany());
        contact.setSubject(request.getSubject());
        contact.setMessage(request.getMessage());
        contact.setStatus("PENDING");
        
        Contact saved = contactRepository.save(contact);
        return ContactResponse.fromEntity(saved);
    }
    
    public Page<ContactResponse> getAllContacts(int page, int size) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), Sort.by("createdAt").descending()) /* OP-44 */;
        Page<Contact> contacts = contactRepository.findAll(pageable);
        return contacts.map(ContactResponse::fromEntity);
    }
    
    public ContactResponse getContactById(Long id) {
        Contact contact = contactRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("联系表单不存在"));
        return ContactResponse.fromEntity(contact);
    }
    
    @Transactional
    public ContactResponse updateContactStatus(Long id, ContactReplyRequest request) {
        Contact contact = contactRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("联系表单不存在"));
        
        if (request.getAdminReply() != null) {
            contact.setAdminReply(request.getAdminReply());
        }
        if (request.getStatus() != null) {
            contact.setStatus(request.getStatus());
        }
        
        Contact updated = contactRepository.save(contact);
        logService.log("UPDATE", "CONTACT", updated.getId(), updated.getName(),
                "处理联系表单：" + updated.getName() + " → " + (request.getStatus() != null ? request.getStatus() : updated.getStatus()));
        return ContactResponse.fromEntity(updated);
    }

    @Transactional
    public void deleteContact(Long id) {
        if (!contactRepository.existsById(id)) {
            throw new ResourceNotFoundException("联系表单不存在");
        }
        contactRepository.deleteById(id);
        logService.log("DELETE", "CONTACT", id, null, "删除联系表单 (ID: " + id + ")");
    }
    
    public Page<ContactResponse> getContactsByStatus(String status, int page, int size) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), Sort.by("createdAt").descending()) /* OP-44 */;
        Page<Contact> contacts = contactRepository.findByStatus(status, pageable);
        return contacts.map(ContactResponse::fromEntity);
    }

    public List<ContactResponse> getAllContactsForExport() {
        return contactRepository.findAll(Sort.by("createdAt").descending()).stream()
                .map(ContactResponse::fromEntity)
                .collect(java.util.stream.Collectors.toList());
    }
}
