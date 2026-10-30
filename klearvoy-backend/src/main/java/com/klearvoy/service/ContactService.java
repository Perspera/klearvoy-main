package com.klearvoy.service;

import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.StableSort;
import com.klearvoy.dto.request.ContactCreateRequest;
import com.klearvoy.dto.request.ContactReplyRequest;
import com.klearvoy.dto.response.ContactResponse;
import com.klearvoy.entity.Contact;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.ContactRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Slf4j
@RequiredArgsConstructor
public class ContactService {

    private final ContactRepository contactRepository;
    private final OperationLogService logService;

    /**
     * 公开提交入口。OP-50：命中蜜罐时**静默丢弃**——返回与成功同形的响应但不落库，
     * 这样脚本拿不到"被识破"的信号，也不会在后台留垃圾留言；丢弃动作只进服务端日志。
     */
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

        if (request.isHoneypotTriggered()) {
            log.warn("联系表单蜜罐命中，已丢弃本次提交（不落库）: email={}", request.getEmail());
            return ContactResponse.fromEntity(contact);
        }

        Contact saved = contactRepository.save(contact);
        return ContactResponse.fromEntity(saved);
    }

    public Page<ContactResponse> getAllContacts(int page, int size) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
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
            // V22：记录回复人与回复时间。只改状态不算"回复"，故放在这个分支里。
            // 取不到当前用户时（如后台脚本）留 null，不猜一个 ID 进去。
            contact.setRepliedBy(currentUserId());
            contact.setRepliedAt(java.time.LocalDateTime.now());
        }
        if (request.getStatus() != null) {
            contact.setStatus(request.getStatus());
        }

        Contact updated = contactRepository.save(contact);
        logService.logAfterCommit("UPDATE", "CONTACT", updated.getId(), updated.getName(),
                "处理联系表单：" + updated.getName() + " → " + (request.getStatus() != null ? request.getStatus() : updated.getStatus()));
        return ContactResponse.fromEntity(updated);
    }

    @Transactional
    public void deleteContact(Long id) {
        if (!contactRepository.existsById(id)) {
            throw new ResourceNotFoundException("联系表单不存在");
        }
        contactRepository.deleteById(id);
        logService.logAfterCommit("DELETE", "CONTACT", id, null, "删除联系表单 (ID: " + id + ")");
    }

    public Page<ContactResponse> getContactsByStatus(String status, int page, int size) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
        Page<Contact> contacts = contactRepository.findByStatus(status, pageable);
        return contacts.map(ContactResponse::fromEntity);
    }

    public List<ContactResponse> getAllContactsForExport() {
        return contactRepository.findAll(Sort.by("createdAt").descending()).stream()
                .map(ContactResponse::fromEntity)
                .collect(java.util.stream.Collectors.toList());
    }

    /** 当前登录用户 id；无认证上下文（定时任务、脚本）时返回 null。 */
    private Long currentUserId() {
        try {
            var auth = org.springframework.security.core.context.SecurityContextHolder
                    .getContext().getAuthentication();
            if (auth != null && auth.getPrincipal() instanceof com.klearvoy.entity.User user) {
                return user.getId();
            }
        } catch (Exception ignored) {
            // 取不到就留 null——宁可不记，也不猜一个用户 id 进审计字段
        }
        return null;
    }
}
