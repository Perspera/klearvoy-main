package com.klearvoy.service;

import com.klearvoy.dto.request.ContactCreateRequest;
import com.klearvoy.dto.request.ContactReplyRequest;
import com.klearvoy.dto.response.ContactResponse;
import com.klearvoy.entity.Contact;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.ContactRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import java.util.Collections;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** 联系表单核心路径：提交、处理、删除与按状态查询。 */
@ExtendWith(MockitoExtension.class)
public class ContactServiceTest {

    @Mock
    private ContactRepository contactRepository;

    @Mock
    private OperationLogService logService;

    private ContactService service() {
        return new ContactService(contactRepository, logService);
    }

    private ContactCreateRequest createRequest() {
        ContactCreateRequest req = new ContactCreateRequest();
        req.setName("张三");
        req.setEmail("zhang@example.com");
        req.setMessage("想了解产品报价");
        return req;
    }

    private Contact savedContact() {
        Contact c = new Contact();
        c.setId(1L);
        c.setName("张三");
        c.setEmail("zhang@example.com");
        c.setStatus("PENDING");
        return c;
    }

    @Test
    @DisplayName("提交联系表单：初始状态为 PENDING")
    void createContact_savesAsPending() {
        when(contactRepository.save(any(Contact.class))).thenReturn(savedContact());

        ContactResponse resp = service().createContact(createRequest());

        assertNotNull(resp);
        assertEquals("PENDING", resp.getStatus());
        ArgumentCaptor<Contact> captor = ArgumentCaptor.forClass(Contact.class);
        verify(contactRepository).save(captor.capture());
        assertEquals("PENDING", captor.getValue().getStatus());
        assertEquals("张三", captor.getValue().getName());
    }

    @Test
    @DisplayName("OP-50：蜜罐字段非空 → 静默丢弃（不落库），响应形态与成功一致")
    void createContact_honeypotTriggered_silentlyDropped() {
        ContactCreateRequest req = createRequest();
        req.setWebsite("http://spam.example.com");

        ContactResponse resp = service().createContact(req);

        assertNotNull(resp);
        assertEquals("PENDING", resp.getStatus());
        verify(contactRepository, never()).save(any(Contact.class));
    }

    @Test
    @DisplayName("OP-50：蜜罐字段为空白（前端占位）不影响正常提交")
    void createContact_blankHoneypot_stillSaved() {
        ContactCreateRequest req = createRequest();
        req.setWebsite("   ");
        when(contactRepository.save(any(Contact.class))).thenReturn(savedContact());

        service().createContact(req);

        verify(contactRepository).save(any(Contact.class));
    }

    @Test
    @DisplayName("处理联系表单：记录回复与状态并写审计日志")
    void updateContactStatus_updatesAndLogs() {
        Contact existing = savedContact();
        when(contactRepository.findById(1L)).thenReturn(Optional.of(existing));
        when(contactRepository.save(any(Contact.class))).thenAnswer(inv -> inv.getArgument(0));

        ContactReplyRequest reply = new ContactReplyRequest();
        reply.setAdminReply("已回复报价");
        reply.setStatus("REPLIED");

        ContactResponse resp = service().updateContactStatus(1L, reply);

        assertEquals("REPLIED", resp.getStatus());
        assertEquals("已回复报价", resp.getAdminReply());
        verify(logService).logAfterCommit(eq("UPDATE"), eq("CONTACT"), eq(1L), eq("张三"), anyString());
    }

    @Test
    @DisplayName("处理不存在的表单 → 抛 ResourceNotFoundException")
    void updateContactStatus_notFound_throws() {
        when(contactRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class,
                () -> service().updateContactStatus(99L, new ContactReplyRequest()));
        verify(contactRepository, never()).save(any(Contact.class));
    }

    @Test
    @DisplayName("按状态查询：委托仓库分页")
    void getContactsByStatus_delegatesToRepository() {
        when(contactRepository.findByStatus(eq("PENDING"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(Collections.singletonList(savedContact()), PageRequest.of(0, 10), 1));

        var page = service().getContactsByStatus("PENDING", 0, 10);

        assertEquals(1, page.getTotalElements());
        assertEquals("张三", page.getContent().get(0).getName());
    }
}
