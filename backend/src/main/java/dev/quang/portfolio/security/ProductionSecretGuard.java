package dev.quang.portfolio.security;

import java.util.Arrays;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ProductionSecretGuard implements ApplicationRunner {

    private final Environment environment;
    private final String jwtSecret;
    private final String adminPassword;
    private final String encryptionKey;

    public ProductionSecretGuard(
            Environment environment,
            @Value("${app.jwt.secret:}") String jwtSecret,
            @Value("${app.admin.password:}") String adminPassword,
            @Value("${app.encryption.key:}") String encryptionKey
    ) {
        this.environment = environment;
        this.jwtSecret = jwtSecret == null ? "" : jwtSecret;
        this.adminPassword = adminPassword == null ? "" : adminPassword;
        this.encryptionKey = encryptionKey == null ? "" : encryptionKey;
    }

    @Override
    public void run(ApplicationArguments args) {
        boolean isProd = Arrays.stream(environment.getActiveProfiles())
                .anyMatch(p -> "prod".equalsIgnoreCase(p) || "production".equalsIgnoreCase(p));
        if (!isProd) {
            return;
        }
        String trimmedJwt = jwtSecret.trim();
        if (trimmedJwt.length() < 32 || containsPlaceholder(trimmedJwt)) {
            throw new IllegalStateException(
                    "Refusing to start in production with weak or placeholder app.jwt.secret (must be >= 32 chars)"
            );
        }
        String trimmedAdminPass = adminPassword.trim();
        if (trimmedAdminPass.length() < 8
                || "admin123".equals(trimmedAdminPass)
                || containsPlaceholder(trimmedAdminPass)) {
            throw new IllegalStateException(
                    "Refusing to start in production with weak or placeholder app.admin.password"
            );
        }
        if (!encryptionKey.isBlank()) {
            String trimmedEncryption = encryptionKey.trim();
            if (trimmedEncryption.length() < 16 || containsPlaceholder(trimmedEncryption)) {
                throw new IllegalStateException(
                        "Refusing to start in production with weak or placeholder app.encryption.key"
                );
            }
        }
    }

    private static boolean containsPlaceholder(String value) {
        String lowered = value.toLowerCase(Locale.ROOT);
        return lowered.contains("change-this")
                || lowered.contains("change_me")
                || lowered.contains("change-me")
                || lowered.contains("replace-with");
    }
}
