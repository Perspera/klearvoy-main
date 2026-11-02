package com.klearvoy.controller;

import com.klearvoy.dto.response.ApiResponse;
import com.klearvoy.dto.response.BatchUploadResponse;
import com.klearvoy.dto.response.DownloadUrlResponse;
import com.klearvoy.dto.response.FileResponse;
import com.klearvoy.entity.User;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.security.QuotaService;
import com.klearvoy.service.FileService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/files")
@RequiredArgsConstructor
public class FileController {

    private final FileService fileService;
    private final QuotaService quotaService;

    /**
     * 单文件上传。
     *
     * <p><b>R-05 配额</b>：60 次/分钟/人，与 {@link #batchUpload} 共用同一个「upload」桶——
     * 否则批量端点会成为绕过单文件配额的后门（一次批量 = 任意多个文件）。
     *
     * <p>⚠️ <b>配额能挡的与挡不住的</b>：走到这里时 {@code MultipartFile} 已被 Spring 解析，
     * 字节已经写进临时目录了。所以本配额挡住的是「OSS 写入 + 元数据落库 + 缩略图处理」这些
     * **服务端成本**，挡不住传输带宽与临时落盘——后者的防线是
     * {@code application.yml} 的 multipart 上限（见 A-46），不是这里。
     */
    @PostMapping("/upload")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<FileResponse>> uploadFile(
            @RequestParam("file") MultipartFile file,
            @RequestParam("businessType") String businessType,
            @RequestParam(value = "businessId", required = false) String businessId,
            @RequestParam(value = "sensitive", defaultValue = "false") boolean sensitive) {
        Uploader uploader = currentUploader();
        quotaService.checkUploadQuota(uploader.id());
        FileResponse response = fileService.uploadFile(
                file, businessType, businessId, uploader.id(), uploader.name(), sensitive);
        return ResponseEntity.ok(ApiResponse.success("文件上传成功", response));
    }

    /**
     * 批量上传。配额口径见 {@link #uploadFile}：按**实际文件数**计数（单次最多
     * {@link FileService#MAX_BATCH_FILES} 个），避免批量端点成为绕过上传配额的后门。
     */
    @PostMapping("/batch-upload")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<BatchUploadResponse>> batchUpload(
            @RequestParam("files") List<MultipartFile> files,
            @RequestParam("businessType") String businessType,
            @RequestParam(value = "businessId", required = false) String businessId,
            @RequestParam(value = "sensitive", defaultValue = "false") boolean sensitive) {
        Uploader uploader = currentUploader();
        // 先校验文件数（无效请求不消耗配额），再按**实际文件数**计入配额——
        // 按一次请求计数会让批量端点变成绕过上传配额的通道。
        if (files == null || files.isEmpty() || files.size() > FileService.MAX_BATCH_FILES) {
            throw new BusinessException(
                    "单次批量上传需上传 1-" + FileService.MAX_BATCH_FILES + " 个文件");
        }
        quotaService.checkUploadQuota(uploader.id(), files.size());
        BatchUploadResponse response = fileService.batchUpload(
                files, businessType, businessId, uploader.id(), uploader.name(), sensitive);
        return ResponseEntity.ok(ApiResponse.success("批量上传完成", response));
    }

    /**
     * 取文件下载链接。
     *
     * <p>敏感文档（含密钥/凭据）存私有 bucket，没有可直接访问的公开地址——这里是它唯一的
     * 读取入口，因此必须是 ADMIN。返回的是**限时**预签名 URL（10 分钟），过期即失效。
     */
    @GetMapping("/{id}/download-url")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<DownloadUrlResponse>> getDownloadUrl(@PathVariable Long id) {
        return ResponseEntity.ok(ApiResponse.success("获取下载链接成功", fileService.getDownloadUrl(id)));
    }

    /**
     * 按业务类型查文件（可带 businessId）。仅管理员。
     *
     * <p>URL 规则见 SecurityConfig 的 {@code GET /api/files/**} → {@code hasRole("ADMIN")}。
     * 方法上再写一层 {@code @PreAuthorize}，与 {@link #listAllFiles} 及本控制器其余端点同口径：
     * 匹配顺序写反时方法注解仍拒绝非 ADMIN。字段本轮不裁剪；敏感过滤仍由
     * {@link #canReadSensitiveFiles()} 传给服务层。
     */
    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<List<FileResponse>>> getFilesByBusinessType(
            @RequestParam("businessType") String businessType,
            @RequestParam(value = "businessId", required = false) String businessId) {
        boolean includeSensitive = canReadSensitiveFiles();
        List<FileResponse> response;
        if (businessId != null && !businessId.isEmpty()) {
            response = fileService.getFilesByBusinessTypeAndId(businessType, businessId, includeSensitive);
        } else {
            response = fileService.getFilesByBusinessType(businessType, includeSensitive);
        }
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    /**
     * 按 id 查文件。授权与列表端点相同：{@code hasRole("ADMIN")}。
     */
    @GetMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<FileResponse>> getFileById(@PathVariable Long id) {
        FileResponse response = fileService.getFileById(id, canReadSensitiveFiles());
        return ResponseEntity.ok(ApiResponse.success("查询成功", response));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Void>> deleteFile(@PathVariable Long id) {
        fileService.deleteFile(id);
        return ResponseEntity.ok(ApiResponse.success("文件删除成功", null));
    }

    /**
     * 管理端 - 所有文件列表（分页+搜索）。仅管理员。
     *
     * <p>URL 规则见 SecurityConfig 的 {@code /api/files/admin/**} → {@code hasRole("ADMIN")}，
     * 且必须排在 {@code GET /api/files/**} 之前。方法上与本控制器其余端点同写
     * {@code @PreAuthorize("hasRole('ADMIN')")}：若有人把后者改回 {@code .authenticated()}
     * 并排到管理端规则前面，先匹配先赢会让 URL 上的 ADMIN 规则对这条 GET 失效，方法注解仍是第二道。
     *
     * <p>本端点**不做**敏感过滤：它是 ADMIN 专用面；后台文件库要靠 {@code sensitive}
     * 标记渲染徽章、靠 {@code GET /{id}/download-url} 出"获取链接"按钮。
     */
    @GetMapping("/admin/list")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<Page<FileResponse>>> listAllFiles(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String type) {
        return ResponseEntity.ok(ApiResponse.success("查询成功",
                fileService.listAllFiles(page, size, search, type)));
    }

    /**
     * 调用者是否可读敏感文件（= ADMIN）。
     *
     * <p>取不到认证信息时返回 <b>false</b>——"隐藏"是安全方向。这里刻意不做成
     * "取不到就当管理员"：那种写法在任何一个没有安全上下文的调用路径上都会变成静默越权。
     *
     * <p>抽成一个方法而不是在两个端点各写一遍：两处口径一旦漂移，症状是
     * "列表看不见、按 id 看得见"（或反之），而单看任一处都像是对的。
     */
    private static boolean canReadSensitiveFiles() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()));
    }

    /** 上传留痕的身份：{@code id} 与 {@code name} 都取自认证主体。 */
    private record Uploader(Long id, String name) {
    }

    /**
     * 取当前登录用户作为上传者。**绝不从请求参数取**。
     *
     * <p>此前 uploaderId / uploaderName 是端点的 {@code @RequestParam}，由客户端自由填写：
     * 任何 ADMIN 都能把"谁上传了这份文件"写成别人（或留空），而 files 表的 uploader
     * 正是出事时唯一的追溯线索——留痕可被伪造，等于没有留痕。
     *
     * <p>身份只认 SecurityContext：它与 {@code @PreAuthorize("hasRole('ADMIN')")} 是同一份事实，
     * 请求体的任何字段都改不动它。取不到主体时两个字段都为 null（不猜、不回落成参数值）。
     */
    private static Uploader currentUploader() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof User user) {
            return new Uploader(user.getId(), user.getName());
        }
        return new Uploader(null, null);
    }
}
