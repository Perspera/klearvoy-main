package com.klearvoy.service;

import com.klearvoy.dto.response.SettingsResponse;
import com.klearvoy.entity.SystemSetting;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.repository.SystemSettingRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Captor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * {@code SystemSettingService} 的行为钉桩（P3 欠账：该类此前零测试）。
 *
 * <p>全部依赖 mock 掉，**不加载 Spring 上下文**：{@code initDefaultSettings} 是
 * {@code @PostConstruct}，在真实容器（H2 + {@code ddl-auto=create-drop}）里会随上下文启动自动执行，
 * 若用 {@code @SpringBootTest} 去测它，"到底是被我调的、还是上下文启动时已经跑过"会混在一起。
 * 这里要测的恰恰是"方法本身调没调 repository"，所以把它与容器解耦。
 *
 * <p>守的是四件容易被"看着无害"的改动破坏的事：
 * <ol>
 *   <li>{@code initDefaultSettings} 的**幂等**（{@code count>0} 必须早退，重复插入会撞唯一约束）；</li>
 *   <li>{@code getAll} 的分组**顺序保真**（容器是 {@code LinkedHashMap}，改成 {@code HashMap} 会静默变序）；</li>
 *   <li>{@code getValue} 的**默认值回落**；</li>
 *   <li>{@code batchUpdate} 对不存在 key 的**静默跳过**（只更新已存在项，不新增、不报错）。</li>
 *   <li>九个没有读取方的种子（网站名称、描述、联系邮箱、电话、地址，以及 JWT 寿命、上传大小、
 *       产品图片张数、允许类型）**整批拒绝写回**；{@code registration_approval} 仍可写。</li>
 *   <li>类型为 BOOLEAN 的项只接受 {@code true}/{@code false}（忽略大小写、允许两端空白），
 *       其它值整批拒绝、不落库。拒绝走 {@code BusinessException}，由全局异常处理映射为 HTTP 400。</li>
 * </ol>
 */
@ExtendWith(MockitoExtension.class)
class SystemSettingServiceTest {

    @Mock
    private SystemSettingRepository repository;

    @Mock
    private OperationLogService logService;

    @Captor
    private ArgumentCaptor<Iterable<SystemSetting>> saveAllCaptor;

    private SystemSettingService service() {
        return new SystemSettingService(repository, logService);
    }

    /** 造一条设置实体；默认值可被单条用例覆盖。 */
    private SystemSetting setting(String key, String value, String type, String group) {
        SystemSetting s = new SystemSetting();
        s.setSettingKey(key);
        s.setSettingValue(value);
        s.setSettingType(type);
        s.setSettingGroup(group);
        s.setLabel("label-" + key);
        s.setDescription("desc-" + key);
        s.setUpdatedAt(LocalDateTime.of(2026, 1, 1, 0, 0));
        return s;
    }

    private long countGroup(List<SystemSetting> list, String group) {
        return list.stream().filter(s -> group.equals(s.getSettingGroup())).count();
    }

    // ==================== initDefaultSettings（@PostConstruct 幂等）====================

    @Test
    @DisplayName("initDefaultSettings：库非空 → 直接返回，一次 saveAll 都不调（幂等，重复插入会撞唯一约束）")
    void initDefaultSettings_whenNotEmpty_isNoOp() {
        when(repository.count()).thenReturn(3L);

        service().initDefaultSettings();

        verify(repository, never()).saveAll(any());
        verify(repository, never()).save(any());
    }

    @Test
    @DisplayName("initDefaultSettings：空库 → 恰好插入 10 条，分 3 组 SITE5 / UPLOAD3 / SECURITY2")
    void initDefaultSettings_whenEmpty_seedsTenInThreeGroups() {
        when(repository.count()).thenReturn(0L);

        service().initDefaultSettings();

        verify(repository, times(1)).saveAll(saveAllCaptor.capture());
        List<SystemSetting> saved = new ArrayList<>();
        saveAllCaptor.getValue().forEach(saved::add);

        assertEquals(10, saved.size(), "条数必须钉死：重复插入会因 setting_key 唯一约束整批失败");
        assertEquals(5, countGroup(saved, "SITE"), "SITE 组应恰好 5 条");
        assertEquals(3, countGroup(saved, "UPLOAD"), "UPLOAD 组应恰好 3 条");
        assertEquals(2, countGroup(saved, "SECURITY"), "SECURITY 组应恰好 2 条");
        assertEquals(10, saved.stream().map(SystemSetting::getSettingKey).distinct().count(),
                "key 必须唯一，否则 saveAll 会因唯一约束失败");
        assertTrue(saved.stream().allMatch(s -> s.getSettingValue() != null),
                "默认值不应为空（getValue 的回落只在未命中时生效，已存在的空值会原样透出）");
    }

    // ==================== getAll ====================

    @Test
    @DisplayName("getAll(非空 group)：大写化后按组查（传小写 site 也要命中）")
    void getAll_withGroup_uppercasesGroup() {
        when(repository.findBySettingGroup("SITE"))
                .thenReturn(List.of(setting("site_name", "Klearvoy", "STRING", "SITE")));

        SettingsResponse resp = service().getAll("site");

        verify(repository).findBySettingGroup("SITE");
        verify(repository, never()).findAll();
        assertTrue(resp.getGroups().containsKey("SITE"), "小写入参应被大写化后命中 SITE 分组");
    }

    @Test
    @DisplayName("getAll(null / 纯空白)：回落 findAll")
    void getAll_blankGroup_fallsBackToFindAll() {
        when(repository.findAll()).thenReturn(List.of(setting("site_name", "K", "STRING", "SITE")));

        service().getAll(null);
        service().getAll("   ");

        verify(repository, times(2)).findAll();
        verify(repository, never()).findBySettingGroup(anyString());
    }

    @Test
    @DisplayName("getAll：分组容器是 LinkedHashMap（顺序保真；改成 HashMap 会静默变序）")
    void getAll_preservesGroupOrder() {
        // 出现顺序 UPLOAD → SITE → SECURITY（与字母序不同，便于暴露乱序）
        when(repository.findAll()).thenReturn(List.of(
                setting("upload_max_size_mb", "500", "NUMBER", "UPLOAD"),
                setting("site_name", "Klearvoy", "STRING", "SITE"),
                setting("jwt_expiration_hours", "24", "NUMBER", "SECURITY")));

        Map<String, List<SettingsResponse.SettingItem>> groups = service().getAll(null).getGroups();

        assertInstanceOf(LinkedHashMap.class, groups,
                "分组容器必须是 LinkedHashMap：换成 HashMap 会静默改变分组顺序，设置页的分组顺序随之漂移");
        assertEquals(List.of("UPLOAD", "SITE", "SECURITY"), new ArrayList<>(groups.keySet()),
                "分组顺序必须与查询结果的出现顺序一致");
    }

    @Test
    @DisplayName("getAll：同组内条目顺序保真")
    void getAll_preservesItemOrderWithinGroup() {
        when(repository.findAll()).thenReturn(List.of(
                setting("b_key", "2", "STRING", "SITE"),
                setting("a_key", "1", "STRING", "SITE")));

        List<SettingsResponse.SettingItem> items = service().getAll(null).getGroups().get("SITE");

        assertEquals(List.of("b_key", "a_key"),
                items.stream().map(SettingsResponse.SettingItem::getKey).toList(),
                "同组内条目顺序应与查询结果一致");
    }

    @Test
    @DisplayName("getAll：字段映射完整（key/value/type/group/label/description/updatedAt）")
    void getAll_mapsAllFields() {
        LocalDateTime ts = LocalDateTime.of(2026, 1, 2, 3, 4, 5);
        SystemSetting s = setting("announcement", "hello", "STRING", "SITE");
        s.setLabel("公告");
        s.setDescription("顶部公告条");
        s.setUpdatedAt(ts);
        when(repository.findBySettingGroup("SITE")).thenReturn(List.of(s));

        SettingsResponse.SettingItem item = service().getAll("SITE").getGroups().get("SITE").get(0);

        assertEquals("announcement", item.getKey());
        assertEquals("hello", item.getValue());
        assertEquals("STRING", item.getType());
        assertEquals("SITE", item.getGroup());
        assertEquals("公告", item.getLabel());
        assertEquals("顶部公告条", item.getDescription());
        assertEquals(ts, item.getUpdatedAt(), "updatedAt 必须透传，否则前端无法展示\"最后修改时间\"");
    }

    // ==================== getValue ====================

    @Test
    @DisplayName("getValue：命中 → 返回库中值")
    void getValue_hit_returnsStoredValue() {
        when(repository.findBySettingKey("site_name"))
                .thenReturn(Optional.of(setting("site_name", "Klearvoy", "STRING", "SITE")));

        assertEquals("Klearvoy", service().getValue("site_name", "default"));
    }

    @Test
    @DisplayName("getValue：未命中 → 返回默认值")
    void getValue_miss_returnsDefault() {
        when(repository.findBySettingKey("nope")).thenReturn(Optional.empty());

        assertEquals("fallback", service().getValue("nope", "fallback"));
    }

    // ==================== batchUpdate ====================

    @Test
    @DisplayName("batchUpdate：只更新已存在 key，不存在的静默跳过（反证：2 个 key 只 save 1 次）")
    void batchUpdate_updatesOnlyExistingKeys() {
        SystemSetting existing = setting("announcement", "old", "STRING", "SITE");
        when(repository.findBySettingKey("announcement")).thenReturn(Optional.of(existing));
        when(repository.findBySettingKey("typo_key")).thenReturn(Optional.empty());
        when(repository.findAll()).thenReturn(List.of(existing));

        Map<String, String> updates = new LinkedHashMap<>();
        updates.put("announcement", "new");
        updates.put("typo_key", "whatever");

        SettingsResponse resp = service().batchUpdate(updates);

        // 反证：2 个 key 里 1 个不存在 → 只 save 1 次（既没新增，也没报错）
        verify(repository, times(1)).save(any(SystemSetting.class));
        verify(repository, never()).saveAll(any());
        assertEquals("new", existing.getSettingValue(), "存在的 key 必须真的被改值");
        verify(logService, times(1)).logAfterCommit(eq("UPDATE"), eq("SETTING"), isNull(), isNull(), contains("2 项"));
        // 返回值是全量（getAll(null) → findAll）
        verify(repository, times(1)).findAll();
        assertTrue(resp.getGroups().containsKey("SITE"), "返回的是全量设置，供前端整页刷新");
    }

    @Test
    @DisplayName("batchUpdate：全部 key 都不存在 → 一次 save 都不调，但审计日志仍记一条")
    void batchUpdate_allMissingKey_savesNothing() {
        when(repository.findBySettingKey("ghost")).thenReturn(Optional.empty());
        when(repository.findAll()).thenReturn(List.of());

        SettingsResponse resp = service().batchUpdate(Map.of("ghost", "x"));

        verify(repository, never()).save(any());
        verify(logService, times(1)).logAfterCommit(eq("UPDATE"), eq("SETTING"), isNull(), isNull(), anyString());
        assertTrue(resp.getGroups().isEmpty());
    }

    @ParameterizedTest(name = "batchUpdate 拒绝写回 {0}：点名真实来源，且不读库、不落库、不记审计")
    @ValueSource(strings = {
            "site_name",
            "site_description",
            "contact_email",
            "contact_phone",
            "contact_address",
            "jwt_expiration_hours",
            "upload_max_size_mb",
            "product_max_images",
            "upload_allowed_types"
    })
    void batchUpdate_rejectsIneffectiveKey(String key) {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service().batchUpdate(Map.of(key, "changed")));

        assertTrue(ex.getMessage().contains("拒绝写回不生效的设置（本次未写入任何项）"));
        assertTrue(ex.getMessage().contains(key));
        assertTrue(ex.getMessage().contains(sourceMarker(key)),
                "拒绝文案必须写明真实来源，而不是只说「不允许」：" + ex.getMessage());
        verify(repository, never()).findBySettingKey(anyString());
        verify(repository, never()).save(any());
        verify(logService, never()).logAfterCommit(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("batchUpdate：不生效项即使提交与种子相同的值也拒绝（拒绝发生在读库之前）")
    void batchUpdate_rejectsIneffectiveKeyEvenWhenValueUnchanged() {
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service().batchUpdate(Map.of("jwt_expiration_hours", "24")));

        assertTrue(ex.getMessage().contains("jwt.expiration"));
        verify(repository, never()).findBySettingKey(anyString());
        verify(repository, never()).save(any());
    }

    @Test
    @DisplayName("batchUpdate：不生效项与可编辑项混在一次请求里 → 整批不写（含 registration_approval）")
    void batchUpdate_mixedWithIneffectiveKey_writesNothing() {
        SystemSetting site = setting("announcement", "old", "STRING", "SITE");
        SystemSetting approval = setting("registration_approval", "true", "BOOLEAN", "SECURITY");
        Map<String, String> updates = new LinkedHashMap<>();
        updates.put("announcement", "new");
        updates.put("registration_approval", "false");
        updates.put("site_name", "新站名");
        updates.put("contact_email", "a@b.c");
        updates.put("upload_allowed_types", "exe");
        updates.put("jwt_expiration_hours", "1");

        BusinessException ex = assertThrows(BusinessException.class, () -> service().batchUpdate(updates));

        assertTrue(ex.getMessage().contains("本次未写入任何项"));
        assertTrue(ex.getMessage().contains("shared-metadata.ts"));
        assertTrue(ex.getMessage().contains("info@klearvoy.com"));
        assertTrue(ex.getMessage().contains("jwt.expiration"));
        assertTrue(ex.getMessage().contains("不会接入 FileService 白名单"));
        assertEquals("old", site.getSettingValue());
        assertEquals("true", approval.getSettingValue());
        verify(repository, never()).save(any());
        verify(repository, never()).findBySettingKey(anyString());
        verify(logService, never()).logAfterCommit(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("batchUpdate：registration_approval 仍可改，并与普通项一起落库")
    void batchUpdate_registrationApprovalRemainsWritable() {
        SystemSetting approval = setting("registration_approval", "true", "BOOLEAN", "SECURITY");
        SystemSetting site = setting("announcement", "old", "STRING", "SITE");
        when(repository.findBySettingKey("registration_approval")).thenReturn(Optional.of(approval));
        when(repository.findBySettingKey("announcement")).thenReturn(Optional.of(site));
        when(repository.findAll()).thenReturn(List.of(approval, site));

        Map<String, String> updates = new LinkedHashMap<>();
        updates.put("registration_approval", "false");
        updates.put("announcement", "new");

        service().batchUpdate(updates);

        assertEquals("false", approval.getSettingValue());
        assertEquals("new", site.getSettingValue());
        verify(repository, times(2)).save(any(SystemSetting.class));
        verify(logService).logAfterCommit(eq("UPDATE"), eq("SETTING"), isNull(), isNull(), contains("2 项"));
    }

    @ParameterizedTest(name = "batchUpdate：BOOLEAN 值 [{0}] 拒绝，不落库、不记审计")
    @ValueSource(strings = {"yes", "1", "on", "no", "off", "0", "", "   ", "maybe", "truee", "falsey"})
    void batchUpdate_rejectsNonBooleanLiteral(String value) {
        SystemSetting approval = setting("registration_approval", "true", "BOOLEAN", "SECURITY");
        when(repository.findBySettingKey("registration_approval")).thenReturn(Optional.of(approval));

        Map<String, String> updates = new LinkedHashMap<>();
        updates.put("registration_approval", value);

        BusinessException ex = assertThrows(BusinessException.class, () -> service().batchUpdate(updates));

        assertTrue(ex.getMessage().contains("registration_approval"), ex.getMessage());
        assertTrue(ex.getMessage().contains("true") && ex.getMessage().contains("false"), ex.getMessage());
        assertTrue(ex.getMessage().contains("本次未写入任何项"), ex.getMessage());
        assertEquals("true", approval.getSettingValue(), "拒绝之后内存里的旧值也不能被改掉");
        verify(repository, never()).save(any());
        verify(logService, never()).logAfterCommit(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("batchUpdate：BOOLEAN 值为 null → 拒绝，不落库")
    void batchUpdate_rejectsNullBoolean() {
        SystemSetting approval = setting("registration_approval", "true", "BOOLEAN", "SECURITY");
        when(repository.findBySettingKey("registration_approval")).thenReturn(Optional.of(approval));
        Map<String, String> updates = new LinkedHashMap<>();
        updates.put("registration_approval", null);

        BusinessException ex = assertThrows(BusinessException.class, () -> service().batchUpdate(updates));

        assertTrue(ex.getMessage().contains("registration_approval"), ex.getMessage());
        assertEquals("true", approval.getSettingValue());
        verify(repository, never()).save(any());
        verify(logService, never()).logAfterCommit(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("batchUpdate：非法 BOOLEAN 与合法字符串混在一次请求里 → 整批不写")
    void batchUpdate_invalidBoolean_writesNothing() {
        SystemSetting site = setting("announcement", "old", "STRING", "SITE");
        SystemSetting approval = setting("registration_approval", "true", "BOOLEAN", "SECURITY");
        when(repository.findBySettingKey("announcement")).thenReturn(Optional.of(site));
        when(repository.findBySettingKey("registration_approval")).thenReturn(Optional.of(approval));
        Map<String, String> updates = new LinkedHashMap<>();
        updates.put("announcement", "new");
        updates.put("registration_approval", "yes");

        BusinessException ex = assertThrows(BusinessException.class, () -> service().batchUpdate(updates));

        assertTrue(ex.getMessage().contains("本次未写入任何项"), ex.getMessage());
        assertEquals("old", site.getSettingValue());
        assertEquals("true", approval.getSettingValue());
        verify(repository, never()).save(any());
        verify(logService, never()).logAfterCommit(any(), any(), any(), any(), any());
    }

    @ParameterizedTest(name = "batchUpdate：BOOLEAN [{0}] 接受并落成 {1}")
    @CsvSource({
            "true, true",
            "TRUE, true",
            "False, false",
            "false, false"
    })
    void batchUpdate_acceptsBooleanLiteral(String input, String stored) {
        SystemSetting approval = setting("registration_approval", "true", "BOOLEAN", "SECURITY");
        when(repository.findBySettingKey("registration_approval")).thenReturn(Optional.of(approval));
        when(repository.findAll()).thenReturn(List.of(approval));

        service().batchUpdate(Map.of("registration_approval", input));

        assertEquals(stored, approval.getSettingValue());
        verify(repository).save(approval);
    }

    @Test
    @DisplayName("batchUpdate：BOOLEAN 两端空白收成小写 true/false")
    void batchUpdate_booleanTrimsAndLowercases() {
        SystemSetting approval = setting("registration_approval", "true", "BOOLEAN", "SECURITY");
        when(repository.findBySettingKey("registration_approval")).thenReturn(Optional.of(approval));
        when(repository.findAll()).thenReturn(List.of(approval));

        service().batchUpdate(Map.of("registration_approval", "  FALSE  "));

        assertEquals("false", approval.getSettingValue());
        verify(repository).save(approval);
    }

    @Test
    @DisplayName("batchUpdate：其它 BOOLEAN 项同样只接受 true/false")
    void batchUpdate_otherBooleanKey_rejectsJunk() {
        SystemSetting flag = setting("feature_flag", "true", "BOOLEAN", "SITE");
        when(repository.findBySettingKey("feature_flag")).thenReturn(Optional.of(flag));

        BusinessException ex = assertThrows(BusinessException.class,
                () -> service().batchUpdate(Map.of("feature_flag", "1")));

        assertTrue(ex.getMessage().contains("feature_flag"), ex.getMessage());
        assertEquals("true", flag.getSettingValue());
        verify(repository, never()).save(any());
        verify(logService, never()).logAfterCommit(any(), any(), any(), any(), any());
    }

    @Test
    @DisplayName("batchUpdate：STRING / NUMBER 不受 true/false 限制")
    void batchUpdate_nonBooleanAcceptsArbitraryString() {
        SystemSetting site = setting("announcement", "old", "STRING", "SITE");
        SystemSetting quota = setting("quota", "1", "NUMBER", "SITE");
        when(repository.findBySettingKey("announcement")).thenReturn(Optional.of(site));
        when(repository.findBySettingKey("quota")).thenReturn(Optional.of(quota));
        when(repository.findAll()).thenReturn(List.of(site, quota));
        Map<String, String> updates = new LinkedHashMap<>();
        updates.put("announcement", "yes");
        updates.put("quota", "12");

        service().batchUpdate(updates);

        assertEquals("yes", site.getSettingValue());
        assertEquals("12", quota.getSettingValue());
    }

    @Test
    @DisplayName("getAll：不生效项的描述换成真实来源，盖过库里的旧文案；registration_approval 原样")
    void getAll_ineffectiveKeysExplainRealSource() {
        SystemSetting name = setting("site_name", "Klearvoy", "STRING", "SITE");
        name.setDescription("前台展示的网站名称");
        SystemSetting description = setting("site_description", "旧描述", "STRING", "SITE");
        description.setDescription("SEO 描述和首页副标题");
        SystemSetting email = setting("contact_email", "info@klearvoy.com", "STRING", "SITE");
        email.setDescription("显示在联系页面和页脚");
        SystemSetting phone = setting("contact_phone", "+86 19878599413", "STRING", "SITE");
        phone.setDescription("WhatsApp 号码和联系电话");
        SystemSetting address = setting("contact_address", "广东省佛山市", "STRING", "SITE");
        address.setDescription("显示在联系页面");
        SystemSetting jwt = setting("jwt_expiration_hours", "48", "NUMBER", "SECURITY");
        jwt.setDescription("登录令牌的有效时长");
        SystemSetting size = setting("upload_max_size_mb", "500", "NUMBER", "UPLOAD");
        size.setDescription("单个文件最大上传大小");
        SystemSetting images = setting("product_max_images", "10", "NUMBER", "UPLOAD");
        images.setDescription("每个产品最多上传的图片数量");
        SystemSetting types = setting("upload_allowed_types", "svg", "STRING", "UPLOAD");
        types.setDescription("逗号分隔的扩展名列表");
        SystemSetting approval = setting("registration_approval", "true", "BOOLEAN", "SECURITY");
        approval.setDescription("新用户注册后是否需要管理员审核启用");
        when(repository.findAll()).thenReturn(List.of(
                name, description, email, phone, address, jwt, size, images, types, approval));

        Map<String, SettingsResponse.SettingItem> byKey = new HashMap<>();
        service().getAll(null).getGroups().values()
                .forEach(items -> items.forEach(item -> byKey.put(item.getKey(), item)));

        assertEquals("Klearvoy", byKey.get("site_name").getValue(), "表里的记录仍要展示，但不能再冒充运行时值");
        assertTrue(byKey.get("site_name").getDescription().contains("shared-metadata.ts"));
        assertFalse(byKey.get("site_name").getDescription().contains("前台展示的网站名称"));
        assertTrue(byKey.get("site_description").getDescription().contains("footer.description"));
        assertFalse(byKey.get("site_description").getDescription().contains("SEO 描述和首页副标题"));
        assertTrue(byKey.get("contact_email").getDescription().contains("info@klearvoy.com"));
        assertFalse(byKey.get("contact_email").getDescription().contains("显示在联系页面和页脚"));
        assertTrue(byKey.get("contact_phone").getDescription().contains("8619878599413"));
        assertFalse(byKey.get("contact_phone").getDescription().contains("WhatsApp 号码和联系电话"));
        assertTrue(byKey.get("contact_address").getDescription().contains("contact.address"));
        assertFalse(byKey.get("contact_address").getDescription().contains("显示在联系页面"));
        assertEquals("48", byKey.get("jwt_expiration_hours").getValue(), "表里的记录仍要展示，但不能再冒充运行时值");
        assertTrue(byKey.get("jwt_expiration_hours").getDescription().contains("jwt.expiration"));
        assertFalse(byKey.get("jwt_expiration_hours").getDescription().contains("登录令牌的有效时长"));
        assertTrue(byKey.get("upload_max_size_mb").getDescription().contains("max-file-size"));
        assertTrue(byKey.get("upload_max_size_mb").getDescription().contains("FileService"));
        assertTrue(byKey.get("product_max_images").getDescription().contains("maxFiles"));
        assertTrue(byKey.get("upload_allowed_types").getDescription().contains("不会接入 FileService 白名单"));
        assertFalse(byKey.get("upload_allowed_types").getDescription().contains("逗号分隔的扩展名列表"));
        assertEquals("新用户注册后是否需要管理员审核启用", byKey.get("registration_approval").getDescription());
    }

    @Test
    @DisplayName("initDefaultSettings：不生效项的种子描述就是真实来源，而不是「改这里就会生效」")
    void initDefaultSettings_ineffectiveKeysCarrySourceNotes() {
        when(repository.count()).thenReturn(0L);

        service().initDefaultSettings();

        verify(repository).saveAll(saveAllCaptor.capture());
        Map<String, String> descriptions = new HashMap<>();
        saveAllCaptor.getValue().forEach(s -> descriptions.put(s.getSettingKey(), s.getDescription()));

        assertTrue(descriptions.get("site_name").contains("shared-metadata.ts"));
        assertFalse(descriptions.get("site_name").contains("前台展示的网站名称"));
        assertTrue(descriptions.get("site_description").contains("footer.description"));
        assertFalse(descriptions.get("site_description").contains("SEO 描述和首页副标题"));
        assertTrue(descriptions.get("contact_email").contains("info@klearvoy.com"));
        assertFalse(descriptions.get("contact_email").contains("显示在联系页面和页脚"));
        assertTrue(descriptions.get("contact_phone").contains("8619878599413"));
        assertFalse(descriptions.get("contact_phone").contains("WhatsApp 号码和联系电话"));
        assertTrue(descriptions.get("contact_address").contains("contact.address"));
        assertFalse(descriptions.get("contact_address").contains("显示在联系页面"));
        assertTrue(descriptions.get("jwt_expiration_hours").contains("jwt.expiration"));
        assertTrue(descriptions.get("upload_max_size_mb").contains("max-file-size"));
        assertTrue(descriptions.get("product_max_images").contains("maxFiles"));
        assertTrue(descriptions.get("upload_allowed_types").contains("不会接入 FileService 白名单"));
        assertEquals("新用户注册后是否需要管理员审核启用", descriptions.get("registration_approval"));
    }

    private static String sourceMarker(String key) {
        return switch (key) {
            case "site_name" -> "shared-metadata.ts";
            case "site_description" -> "footer.description";
            case "contact_email" -> "info@klearvoy.com";
            case "contact_phone" -> "8619878599413";
            case "contact_address" -> "contact.address";
            case "jwt_expiration_hours" -> "jwt.expiration";
            case "upload_max_size_mb" -> "max-file-size";
            case "product_max_images" -> "maxFiles";
            case "upload_allowed_types" -> "不会接入 FileService 白名单";
            default -> throw new IllegalArgumentException(key);
        };
    }
}
