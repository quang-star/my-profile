package dev.quang.portfolio;

import static org.junit.jupiter.api.Assertions.*;

import dev.quang.portfolio.security.ProductionSecretGuard;
import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.mock.env.MockEnvironment;

class ProductionSecretGuardTest {

    private static final String STRONG_JWT = "0123456789abcdef0123456789abcdef";
    private static final String STRONG_ADMIN = "Str0ng!AdminPass";
    private static final String STRONG_ENC = "enc-key-16-chars-long";

    @Test
    void allowsDefaultsOutsideProductionProfile() {
        MockEnvironment env = new MockEnvironment().withProperty("spring.profiles.active", "dev");
        env.setActiveProfiles("dev");
        ProductionSecretGuard guard = new ProductionSecretGuard(
                env,
                "change-this-super-secret",
                "admin123",
                "change-this"
        );
        assertDoesNotThrow(() -> guard.run(new DefaultApplicationArguments()));
    }

    @Test
    void rejectsWeakOrPlaceholderSecretsInProduction() {
        MockEnvironment prodEnv = new MockEnvironment();
        prodEnv.setActiveProfiles("prod");

        // Short JWT
        ProductionSecretGuard shortJwt = new ProductionSecretGuard(prodEnv, "too-short", STRONG_ADMIN, STRONG_ENC);
        assertThrows(IllegalStateException.class, () -> shortJwt.run(new DefaultApplicationArguments()));

        // Placeholder JWT
        ProductionSecretGuard placeholderJwt = new ProductionSecretGuard(
                prodEnv,
                "change-this-super-secret-jwt-key-minimum-32-characters-long",
                STRONG_ADMIN,
                STRONG_ENC
        );
        assertThrows(IllegalStateException.class, () -> placeholderJwt.run(new DefaultApplicationArguments()));

        // Default admin123
        ProductionSecretGuard defaultAdmin = new ProductionSecretGuard(prodEnv, STRONG_JWT, "admin123", STRONG_ENC);
        assertThrows(IllegalStateException.class, () -> defaultAdmin.run(new DefaultApplicationArguments()));

        // .env.example placeholder password
        ProductionSecretGuard envExampleAdmin = new ProductionSecretGuard(
                prodEnv,
                STRONG_JWT,
                "change_me_strong_password",
                STRONG_ENC
        );
        assertThrows(IllegalStateException.class, () -> envExampleAdmin.run(new DefaultApplicationArguments()));

        // Short encryption key
        ProductionSecretGuard shortEnc = new ProductionSecretGuard(prodEnv, STRONG_JWT, STRONG_ADMIN, "short");
        assertThrows(IllegalStateException.class, () -> shortEnc.run(new DefaultApplicationArguments()));

        // Placeholder encryption key
        ProductionSecretGuard placeholderEnc = new ProductionSecretGuard(
                prodEnv,
                STRONG_JWT,
                STRONG_ADMIN,
                "replace-with-strong-encryption-key"
        );
        assertThrows(IllegalStateException.class, () -> placeholderEnc.run(new DefaultApplicationArguments()));
    }

    @Test
    void allowsStrongSecretsInProduction() {
        MockEnvironment prodEnv = new MockEnvironment();
        prodEnv.setActiveProfiles("production");

        ProductionSecretGuard validBlankEnc = new ProductionSecretGuard(prodEnv, STRONG_JWT, STRONG_ADMIN, "");
        assertDoesNotThrow(() -> validBlankEnc.run(new DefaultApplicationArguments()));

        ProductionSecretGuard validWithEnc = new ProductionSecretGuard(prodEnv, STRONG_JWT, STRONG_ADMIN, STRONG_ENC);
        assertDoesNotThrow(() -> validWithEnc.run(new DefaultApplicationArguments()));
    }
}
