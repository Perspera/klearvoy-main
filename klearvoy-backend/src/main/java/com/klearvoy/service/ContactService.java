package com.klearvoy.service;

import com.klearvoy.common.LikePattern;
import com.klearvoy.common.QueryGuard;
import com.klearvoy.common.StableSort;
import com.klearvoy.dto.request.ContactCreateRequest;
import com.klearvoy.dto.request.ContactReplyRequest;
import com.klearvoy.dto.response.ContactResponse;
import com.klearvoy.entity.Contact;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.ContactRepository;
import com.klearvoy.util.Csv;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;

@Service
@Slf4j
@RequiredArgsConstructor
public class ContactService {

    private final ContactRepository contactRepository;
    private final OperationLogService logService;

    /**
     * 写入路径允许的状态值。与前端 admin/contacts 的三态、{@link ContactReplyRequest}
     * 的 {@code @Pattern} 保持同一口径。**只在写入路径校验**：历史脏值（如早期写入的
     * {@code REPLIED}）仍要能被列表/详情读出来，不因枚举收窄而变成读不出来。
     */
    public static final Set<String> ALLOWED_STATUSES = Set.of("PENDING", "PROCESSING", "COMPLETED");

    /** KV-17：联系列表按姓名/邮箱/公司搜索；最长列是 email/company 的 varchar(255)。 */
    private static final int MAX_SEARCH_LENGTH = 255;

    private String normalizeSearch(String search) {
        if (search != null && search.length() > MAX_SEARCH_LENGTH) {
            throw new BusinessException("搜索关键字不能超过 " + MAX_SEARCH_LENGTH + " 个字符");
        }
        if (search == null || search.isBlank()) {
            return null;
        }
        return LikePattern.escape(search.toLowerCase(java.util.Locale.ROOT));
    }

    /**
     * 公开提交入口。OP-50：命中蜜罐时静默丢弃——不落库，只记服务端日志，
     * 这样脚本拿不到「被识破」的信号，后台也不会留下垃圾留言。
     *
     * <p>无论是否落库，都回 {@link #publicAcceptance(ContactCreateRequest)} 这一份受理体。
     * 不带 {@code id}，也不回传 {@code createdAt}/{@code updatedAt}。真实主键是自增 bigint，
     * 用当前时间毫秒填一个约 13 位的假 id 时，一次带 {@code website} 的提交就能靠量级判断被丢弃。
     * 前端 {@code sendContactForm} 只看 {@code success}。
     */
    @Transactional
    public ContactResponse createContact(ContactCreateRequest request) {
        if (request.isHoneypotTriggered()) {
            log.warn("联系表单蜜罐命中，已丢弃本次提交（不落库）: email={}", request.getEmail());
            return publicAcceptance(request);
        }

        Contact contact = new Contact();
        contact.setName(request.getName());
        contact.setEmail(request.getEmail());
        contact.setPhone(request.getPhone());
        contact.setCompany(request.getCompany());
        contact.setSubject(request.getSubject());
        contact.setMessage(request.getMessage());
        contact.setStatus("PENDING");
        contactRepository.save(contact);
        return publicAcceptance(request);
    }

    /**
     * 公开创建的统一受理体。落库与蜜罐丢弃都回这一份：只回显访客已经提交的字段和固定的
     * {@code PENDING}，主键与两个时间戳留空。管理端列表/详情仍走 {@link ContactResponse#fromEntity}。
     */
    private static ContactResponse publicAcceptance(ContactCreateRequest request) {
        ContactResponse response = new ContactResponse();
        response.setName(request.getName());
        response.setEmail(request.getEmail());
        response.setPhone(request.getPhone());
        response.setCompany(request.getCompany());
        response.setSubject(request.getSubject());
        response.setMessage(request.getMessage());
        response.setStatus("PENDING");
        return response;
    }

    public Page<ContactResponse> getAllContacts(int page, int size) {
        return getAllContacts(page, size, null);
    }

    public Page<ContactResponse> getAllContacts(int page, int size, String search) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
        String keyword = normalizeSearch(search);
        Page<Contact> contacts = keyword == null
                ? contactRepository.findAll(pageable)
                : contactRepository.searchByKeyword(keyword, pageable);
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
            // OP-44：此前任意字符串都能落库（"REPLIED"、"停用"等）。服务层再兜一道白名单，
            // 避免绕过 Controller 的直接调用（定时任务/脚本）写入非法状态。
            if (!ALLOWED_STATUSES.contains(request.getStatus())) {
                throw new BusinessException("状态只允许 PENDING/PROCESSING/COMPLETED");
            }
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
        return getContactsByStatus(status, page, size, null);
    }

    public Page<ContactResponse> getContactsByStatus(String status, int page, int size, String search) {
        Pageable pageable = PageRequest.of(QueryGuard.page(page), QueryGuard.size(size), StableSort.descending("createdAt")) /* OP-44 / OP-95 */;
        String keyword = normalizeSearch(search);
        Page<Contact> contacts = keyword == null
                ? contactRepository.findByStatus(status, pageable)
                : contactRepository.searchByStatusAndKeyword(status, keyword, pageable);
        return contacts.map(ContactResponse::fromEntity);
    }

    /**
     * 单次导出的行数上限：与产品导出同一口径（{@code ProductQueryService.CSV_EXPORT_MAX_ROWS}）。
     * 超出时在 CSV 末尾追加提示，不静默截断。
     */
    public static final int CSV_EXPORT_MAX_ROWS = 5000;

    /** 导出分块大小：每块一次查询、逐行写出，常驻内存只与块大小有关，不再整表进堆。 */
    private static final int CSV_EXPORT_CHUNK = 200;

    /**
     * 响应头/BOM 写入回调（与 {@code ProductQueryService.CsvResponsePreparer} 同模式）。
     *
     * <p>为什么不在控制器里直接写：{@code setContentType} 本身不提交响应，但写 BOM 的字节会，
     * 之后任何查询异常都无法再变成 JSON 错误（{@code sendError} 抛
     * "response already committed"），客户端只会拿到一份 HTTP 200 的截断 CSV。
     * 把"写头"推迟到**首块查询成功之后**，失败路径就仍在响应未提交状态。
     */
    @FunctionalInterface
    public interface CsvResponsePreparer {
        void prepare(java.io.OutputStream outputStream) throws java.io.IOException;
    }

    /**
     * 联系表单 CSV 导出。
     *
     * <p><b>为什么分块</b>：此前走 {@code findAll(...)} 一次性把整表读进堆再整体转成 DTO，
     * 留言表长起来后一次导出就是一次全表加载，响应体也没有上限。现在按
     * {@link StableSort} 的分页逐块取、逐块写出，内存占用与块大小相关。
     *
     * <p><b>为什么要行数上限</b>：分块解决的是内存，不是"一次导出多少行"。触顶时**不静默截断**：
     * 在文件末尾追加一行 {@code #} 开头的提示（下载走浏览器，响应头运营看不到，而 Excel 里的文件
     * 他们看得到），同时记 WARN 日志供运维观察。
     *
     * <p><b>翻页阶段失败</b>：首块成功即已写出响应头/BOM，响应已提交，无法再把异常变成 4xx/5xx。
     * 因此分块循环里的查询失败会被就地捕获：记 ERROR 日志，并在文件末尾补一行
     * {@code # 导出中断：已输出 N 行，第 N 行之后的数据缺失}，绝不静默产出"看起来完整"的截断文件。
     * 首块失败不在此列——那时还没写任何字节，异常照旧向上抛。
     */
    public void exportContactsCsv(java.io.OutputStream outputStream) throws java.io.IOException {
        exportContactsCsv(outputStream, null, out -> { });
    }

    public void exportContactsCsv(java.io.OutputStream outputStream,
                                  CsvResponsePreparer responsePreparer) throws java.io.IOException {
        exportContactsCsv(outputStream, null, responsePreparer);
    }

    /**
     * 带状态筛选的导出（KV-26）：{@code status} 为空 / {@code all} 时导出全部，
     * 否则只导出该状态。与页面标签页同一口径 —— 此前导出恒为全量，
     * 「待处理」标签下点导出拿到的却是全部记录。
     */
    public void exportContactsCsv(java.io.OutputStream outputStream, String status,
                                  CsvResponsePreparer responsePreparer) throws java.io.IOException {
        String statusFilter = (status == null || status.isBlank() || "all".equalsIgnoreCase(status))
                ? null : status;
        // 先执行首块查询：查询失败时调用方还没写过任何字节，响应未提交 → 异常仍能变成 4xx/5xx。
        Pageable firstPageable = PageRequest.of(0, CSV_EXPORT_CHUNK, StableSort.descending("createdAt"));
        Page<Contact> firstPage = findByStatus(statusFilter, firstPageable);
        // 首块成功之后才允许写响应头/BOM；这里的回调会提交响应。
        responsePreparer.prepare(outputStream);

        java.io.PrintWriter writer = new java.io.PrintWriter(
                new java.io.OutputStreamWriter(outputStream, java.nio.charset.StandardCharsets.UTF_8));

        writer.println("姓名,邮箱,电话,公司,主题,留言,状态,提交时间");

        // 首页自带真实总行数（不再单独 count 一次），据此判断是否触顶。
        long total = firstPage.getTotalElements();
        int written = 0;
        Page<Contact> page = firstPage;
        for (int pageIndex = 0; written < CSV_EXPORT_MAX_ROWS; pageIndex++) {
            List<Contact> chunk = page.getContent();
            if (chunk.isEmpty()) {
                break;
            }
            for (Contact c : chunk) {
                if (written >= CSV_EXPORT_MAX_ROWS) {
                    break;
                }
                writer.printf("%s,%s,%s,%s,%s,%s,%s,%s%n",
                        Csv.escape(c.getName()),
                        Csv.escape(c.getEmail()),
                        Csv.escape(c.getPhone() != null ? c.getPhone() : ""),
                        Csv.escape(c.getCompany() != null ? c.getCompany() : ""),
                        Csv.escape(c.getSubject() != null ? c.getSubject() : ""),
                        Csv.escape(c.getMessage()),
                        Csv.escape(c.getStatus()),
                        c.getCreatedAt() != null ? c.getCreatedAt().toString() : "");
                written++;
            }
            if (chunk.size() < CSV_EXPORT_CHUNK) {
                break; // 最后一个不满块：再翻也是空页
            }
            try {
                page = findByStatus(statusFilter,
                        PageRequest.of(pageIndex + 1, CSV_EXPORT_CHUNK, StableSort.descending("createdAt")));
            } catch (RuntimeException ex) {
                // 走到这里说明表头和已写数据都已刷进响应流（响应已提交），改不了状态码了。
                // 只能把"文件不完整"留在文件里：下载方常常直接把 CSV 交给 Excel，
                // 静默截断比报错更危险。'#' 开头、不含半角逗号，不会被当成数据行，也不触发公式注入。
                log.error("联系表单 CSV 导出中断：已写出 {} 行，第 {} 页（第 {} 行之后）查询失败",
                        written, pageIndex + 2, written, ex);
                writer.printf("# 导出中断：已输出 %d 行，第 %d 行之后的数据缺失%n", written, written);
                writer.flush();
                return;
            }
        }

        if (total > written) {
            // 不静默截断：提示必须落在文件里。以 '#' 开头且不含半角逗号，不会被误读成一条记录。
            writer.printf("# 已截断：本文件只含前 %d 行（共 %d 行）。请按状态筛选或分批导出。%n",
                    CSV_EXPORT_MAX_ROWS, total);
            log.warn("联系表单 CSV 导出触顶截断：已导出 {} 行，共 {} 行（上限 {}）",
                    written, total, CSV_EXPORT_MAX_ROWS);
        }
        writer.flush();
    }

    /** 导出分块取数：statusFilter 为 null 走全量，否则只取该状态（两处翻页必须共用同一判据）。 */
    private Page<Contact> findByStatus(String statusFilter, Pageable pageable) {
        return statusFilter == null
                ? contactRepository.findAll(pageable)
                : contactRepository.findByStatus(statusFilter, pageable);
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
