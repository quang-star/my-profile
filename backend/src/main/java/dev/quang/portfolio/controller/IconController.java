package dev.quang.portfolio.controller;

import dev.quang.portfolio.service.IconCacheService;
import dev.quang.portfolio.service.IconCacheService.RateLimitExceededException;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/public/icons")
public class IconController {

    private static final MediaType IMAGE_SVG_XML = MediaType.valueOf("image/svg+xml;charset=UTF-8");

    private final IconCacheService iconCacheService;

    public IconController(IconCacheService iconCacheService) {
        this.iconCacheService = iconCacheService;
    }

    @GetMapping("/search")
    public ResponseEntity<Map<String, Object>> searchIcons(
            @RequestParam(name = "q", defaultValue = "") String query,
            @RequestParam(name = "limit", defaultValue = "24") int limit,
            HttpServletRequest request
    ) {
        try {
            List<String> icons = iconCacheService.searchIcons(query, limit, extractClientIp(request));
            return ResponseEntity.ok(Map.of("icons", icons));
        } catch (RateLimitExceededException ex) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .header("Retry-After", "60")
                    .body(Map.of("error", ex.getMessage()));
        }
    }

    @GetMapping("/{prefix}/{name}")
    public ResponseEntity<String> getIcon(
            @PathVariable String prefix,
            @PathVariable String name,
            HttpServletRequest request
    ) {
        Optional<String> svgOpt;
        try {
            svgOpt = iconCacheService.getOrFetchSvg(prefix, name, extractClientIp(request));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().build();
        } catch (RateLimitExceededException ex) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .header("Retry-After", "60")
                    .build();
        }

        if (svgOpt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        return ResponseEntity.ok()
                .contentType(IMAGE_SVG_XML)
                .cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
                .header("X-Content-Type-Options", "nosniff")
                .body(svgOpt.get());
    }

    private static String extractClientIp(HttpServletRequest req) {
        String forwarded = req.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            int comma = forwarded.indexOf(',');
            String first = comma > 0 ? forwarded.substring(0, comma) : forwarded;
            String trimmed = first.trim();
            if (!trimmed.isEmpty()) {
                return trimmed;
            }
        }
        String realIp = req.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        return req.getRemoteAddr();
    }
}
