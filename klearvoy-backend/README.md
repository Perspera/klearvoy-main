
# Klearvoy Backend

Spring Boot + MySQL 后端服务，提供用户认证和数据存储功能。

## 技术栈

- Java 21
- Spring Boot 3.2.0
- Spring Security
- JWT (JJWT)
- MySQL 8+

## 环境要求

- JDK 21+
- MySQL 8+
- Maven

## 快速开始

### 1. 创建数据库

```sql
CREATE DATABASE klearvoy_db CHARACTER SET utf8 COLLATE utf8_general_ci;
```

### 2. 配置数据库连接

编辑 `src/main/resources/application.yml`:

```yaml
spring:
  datasource:
    url: jdbc:mysql://localhost:3306/klearvoy_db?useSSL=false&serverTimezone=UTC&allowPublicKeyRetrieval=true&characterEncoding=utf8
    username: root
    password: your_password
```

### 3. 运行项目

```bash
cd klearvoy-backend
mvn spring-boot:run
```

## API 接口

### 注册

**POST** `/api/auth/register`

```json
{
  "email": "user@example.com",
  "password": "password123",
  "name": "张三",
  "phone": "13800138000",
  "company": "Klearvoy"
}
```

### 登录

**POST** `/api/auth/login`

```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

### 获取当前用户

**GET** `/api/auth/me`

需要在请求头中携带 JWT Token:
```
Authorization: Bearer <token>
```

## 项目结构

```
src/main/java/com/klearvoy/
├── KlearvoyBackendApplication.java  # 启动类
├── config/                          # 配置类
│   ├── SecurityConfig.java          # Spring Security 配置
│   ├── JwtAuthenticationFilter.java # JWT 过滤器
│   └── WebConfig.java               # Web 配置（CORS等）
├── controller/                      # 控制器
│   └── AuthController.java          # 认证接口
├── service/                         # 服务层
│   ├── AuthService.java             # 认证服务
│   └── CustomUserDetailsService.java # 用户详情服务
├── repository/                      # 数据访问层
│   └── UserRepository.java          # 用户数据访问
├── entity/                          # 实体类
│   └── User.java                    # 用户实体
├── dto/                             # 数据传输对象
│   ├── request/                     # 请求DTO
│   │   ├── LoginRequest.java
│   │   └── RegisterRequest.java
│   └── response/                    # 响应DTO
│       ├── ApiResponse.java
│       ├── LoginResponse.java
│       └── UserResponse.java
├── exception/                       # 异常处理
│   ├── BusinessException.java
│   ├── ResourceNotFoundException.java
│   └── GlobalExceptionHandler.java
└── util/                            # 工具类
    └── JwtUtils.java                # JWT 工具类
```
