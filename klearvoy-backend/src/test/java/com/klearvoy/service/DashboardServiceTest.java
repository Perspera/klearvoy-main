package com.klearvoy.service;

import com.klearvoy.dto.response.DashboardSummaryResponse;
import com.klearvoy.repository.ContactRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.YearMonth;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * KV-20：仪表盘聚合的总数与近 6 个月趋势。
 */
@ExtendWith(MockitoExtension.class)
class DashboardServiceTest {

    @Mock private ProductRepository productRepository;
    @Mock private ContactRepository contactRepository;
    @Mock private UserRepository userRepository;
    @Mock private SeriesRepository seriesRepository;

    @InjectMocks private DashboardService service;

    @Test
    @DisplayName("总数与本月新增来自 count，趋势固定 6 个月且按年月归并")
    void summaryAggregatesCountsAndTrend() {
        YearMonth current = YearMonth.now();
        when(productRepository.countActive()).thenReturn(11L);
        when(contactRepository.count()).thenReturn(7L);
        when(userRepository.count()).thenReturn(5L);
        when(seriesRepository.count()).thenReturn(3L);
        when(productRepository.countMonthlyActive(any())).thenReturn(List.<Object[]>of(
                new Object[]{current.getYear(), current.getMonthValue(), 2L}));
        when(contactRepository.countMonthly(any())).thenReturn(List.<Object[]>of(
                new Object[]{current.getYear(), current.getMonthValue(), 1L}));
        when(userRepository.countMonthly(any())).thenReturn(List.<Object[]>of());

        DashboardSummaryResponse summary = service.summary();

        assertEquals(11L, summary.getProducts());
        assertEquals(7L, summary.getContacts());
        assertEquals(5L, summary.getUsers());
        assertEquals(3L, summary.getSeries());
        assertEquals(6, summary.getTrend().size());
        DashboardSummaryResponse.DashboardMonthPoint last = summary.getTrend().get(5);
        assertEquals(current.toString(), last.getMonth());
        assertEquals(2L, summary.getProductsThisMonth());
        assertEquals(1L, summary.getContactsThisMonth());
        assertEquals(0L, summary.getUsersThisMonth());
    }
}
