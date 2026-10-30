package com.klearvoy.service;

import com.klearvoy.dto.response.SettingsResponse;
import com.klearvoy.entity.SystemSetting;
import com.klearvoy.repository.SystemSettingRepository;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Collectors;

@Service
public class SystemSettingService {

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

        // SITE group
        defaults.add(createSetting("site_name", "Klearvoy", "STRING", "SITE", "网站名称", "前台展示的网站名称"));
        defaults.add(createSetting("site_description", "高端五金家具制造商", "STRING", "SITE", "网站描述", "SEO 描述和首页副标题"));
        defaults.add(createSetting("contact_email", "info@klearvoy.com", "STRING", "SITE", "联系邮箱", "显示在联系页面和页脚"));
        defaults.add(createSetting("contact_phone", "+86 19878599413", "STRING", "SITE", "联系电话", "WhatsApp 号码和联系电话"));
        defaults.add(createSetting("contact_address", "广东省佛山市", "STRING", "SITE", "公司地址", "显示在联系页面"));

        // UPLOAD group
        defaults.add(createSetting("upload_max_size_mb", "500", "NUMBER", "UPLOAD", "最大上传大小(MB)", "单个文件最大上传大小"));
        defaults.add(createSetting("product_max_images", "10", "NUMBER", "UPLOAD", "产品最大图片数", "每个产品最多上传的图片数量"));
        defaults.add(createSetting("upload_allowed_types", "jpg,jpeg,png,gif,webp,svg,pdf,doc,docx,xls,xlsx", "STRING", "UPLOAD", "允许的文件类型", "逗号分隔的扩展名列表"));

        // SECURITY group
        defaults.add(createSetting("registration_approval", "true", "BOOLEAN", "SECURITY", "注册需审核", "新用户注册后是否需要管理员审核启用"));
        defaults.add(createSetting("jwt_expiration_hours", "24", "NUMBER", "SECURITY", "JWT 过期时间(小时)", "登录令牌的有效时长"));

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

    @Transactional
    public SettingsResponse batchUpdate(Map<String, String> updates) {
        for (Map.Entry<String, String> entry : updates.entrySet()) {
            repository.findBySettingKey(entry.getKey()).ifPresent(setting -> {
                setting.setSettingValue(entry.getValue());
                repository.save(setting);
            });
        }
        logService.logAfterCommit("UPDATE", "SETTING", null, null, "更新系统设置 (" + updates.size() + " 项)");
        return getAll(null);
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
        item.setDescription(entity.getDescription());
        item.setUpdatedAt(entity.getUpdatedAt());
        return item;
    }
}
