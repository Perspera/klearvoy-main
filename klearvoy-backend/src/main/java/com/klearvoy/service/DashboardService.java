package com.klearvoy.service;

import com.klearvoy.dto.response.DashboardSummaryResponse;
import com.klearvoy.repository.ContactRepository;
import com.klearvoy.repository.ProductRepository;
import com.klearvoy.repository.SeriesRepository;
import com.klearvoy.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * KV-20：仪表盘总数 + 近 6 个月趋势。所有数字由数据库 count/group by 得出，
 * 不再拉取最多 500 条明细在浏览器里数。
 */
@Service
@RequiredArgsConstructor
public class DashboardService {

    private final ProductRepository productRepository;
    private final ContactRepository contactRepository;
    private final UserRepository userRepository;
    private final SeriesRepository seriesRepository;

    public DashboardSummaryResponse summary() {
        YearMonth current = YearMonth.from(LocalDate.now());
        YearMonth first = current.minusMonths(5);
        LocalDateTime from = first.atDay(1).atStartOfDay();

        Map<String, long[]> byMonth = new HashMap<>();
        collect(productRepository.countMonthlyActive(from), byMonth, 0);
        collect(contactRepository.countMonthly(from), byMonth, 1);
        collect(userRepository.countMonthly(from), byMonth, 2);

        List<DashboardSummaryResponse.DashboardMonthPoint> trend = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            YearMonth ym = first.plusMonths(i);
            long[] counts = byMonth.getOrDefault(ym.toString(), new long[3]);
            trend.add(new DashboardSummaryResponse.DashboardMonthPoint(
                    ym.toString(), counts[0], counts[1], counts[2]));
        }

        DashboardSummaryResponse.DashboardMonthPoint thisMonth = trend.get(trend.size() - 1);
        DashboardSummaryResponse response = new DashboardSummaryResponse();
        response.setProducts(productRepository.countActive());
        response.setContacts(contactRepository.count());
        response.setUsers(userRepository.count());
        response.setSeries(seriesRepository.count());
        response.setProductsThisMonth(thisMonth.getProducts());
        response.setContactsThisMonth(thisMonth.getContacts());
        response.setUsersThisMonth(thisMonth.getUsers());
        response.setTrend(trend);
        return response;
    }

    private static void collect(List<Object[]> rows, Map<String, long[]> byMonth, int index) {
        for (Object[] row : rows) {
            int year = ((Number) row[0]).intValue();
            int month = ((Number) row[1]).intValue();
            long count = ((Number) row[2]).longValue();
            String key = YearMonth.of(year, month).toString();
            byMonth.computeIfAbsent(key, ignored -> new long[3])[index] += count;
        }
    }
}
