
package com.klearvoy.service;

import com.klearvoy.dto.request.LoginRequest;
import com.klearvoy.dto.request.RegisterRequest;
import com.klearvoy.dto.response.LoginResponse;
import com.klearvoy.dto.response.UserResponse;
import com.klearvoy.entity.User;
import com.klearvoy.exception.BusinessException;
import com.klearvoy.exception.ResourceNotFoundException;
import com.klearvoy.repository.UserRepository;
import com.klearvoy.util.JwtUtils;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtils jwtUtils;
    private final AuthenticationManager authenticationManager;
    private final OperationLogService logService;

    public AuthService(UserRepository userRepository, PasswordEncoder passwordEncoder,
                      JwtUtils jwtUtils, AuthenticationManager authenticationManager,
                      OperationLogService logService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtUtils = jwtUtils;
        this.authenticationManager = authenticationManager;
        this.logService = logService;
    }

    public UserResponse register(RegisterRequest request) {
        if (userRepository.existsByEmail(request.getEmail())) {
            throw new BusinessException("EMAIL_ALREADY_EXISTS");
        }

        User user = new User();
        user.setEmail(request.getEmail());
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.setName(request.getName());
        user.setPhone(request.getPhone());
        user.setCompany(request.getCompany());
        user.setCountry(request.getCountry());
        user.setPosition(request.getPosition());
        user.setSourceChannel(request.getSource());
        user.setRole("USER");
        user.setEnabled(false);

        User savedUser = userRepository.save(user);
        logService.log("REGISTER", "USER", savedUser.getId(), savedUser.getName(),
                "新用户注册：" + savedUser.getEmail());
        return convertToUserResponse(savedUser);
    }

    public LoginResponse login(LoginRequest request) {
        Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.getEmail(), request.getPassword())
        );

        SecurityContextHolder.getContext().setAuthentication(authentication);
        User user = (User) authentication.getPrincipal();

        String jwt = jwtUtils.generateTokenWithRole(user, user.getRole());

        logService.log("LOGIN", "USER", user.getId(), user.getName(),
                "用户登录：" + user.getEmail());
        return new LoginResponse(jwt, convertToUserResponse(user));
    }

    public UserResponse getCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new ResourceNotFoundException("用户未登录");
        }
        
        User user = (User) authentication.getPrincipal();
        return convertToUserResponse(user);
    }

    public UserResponse getUserById(Long id) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("用户", "id", id));
        return convertToUserResponse(user);
    }

    public List<UserResponse> getAllUsers() {
        return userRepository.findAll().stream()
                .map(this::convertToUserResponse)
                .collect(java.util.stream.Collectors.toList());
    }

    public UserResponse updateUserStatus(Long id, Boolean enabled) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("用户", "id", id));
        user.setEnabled(enabled);
        User saved = userRepository.save(user);
        logService.log("UPDATE", "USER", saved.getId(), saved.getName(),
                (enabled ? "启用" : "禁用") + "用户：" + saved.getName() + " (" + saved.getEmail() + ")");
        return convertToUserResponse(saved);
    }

    public UserResponse updateUserRole(Long id, String role) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("用户", "id", id));
        user.setRole(role);
        User saved = userRepository.save(user);
        logService.log("UPDATE", "USER", saved.getId(), saved.getName(),
                "变更用户角色：" + saved.getName() + " → " + role);
        return convertToUserResponse(saved);
    }

    private UserResponse convertToUserResponse(User user) {
        UserResponse resp = new UserResponse();
        resp.setId(user.getId());
        resp.setEmail(user.getEmail());
        resp.setName(user.getName());
        resp.setPhone(user.getPhone());
        resp.setCompany(user.getCompany());
        resp.setCountry(user.getCountry());
        resp.setPosition(user.getPosition());
        resp.setSourceChannel(user.getSourceChannel());
        resp.setRole(user.getRole());
        resp.setEnabled(user.getEnabled());
        resp.setCreatedAt(user.getCreatedAt());
        return resp;
    }
}
