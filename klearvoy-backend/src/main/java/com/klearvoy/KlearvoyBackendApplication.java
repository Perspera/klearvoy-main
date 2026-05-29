package com.klearvoy;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cache.annotation.EnableCaching;

@SpringBootApplication
@EnableCaching
public class KlearvoyBackendApplication {

    public static void main(String[] args) {
        SpringApplication.run(KlearvoyBackendApplication.class, args);
    }
}
