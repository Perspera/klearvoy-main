package com.klearvoy;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableCaching
// V22 起需要定时任务：软删除产品的 30 天清理、审计日志的 12 个月归档。
// ⚠️ 同时修掉一个既有缺陷：`IpRateLimiter` / `LoginRateLimiter` 上早就写了 `@Scheduled`
// 清理内存里的计数桶，但项目此前**没有** `@EnableScheduling` ⇒ 那两个清理方法从未执行过
// （进程长跑时计数桶只增不减）。启用后它们才开始真正生效。
@EnableScheduling
public class KlearvoyBackendApplication {

    public static void main(String[] args) {
        SpringApplication.run(KlearvoyBackendApplication.class, args);
    }
}
