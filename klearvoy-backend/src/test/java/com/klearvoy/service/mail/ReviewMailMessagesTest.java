package com.klearvoy.service.mail;

import com.klearvoy.entity.User;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ReviewMailMessagesTest {

    @Test
    @DisplayName("同一逻辑键哈希稳定，不同收件人或方向不会撞车")
    void dedupeKey_isStableAndSeparatesRecipients() {
        assertEquals(ReviewMailMessages.pendingReviewKey(3L, "A@x.com"),
                ReviewMailMessages.pendingReviewKey(3L, " a@x.com "));
        assertEquals(64, ReviewMailMessages.pendingReviewKey(3L, "a@x.com").length());
        assertFalse(ReviewMailMessages.pendingReviewKey(3L, "a@x.com")
                .equals(ReviewMailMessages.pendingReviewKey(3L, "b@x.com")));
        assertFalse(ReviewMailMessages.statusKey(3L, true, "t1")
                .equals(ReviewMailMessages.statusKey(3L, false, "t1")));
    }

    @Test
    @DisplayName("信里不出现口令，未填字段有占位")
    void bodies_omitPasswordAndFillBlanks() {
        User user = new User();
        user.setId(1L);
        user.setName(" 采购商 ");
        user.setEmail("buyer@example.com");
        user.setPassword("encoded-secret");

        String pending = ReviewMailMessages.pendingReviewBody(user);
        String enabled = ReviewMailMessages.enabledBody(user);
        String disabled = ReviewMailMessages.disabledBody(user);

        assertFalse(pending.contains("encoded-secret"));
        assertFalse(enabled.contains("encoded-secret"));
        assertFalse(disabled.contains("encoded-secret"));
        assertTrue(pending.contains("buyer@example.com"));
        assertTrue(pending.contains("（未填）"));
        assertTrue(enabled.contains("采购商"));
        assertTrue(enabled.contains("approved"));
        assertTrue(disabled.contains("disabled"));
        assertFalse(disabled.contains("原因"));
    }
}
