package com.klearvoy.dto.response;

import com.klearvoy.entity.Contact;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ContactResponse {
    
    private Long id;
    private String name;
    private String email;
    private String phone;
    private String company;
    private String subject;
    private String message;
    private String status;
    private String adminReply;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    
    public static ContactResponse fromEntity(Contact contact) {
        ContactResponse response = new ContactResponse();
        response.setId(contact.getId());
        response.setName(contact.getName());
        response.setEmail(contact.getEmail());
        response.setPhone(contact.getPhone());
        response.setCompany(contact.getCompany());
        response.setSubject(contact.getSubject());
        response.setMessage(contact.getMessage());
        response.setStatus(contact.getStatus());
        response.setAdminReply(contact.getAdminReply());
        response.setCreatedAt(contact.getCreatedAt());
        response.setUpdatedAt(contact.getUpdatedAt());
        return response;
    }
}
