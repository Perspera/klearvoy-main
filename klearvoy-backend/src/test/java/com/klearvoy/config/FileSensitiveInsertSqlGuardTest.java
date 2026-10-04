package com.klearvoy.config;

import com.klearvoy.entity.FileRecord;
import com.klearvoy.repository.FileRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

import java.util.List;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 守卫（真实落库路径）：{@code files} 表 INSERT 时，Hibernate 发出的 SQL 里
 * {@code sensitive} 列名<b>必须被引用</b>（反引号或双引号），不能是裸列名。
 *
 * <p><b>为什么这不是普通的"存进去再读出来"测试</b>：{@code SENSITIVE} 只在 MySQL 上是保留字，
 * 而本仓库的 CI 跑在 H2（{@code MODE=MySQL}）上——H2 接受裸列名，所以"能存能读"在
 * 修复前后<b>都是绿的</b>，根本测不出缺陷。真正决定 MySQL 上成不成的，是
 * <b>Hibernate 发出去的那条 SQL 长什么样</b>。故本用例挂一个
 * {@link CapturingStatementInspector}，把真实 INSERT 原文抓下来，直接断言列名被引用。
 *
 * <p>修复前：{@code insert into files (..., sensitive, ...) values ...}（裸列名）→ 断言红。
 * <br>修复后：{@code insert into files (..., `sensitive`, ...) ...}（被引用）→ 断言绿。
 * 这与 MySQL 上的成败同构（H2 的引用符是双引号，MySQL 是反引号，两者都接受）。
 *
 * <p>用例自带清理：种子行用唯一 marker 标记，{@code @AfterEach} 按 marker 删干净。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
@TestPropertySource(properties = {
        "jwt.secret=test-secret-key-at-least-32-bytes-long-for-hs256!!",
        "spring.datasource.url=jdbc:h2:mem:klearvoy_reserved_word;MODE=MySQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "spring.sql.init.mode=never",
        // 挂上 SQL 抓取器：把 Hibernate 真正发给 JDBC 的 SQL 原文留下
        "spring.jpa.properties.hibernate.session_factory.statement_inspector="
                + "com.klearvoy.config.CapturingStatementInspector",
        "aliyun.oss.bucket-name=test-bucket",
        "aliyun.oss.access-key-id=test-key",
        "aliyun.oss.access-key-secret=test-secret"
})
@DisplayName("files INSERT 守卫：sensitive 列名必须被引用（否则 MySQL 1064）")
class FileSensitiveInsertSqlGuardTest {

    private static final String BUSINESS_TYPE = "reserved-word-guard";
    private static final String MARKER = "file-sensitive-insert-sql-it";

    @Autowired
    private FileRepository fileRepository;

    @PersistenceContext
    private EntityManager entityManager;

    @AfterEach
    void cleanup() {
        List<FileRecord> stale =
                fileRepository.findByBusinessTypeAndBusinessId(BUSINESS_TYPE, MARKER);
        if (!stale.isEmpty()) {
            fileRepository.deleteAll(stale);
        }
    }

    @Test
    @DisplayName("① 真实 INSERT 的列清单里 sensitive 必须被引用（裸列名 = MySQL 1064）")
    void insertSqlMustQuoteSensitiveColumn() {
        CapturingStatementInspector.clear();

        FileRecord saved = fileRepository.saveAndFlush(newRecord(true));
        assertNotNull(saved.getId(), "落库应生成主键——若这里抛异常，说明 INSERT 本身就没过");

        List<String> sqls = CapturingStatementInspector.snapshot();
        String insert = sqls.stream()
                .filter(s -> {
                    String lower = s.toLowerCase();
                    return lower.startsWith("insert") && lower.contains("files");
                })
                .findFirst()
                .orElse(null);

        assertNotNull(insert, "没有抓到 files 的 INSERT 语句。实际抓到的 SQL：" + sqls);

        Pattern quoted = Pattern.compile("[`\"]sensitive[`\"]", Pattern.CASE_INSENSITIVE);
        assertTrue(quoted.matcher(insert).find(),
                "Hibernate 发出的 INSERT 里 sensitive 列**没有被引用**（裸列名）。"
                        + "SENSITIVE 是 MySQL 保留字，裸列名会让 files 表所有 INSERT 报 ERROR 1064。\n"
                        + "修法：FileRecord.sensitive 上写 @Column(name = \"`sensitive`\", ...)。\n"
                        + "实际 SQL：" + insert);

        // 顺带证明"不是把 sensitive 整列丢了"——列必须真的在 INSERT 里
        assertTrue(insert.toLowerCase().contains("sensitive"),
                "INSERT 列清单里根本没有 sensitive 列，断言前提不成立。实际 SQL：" + insert);
    }

    @Test
    @DisplayName("② 往返一致性：写进去的 sensitive=true/false 必须原样读回（列没被错位/丢列）")
    void sensitiveValueRoundTrips() {
        FileRecord sensitiveRow = fileRepository.saveAndFlush(newRecord(true));
        FileRecord plainRow = fileRepository.saveAndFlush(newRecord(false));

        entityManager.clear();

        FileRecord reloadedSensitive = fileRepository.findById(sensitiveRow.getId()).orElseThrow();
        FileRecord reloadedPlain = fileRepository.findById(plainRow.getId()).orElseThrow();

        assertTrue(reloadedSensitive.getSensitive(), "sensitive=true 必须原样读回");
        assertFalse(reloadedPlain.getSensitive(), "sensitive=false 必须原样读回");
        assertNotNull(reloadedSensitive.getCreatedAt(), "@PrePersist 应写入 createdAt");
    }

    /** 一条满足 NOT NULL 约束的最小记录；marker 用于事后清理。 */
    private static FileRecord newRecord(boolean sensitive) {
        FileRecord record = new FileRecord();
        record.setOriginalName(sensitive ? "secrets.pdf" : "public.pdf");
        record.setFileName(sensitive ? "reserved-word-sensitive.pdf" : "reserved-word-plain.pdf");
        record.setFilePath("files/reserved-word-guard/" + (sensitive ? "sensitive" : "plain") + ".pdf");
        record.setFileType("application/pdf");
        record.setBusinessType(BUSINESS_TYPE);
        record.setBusinessId(MARKER);
        record.setFileSize(sensitive ? 2048L : 1024L);
        record.setSuffix("pdf");
        record.setSensitive(sensitive);
        return record;
    }
}
