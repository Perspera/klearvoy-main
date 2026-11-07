package com.klearvoy.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.klearvoy.dto.request.ContactCreateRequest;
import com.klearvoy.dto.request.ContactReplyRequest;
import com.klearvoy.dto.response.ContactResponse;
import com.klearvoy.entity.Contact;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.ContactRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** 联系表单核心路径：提交、处理、删除与按状态查询。 */
@ExtendWith({MockitoExtension.class, OutputCaptureExtension.class})
public class ContactServiceTest {

    @Mock
    private ContactRepository contactRepository;

    @Mock
    private OperationLogService logService;

    /** 与 Spring MVC 一样注册 JavaTimeModule，否则带时间戳的管理端响应序列化不了。 */
    private static final ObjectMapper JSON = new ObjectMapper().registerModule(new JavaTimeModule());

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

    /** 公开表单填满可选字段，用来核对受理体是否原样回显、且不夹带服务端生成值。 */
    private ContactCreateRequest filledRequest() {
        ContactCreateRequest req = createRequest();
        req.setPhone("13800000000");
        req.setCompany("示例公司");
        req.setSubject("报价");
        return req;
    }

    /**
     * 仓库返回的行带自增 id 和时间戳。公开受理若直接 {@code fromEntity}，这两个值会漏进响应。
     */
    private Contact persistedContact() {
        Contact c = savedContact();
        c.setId(3L);
        c.setPhone("13800000000");
        c.setCompany("示例公司");
        c.setSubject("报价");
        c.setMessage("想了解产品报价");
        c.setCreatedAt(LocalDateTime.of(2024, 5, 1, 8, 0));
        c.setUpdatedAt(LocalDateTime.of(2024, 5, 1, 8, 1));
        return c;
    }

    private static void assertAcceptedWithoutId(ContactResponse resp) {
        assertNotNull(resp);
        assertEquals("PENDING", resp.getStatus());
        assertNull(resp.getId(), "公开受理不得带回自增 id，也不得用时间戳冒充");
        assertNull(resp.getCreatedAt(), "时间戳只在落库行上，不能用来区分蜜罐");
        assertNull(resp.getUpdatedAt(), "时间戳只在落库行上，不能用来区分蜜罐");
        assertNull(resp.getAdminReply());
    }

    private static Set<String> jsonKeys(JsonNode node) {
        Set<String> names = new TreeSet<>();
        node.fieldNames().forEachRemaining(names::add);
        return names;
    }

    @Test
    @DisplayName("提交联系表单：初始状态为 PENDING，公开受理不带回主键和时间戳")
    void createContact_savesAsPending() {
        when(contactRepository.save(any(Contact.class))).thenReturn(persistedContact());

        ContactResponse resp = service().createContact(filledRequest());

        assertAcceptedWithoutId(resp);
        assertEquals("张三", resp.getName());
        assertEquals("13800000000", resp.getPhone());
        ArgumentCaptor<Contact> captor = ArgumentCaptor.forClass(Contact.class);
        verify(contactRepository).save(captor.capture());
        Contact stored = captor.getValue();
        assertEquals("PENDING", stored.getStatus());
        assertEquals("张三", stored.getName());
        assertNull(stored.getId(), "落库前不得写入伪造 id");
    }

    @Test
    @DisplayName("OP-50：蜜罐字段非空 → 静默丢弃（不落库），受理体不含可区分的 id")
    void createContact_honeypotTriggered_silentlyDropped() {
        ContactCreateRequest req = filledRequest();
        req.setWebsite("http://spam.example.com");

        ContactResponse resp = service().createContact(req);

        assertAcceptedWithoutId(resp);
        assertEquals("张三", resp.getName());
        assertEquals("想了解产品报价", resp.getMessage());
        verify(contactRepository, never()).save(any(Contact.class));
    }

    @Test
    @DisplayName("公开创建：蜜罐与真实落库的 JSON 键集合一致，且都没有可区分的 id")
    void createContact_honeypotAndRealShareAcceptanceJson() throws Exception {
        when(contactRepository.save(any(Contact.class))).thenReturn(persistedContact());

        ContactCreateRequest real = filledRequest();
        ContactCreateRequest honeypot = filledRequest();
        honeypot.setWebsite("http://spam.example.com");

        ContactResponse accepted = service().createContact(real);
        ContactResponse dropped = service().createContact(honeypot);

        assertEquals(accepted, dropped, "同一份提交无论是否落库，受理体必须相同");
        assertAcceptedWithoutId(accepted);
        assertAcceptedWithoutId(dropped);

        JsonNode acceptedJson = JSON.valueToTree(accepted);
        JsonNode droppedJson = JSON.valueToTree(dropped);
        assertEquals(jsonKeys(acceptedJson), jsonKeys(droppedJson));
        assertEquals(acceptedJson, droppedJson);
        assertFalse(acceptedJson.has("id"), acceptedJson.toString());
        assertFalse(droppedJson.has("id"), droppedJson.toString());
        assertFalse(jsonKeys(acceptedJson).contains("id"));
        assertFalse(jsonKeys(droppedJson).contains("id"));
        verify(contactRepository, times(1)).save(any(Contact.class));
    }

    @Test
    @DisplayName("管理端联系详情仍序列化 id：空 id 省略只作用于公开受理")
    void contactResponse_persistedEntityStillSerializesId() throws Exception {
        JsonNode json = JSON.valueToTree(ContactResponse.fromEntity(persistedContact()));

        assertEquals(3L, json.get("id").asLong());
        assertTrue(json.has("createdAt"));
        assertTrue(json.has("updatedAt"));
    }

    @Test
    @DisplayName("OP-50：蜜罐字段为空白（前端占位）不影响正常提交")
    void createContact_blankHoneypot_stillSaved() {
        ContactCreateRequest req = filledRequest();
        req.setWebsite("   ");
        when(contactRepository.save(any(Contact.class))).thenReturn(persistedContact());

        ContactResponse resp = service().createContact(req);

        assertAcceptedWithoutId(resp);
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
        reply.setStatus("COMPLETED");

        ContactResponse resp = service().updateContactStatus(1L, reply);

        assertEquals("COMPLETED", resp.getStatus());
        assertEquals("已回复报价", resp.getAdminReply());
        verify(logService).logAfterCommit(eq("UPDATE"), eq("CONTACT"), eq(1L), eq("张三"), anyString());
    }

    @Test
    @DisplayName("OP-44：服务层拒绝白名单外的状态（绕过 Controller 的直接调用也不能写脏值）")
    void updateContactStatus_rejectsUnknownStatus() {
        Contact existing = savedContact();
        when(contactRepository.findById(1L)).thenReturn(Optional.of(existing));

        ContactReplyRequest reply = new ContactReplyRequest();
        reply.setStatus("REPLIED");

        assertThrows(com.klearvoy.exception.BusinessException.class,
                () -> service().updateContactStatus(1L, reply));
        verify(contactRepository, never()).save(any(Contact.class));
    }

    @Test
    @DisplayName("OP-44 兼容：历史脏状态值仍可正常读出，不被白名单拦截")
    void getContactById_readsLegacyDirtyStatus() {
        Contact legacy = savedContact();
        legacy.setStatus("REPLIED");
        when(contactRepository.findById(1L)).thenReturn(Optional.of(legacy));

        ContactResponse resp = service().getContactById(1L);

        assertEquals("REPLIED", resp.getStatus());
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

    @Test
    @DisplayName("关键词搜索：转义 LIKE 通配符；超长 255 拒绝（KV-17）")
    void searchContacts_escapesAndRejectsOverlong() {
        when(contactRepository.searchByKeyword(eq("john!%!_"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(Collections.singletonList(savedContact()), PageRequest.of(0, 10), 1));

        var page = service().getAllContacts(0, 10, "John%_");

        assertEquals(1, page.getTotalElements());
        verify(contactRepository).searchByKeyword(eq("john!%!_"), any(Pageable.class));
        verify(contactRepository, never()).findAll(any(Pageable.class));

        clearInvocations(contactRepository);
        assertThrows(com.klearvoy.exception.BusinessException.class,
                () -> service().getAllContacts(0, 10, "x".repeat(256)));
        verifyNoInteractions(contactRepository);
    }

    @Test
    @DisplayName("状态 + 关键词：走组合查询（KV-17）")
    void searchContactsByStatus_usesCombinedQuery() {
        when(contactRepository.searchByStatusAndKeyword(eq("PENDING"), eq("acme"), any(Pageable.class)))
                .thenReturn(new PageImpl<>(Collections.singletonList(savedContact()), PageRequest.of(0, 10), 1));

        service().getContactsByStatus("PENDING", 0, 10, "ACME");

        verify(contactRepository).searchByStatusAndKeyword(eq("PENDING"), eq("acme"), any(Pageable.class));
        verify(contactRepository, never()).findByStatus(anyString(), any(Pageable.class));
    }

    // ==================== CSV 导出：分块 + 行数上限 ====================

    @Test
    @DisplayName("导出：逐块查询、逐行写出，不再 findAll 整表进堆")
    void exportContacts_streamsRowsInChunks() throws Exception {
        Contact a = exportedContact(1L, "a@example.com", LocalDateTime.of(2026, 1, 2, 0, 0));
        Contact b = exportedContact(2L, "b@example.com", LocalDateTime.of(2026, 1, 1, 0, 0));
        when(contactRepository.findAll(any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(a, b), PageRequest.of(0, 200), 2));

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportContactsCsv(out);
        String csv = out.toString(StandardCharsets.UTF_8);

        assertTrue(csv.startsWith("姓名,邮箱,电话,公司,主题,留言,状态,提交时间"),
                "CSV 首行必须是表头，实际：" + csv.substring(0, Math.min(40, csv.length())));
        assertTrue(csv.contains("a@example.com"));
        assertTrue(csv.contains("b@example.com"));
        assertFalse(csv.contains("# 已截断"), "未触顶时不应出现截断提示");

        // 分页必须是小块 + 稳定排序（带 id 兜底），否则长表导出会一次加载全部记录或翻页漏行。
        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(contactRepository).findAll(captor.capture());
        assertEquals(0, captor.getValue().getPageNumber());
        assertEquals(200, captor.getValue().getPageSize());
        assertEquals(Sort.by(Sort.Direction.DESC, "createdAt", "id"), captor.getValue().getSort());
    }

    @Test
    @DisplayName("导出：达到行数上限时截断，并在 CSV 末尾显式提示（不静默截断）")
    void exportContacts_truncatesAtLimitWithExplicitNotice() throws Exception {
        List<Contact> rows = new ArrayList<>();
        for (int i = 0; i < ContactService.CSV_EXPORT_MAX_ROWS; i++) {
            rows.add(exportedContact((long) i, "user" + i + "@example.com", LocalDateTime.of(2026, 1, 1, 0, 0)));
        }
        long total = ContactService.CSV_EXPORT_MAX_ROWS + 1L;
        when(contactRepository.findAll(any(Pageable.class)))
                .thenReturn(new PageImpl<>(rows, PageRequest.of(0, 200), total));

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        service().exportContactsCsv(out);
        String csv = out.toString(StandardCharsets.UTF_8);

        assertTrue(csv.contains("# 已截断"), "触顶时必须显式提示，不能静默截断");
        assertTrue(csv.contains("共 " + total + " 行"), "提示里应给出真实总行数，实际：" + csv.substring(csv.length() - 80));
        // 表头 1 行 + 上限 5000 行 + 截断提示 1 行
        assertEquals(ContactService.CSV_EXPORT_MAX_ROWS + 2L, csv.lines().count());
    }

    @Test
    @DisplayName("首块查询失败：不写字节、不写响应头——异常仍能回传，不产出 HTTP 200 截断 CSV")
    void exportContacts_queryFailureLeavesResponseUntouched() {
        when(contactRepository.findAll(any(Pageable.class)))
                .thenThrow(new RuntimeException("db down"));

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        boolean[] prepared = {false};

        assertThrows(RuntimeException.class,
                () -> service().exportContactsCsv(out, os -> prepared[0] = true));

        assertEquals(0, out.size(), "查询失败时不得写出任何字节（否则响应已提交）");
        assertFalse(prepared[0], "查询失败时不得写响应头/BOM");
    }

    @Test
    @DisplayName("翻页阶段查询失败：保留已写数据，末尾追加「导出中断」标记，记录异常且不向上抛出")
    void exportContacts_failureAfterFirstChunkAppendsInterruptionMarker(CapturedOutput output) {
        int chunkSize = 200; // ContactService.CSV_EXPORT_CHUNK
        List<Contact> firstChunk = new ArrayList<>();
        for (int i = 0; i < chunkSize; i++) {
            firstChunk.add(exportedContact((long) i, "user" + i + "@example.com",
                    LocalDateTime.of(2026, 1, 1, 0, 0)));
        }
        when(contactRepository.findAll(any(Pageable.class)))
                .thenReturn(new PageImpl<>(firstChunk, PageRequest.of(0, chunkSize), 500))
                .thenThrow(new RuntimeException("db down on page 2"));

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        // 响应已提交，不能再靠抛异常变成 5xx；此处必须"吞掉"异常，只留文件内标记与 ERROR 日志。
        assertDoesNotThrow(() -> service().exportContactsCsv(out));

        String csv = out.toString(StandardCharsets.UTF_8);
        assertTrue(csv.contains("# 导出中断：已输出 " + chunkSize + " 行，第 " + chunkSize + " 行之后的数据缺失"),
                "中断标记里的行数必须与实际写出行数一致，实际末尾：" + csv.substring(Math.max(0, csv.length() - 100)));
        // 表头 1 行 + 已写 200 行 + 中断标记 1 行
        assertEquals(chunkSize + 2L, csv.lines().count(), "不得多写或少写任何一行");
        assertFalse(csv.contains("# 已截断"), "中断不是触顶，不能混用截断提示");

        assertTrue(output.getOut().contains("db down on page 2"),
                "原始异常必须记入 ERROR 日志，便于运维定位；实际日志：" + output.getOut());
        assertTrue(output.getOut().contains("导出中断"),
                "日志里要能一眼看出是导出中断，而不是普通查询失败");
    }

    private Contact exportedContact(Long id, String email, LocalDateTime createdAt) {
        Contact c = new Contact();
        c.setId(id);
        c.setName("张三");
        c.setEmail(email);
        c.setMessage("留言,含逗号与\"引号\"");
        c.setStatus("PENDING");
        c.setCreatedAt(createdAt);
        return c;
    }
}
