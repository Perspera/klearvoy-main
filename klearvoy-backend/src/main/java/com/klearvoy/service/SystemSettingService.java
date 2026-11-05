package com.klearvoy.service;

import com.klearvoy.dto.response.SettingsResponse;
import com.klearvoy.entity.SystemSetting;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.repository.SystemSettingRepository;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Collectors;

@Service
public class SystemSettingService {

    /**
     * 设置表里有种子、后台也能改，但运行时没有读取方。写回只会让人以为改了生效。
     *
     * <p>真实来源：
     * <ul>
     *   <li>{@code site_name} → 导航栏与页脚写死的 {@code KLEARVOY}，
     *       {@code app/layout.tsx} 的 metadata，以及 {@code app/shared-metadata.ts} 的 {@code siteName}。</li>
     *   <li>{@code site_description} → 语言包 {@code home.heroSubtitle}、{@code footer.description}、
     *       各页 {@code metaDescription}；全站默认 SEO 描述写死在 {@code app/layout.tsx}。</li>
     *   <li>{@code contact_email} / {@code contact_phone} → 页脚、联系页和根布局 JSON-LD 里写死的联系方式。
     *       邮箱也出现在各语言包的隐私政策正文。</li>
     *   <li>{@code contact_address} → 语言包 {@code contact.address}；结构化地址写死在根布局 JSON-LD。</li>
     *   <li>{@code jwt_expiration_hours} → {@code application.yml} 的 {@code jwt.expiration}
     *       （{@code JwtUtils} 读取）；绝对会话上限是 {@code jwt.absolute-expiration}。</li>
     *   <li>{@code upload_max_size_mb} → {@code spring.servlet.multipart.max-file-size} /
     *       {@code max-request-size}，以及 {@code FileService} 按类型写死的上限。</li>
     *   <li>{@code product_max_images} → 产品表单 {@code FileUpload} 的 {@code maxFiles}。</li>
     *   <li>{@code upload_allowed_types} → {@code FileService} 按业务类型写死的扩展名白名单。
     *       <b>不要</b>把本项接进那个白名单。</li>
     * </ul>
     * 站点名、描述和联系方式不要改成让公开站读取这些设置。
     * {@code registration_approval} 不在此列：注册会读它。{@code AuthService} 用它决定
     * 新用户是否直接启用；公开受理体的 {@code pendingReview} 也是这一刻的开关，
     * 新建和撞邮箱回同一个值。
     */
    static final Map<String, String> INEFFECTIVE_NOTES = ineffectiveNotes();

    private static Map<String, String> ineffectiveNotes() {
        Map<String, String> notes = new LinkedHashMap<>();
        notes.put("site_name",
                "只读，运行时不读取。站名写死在导航栏与页脚（KLEARVOY）、"
                        + "app/layout.tsx 的 metadata（title、applicationName）"
                        + "和 app/shared-metadata.ts 的 siteName（Klearvoy Hardware）。"
                        + "这里显示的是设置表里的记录，改它不会改变前台站名。");
        notes.put("site_description",
                "只读，运行时不读取。首页副标题与页脚简介来自各语言包"
                        + "（home.heroSubtitle、footer.description）；"
                        + "全站 SEO 描述写死在 app/layout.tsx 的 metadata.description，"
                        + "各页描述来自语言包的 metaDescription。"
                        + "这里显示的是设置表里的记录，改它不会改变前台文案或 SEO。");
        notes.put("contact_email",
                "只读，运行时不读取。联系邮箱写死为 info@klearvoy.com："
                        + "页脚 components/layout/Footer.tsx、联系页 app/contact/ContactClient.tsx、"
                        + "根布局 JSON-LD，以及各语言包隐私政策正文。"
                        + "这里显示的是设置表里的记录，改它不会改变前台邮箱。");
        notes.put("contact_phone",
                "只读，运行时不读取。电话与 WhatsApp 写死为 +86 198 7859 9413"
                        + "（wa.me/8619878599413）：页脚 Footer.tsx、联系页 ContactClient.tsx、"
                        + "根布局 JSON-LD 的 contactPoint.telephone。"
                        + "这里显示的是设置表里的记录，改它不会改变前台号码。");
        notes.put("contact_address",
                "只读，运行时不读取。联系页与页脚地址来自各语言包的 contact.address；"
                        + "结构化地址写死在 app/layout.tsx 的 JSON-LD PostalAddress。"
                        + "这里显示的是设置表里的记录，改它不会改变前台地址。");
        notes.put("jwt_expiration_hours",
                "只读，运行时不读取。令牌寿命来自 application.yml 的 jwt.expiration"
                        + "（JwtUtils 读取，默认 86400000 毫秒，即 24 小时）；"
                        + "绝对会话上限是 jwt.absolute-expiration（默认 7 天）。"
                        + "这里显示的是设置表里的记录，改它不会改变令牌寿命。");
        notes.put("upload_max_size_mb",
                "只读，运行时不读取。容器上限来自 application.yml 的"
                        + " spring.servlet.multipart.max-file-size 与 max-request-size（默认 500MB）；"
                        + "业务上限写死在 FileService（图片 10MB、视频 500MB、文档 50MB）。"
                        + "这里显示的是设置表里的记录，改它不会改变上传大小。");
        notes.put("product_max_images",
                "只读，运行时不读取。产品图片张数由产品表单 FileUpload 的 maxFiles 决定（当前写死为 10）。"
                        + "这里显示的是设置表里的记录，改它不会改变可上传张数。");
        notes.put("upload_allowed_types",
                "只读，运行时不读取，也不会接入 FileService 白名单。允许的扩展名按业务类型写死在 FileService："
                        + "图片 jpg、jpeg、png、gif、webp；视频 mp4、avi、mov、wmv、flv；"
                        + "文档 pdf、doc、docx、xls、xlsx、ppt、pptx、txt。"
                        + "这里显示的是设置表里的记录。");
        return Collections.unmodifiableMap(notes);
    }

    private final SystemSettingRepository repository;
    private final OperationLogService logService;

    public SystemSettingService(SystemSettingRepository repository, OperationLogService logService) {
        this.repository = repository;
        this.logService = logService;
    }

    @PostConstruct
    public void initDefaultSettings() {
        if (repository.count() > 0) return;

        List<SystemSetting> defaults = new ArrayList<>();

        // SITE group。这五项没有读取方，描述写明真实来源；batchUpdate 会拒绝写回。
        defaults.add(createSetting("site_name", "Klearvoy", "STRING", "SITE", "网站名称",
                INEFFECTIVE_NOTES.get("site_name")));
        defaults.add(createSetting("site_description", "高端五金家具制造商", "STRING", "SITE", "网站描述",
                INEFFECTIVE_NOTES.get("site_description")));
        defaults.add(createSetting("contact_email", "info@klearvoy.com", "STRING", "SITE", "联系邮箱",
                INEFFECTIVE_NOTES.get("contact_email")));
        defaults.add(createSetting("contact_phone", "+86 19878599413", "STRING", "SITE", "联系电话",
                INEFFECTIVE_NOTES.get("contact_phone")));
        defaults.add(createSetting("contact_address", "广东省佛山市", "STRING", "SITE", "公司地址",
                INEFFECTIVE_NOTES.get("contact_address")));

        // UPLOAD group。这三项没有读取方，描述写明真实来源；batchUpdate 会拒绝写回。
        defaults.add(createSetting("upload_max_size_mb", "500", "NUMBER", "UPLOAD", "最大上传大小(MB)",
                INEFFECTIVE_NOTES.get("upload_max_size_mb")));
        defaults.add(createSetting("product_max_images", "10", "NUMBER", "UPLOAD", "产品最大图片数",
                INEFFECTIVE_NOTES.get("product_max_images")));
        defaults.add(createSetting("upload_allowed_types", "jpg,jpeg,png,gif,webp,svg,pdf,doc,docx,xls,xlsx", "STRING", "UPLOAD", "允许的文件类型",
                INEFFECTIVE_NOTES.get("upload_allowed_types")));

        // SECURITY group。registration_approval 由 AuthService 读取，保持可编辑。
        defaults.add(createSetting("registration_approval", "true", "BOOLEAN", "SECURITY", "注册需审核", "新用户注册后是否需要管理员审核启用"));
        defaults.add(createSetting("jwt_expiration_hours", "24", "NUMBER", "SECURITY", "JWT 过期时间(小时)",
                INEFFECTIVE_NOTES.get("jwt_expiration_hours")));

        repository.saveAll(defaults);
    }

    public SettingsResponse getAll(String group) {
        List<SystemSetting> settings;
        if (group != null && !group.isBlank()) {
            settings = repository.findBySettingGroup(group.toUpperCase());
        } else {
            settings = repository.findAll();
        }

        Map<String, List<SettingsResponse.SettingItem>> groups = settings.stream()
                .map(this::toItem)
                .collect(Collectors.groupingBy(
                        SettingsResponse.SettingItem::getGroup,
                        LinkedHashMap::new,
                        Collectors.toList()
                ));

        return new SettingsResponse(groups);
    }

    public Optional<SystemSetting> getByKey(String key) {
        return repository.findBySettingKey(key);
    }

    public String getValue(String key, String defaultValue) {
        return repository.findBySettingKey(key)
                .map(SystemSetting::getSettingValue)
                .orElse(defaultValue);
    }

    /**
     * 批量更新已存在的设置。不存在的 key 仍静默跳过。
     *
     * <p>payload 里只要出现 {@link #INEFFECTIVE_NOTES} 中的 key，整批拒绝、一行都不写。
     * 不做成「跳过这几项、其余照写」：那样调用方会把 200 当成「改过的都生效了」。
     *
     * <p>类型为 BOOLEAN 的项只接受 {@code true}/{@code false}（忽略大小写，允许两端空白），
     * 落库收成小写。其它值同样整批拒绝（{@link BusinessException}，全局处理映射为 HTTP 400）。
     */
    @Transactional
    public SettingsResponse batchUpdate(Map<String, String> updates) {
        rejectIneffectiveWrites(updates);
        Map<String, SystemSetting> existing = new LinkedHashMap<>();
        for (String key : updates.keySet()) {
            repository.findBySettingKey(key).ifPresent(setting -> existing.put(key, setting));
        }
        rejectInvalidBooleanWrites(updates, existing);
        for (Map.Entry<String, String> entry : updates.entrySet()) {
            SystemSetting setting = existing.get(entry.getKey());
            if (setting == null) {
                continue;
            }
            setting.setSettingValue(valueToStore(setting, entry.getValue()));
            repository.save(setting);
        }
        logService.logAfterCommit("UPDATE", "SETTING", null, null, "更新系统设置 (" + updates.size() + " 项)");
        return getAll(null);
    }

    /**
     * BOOLEAN 只收明确的 true/false。非法值在任何 {@code save} 之前抛出，所以同一次请求里的
     * 其它项也不会落库。
     */
    private void rejectInvalidBooleanWrites(Map<String, String> updates, Map<String, SystemSetting> existing) {
        List<String> invalid = new ArrayList<>();
        for (Map.Entry<String, String> entry : updates.entrySet()) {
            SystemSetting setting = existing.get(entry.getKey());
            if (setting == null || !isBooleanType(setting.getSettingType())) {
                continue;
            }
            if (canonicalBoolean(entry.getValue()) == null) {
                invalid.add(entry.getKey());
            }
        }
        if (invalid.isEmpty()) {
            return;
        }
        Collections.sort(invalid);
        throw new BusinessException(
                "BOOLEAN 设置只能是 true 或 false（本次未写入任何项）：" + String.join("、", invalid));
    }

    private static String valueToStore(SystemSetting setting, String raw) {
        if (!isBooleanType(setting.getSettingType())) {
            return raw;
        }
        return canonicalBoolean(raw);
    }

    private static boolean isBooleanType(String type) {
        return type != null && "BOOLEAN".equalsIgnoreCase(type);
    }

    /**
     * @return 小写 {@code true}/{@code false}；不是明确布尔值时返回 {@code null}（含 null、空白、yes/1/on）
     */
    private static String canonicalBoolean(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        if ("true".equalsIgnoreCase(trimmed)) {
            return "true";
        }
        if ("false".equalsIgnoreCase(trimmed)) {
            return "false";
        }
        return null;
    }

    private void rejectIneffectiveWrites(Map<String, String> updates) {
        List<String> blocked = updates.keySet().stream()
                .filter(INEFFECTIVE_NOTES::containsKey)
                .sorted()
                .toList();
        if (blocked.isEmpty()) {
            return;
        }
        String notes = blocked.stream()
                .map(INEFFECTIVE_NOTES::get)
                .collect(Collectors.joining(" "));
        throw new BusinessException(
                "拒绝写回不生效的设置（本次未写入任何项）：" + String.join("、", blocked) + "。" + notes);
    }

    private SystemSetting createSetting(String key, String value, String type, String group, String label, String description) {
        SystemSetting s = new SystemSetting();
        s.setSettingKey(key);
        s.setSettingValue(value);
        s.setSettingType(type);
        s.setSettingGroup(group);
        s.setLabel(label);
        s.setDescription(description);
        return s;
    }

    private SettingsResponse.SettingItem toItem(SystemSetting entity) {
        SettingsResponse.SettingItem item = new SettingsResponse.SettingItem();
        item.setKey(entity.getSettingKey());
        item.setValue(entity.getSettingValue());
        item.setType(entity.getSettingType());
        item.setGroup(entity.getSettingGroup());
        item.setLabel(entity.getLabel());
        // 旧库里的描述仍是「改这里就会生效」。读出时换成真实来源，不依赖再次跑种子。
        String sourceNote = INEFFECTIVE_NOTES.get(entity.getSettingKey());
        item.setDescription(sourceNote != null ? sourceNote : entity.getDescription());
        item.setUpdatedAt(entity.getUpdatedAt());
        return item;
    }
}
