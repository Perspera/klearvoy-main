package com.klearvoy.service;

import com.klearvoy.dto.response.SettingsResponse;
import com.klearvoy.entity.SystemSetting;
import com.klearvoy.repository.SystemSettingRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Captor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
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
        SystemSetting s = setting("site_name", "Klearvoy", "STRING", "SITE");
        s.setLabel("网站名称");
        s.setDescription("前台展示的网站名称");
        s.setUpdatedAt(ts);
        when(repository.findBySettingGroup("SITE")).thenReturn(List.of(s));

        SettingsResponse.SettingItem item = service().getAll("SITE").getGroups().get("SITE").get(0);

        assertEquals("site_name", item.getKey());
        assertEquals("Klearvoy", item.getValue());
        assertEquals("STRING", item.getType());
        assertEquals("SITE", item.getGroup());
        assertEquals("网站名称", item.getLabel());
        assertEquals("前台展示的网站名称", item.getDescription());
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
        SystemSetting existing = setting("site_name", "old", "STRING", "SITE");
        when(repository.findBySettingKey("site_name")).thenReturn(Optional.of(existing));
        when(repository.findBySettingKey("typo_key")).thenReturn(Optional.empty());
        when(repository.findAll()).thenReturn(List.of(existing));

        Map<String, String> updates = new LinkedHashMap<>();
        updates.put("site_name", "new");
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
}
