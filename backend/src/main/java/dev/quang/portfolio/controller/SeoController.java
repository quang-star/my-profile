package dev.quang.portfolio.controller;

import dev.quang.portfolio.entity.PageEntity;
import dev.quang.portfolio.entity.UserEntity;
import dev.quang.portfolio.repository.PageRepository;
import dev.quang.portfolio.repository.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;
import org.springframework.web.util.UriUtils;

@RestController
@RequestMapping("/api/public")
public class SeoController {

    private static final MediaType XML_UTF8 = new MediaType("application", "xml", StandardCharsets.UTF_8);
    private static final MediaType TEXT_UTF8 = new MediaType("text", "plain", StandardCharsets.UTF_8);

    private final PageRepository pageRepository;
    private final UserRepository userRepository;

    public SeoController(PageRepository pageRepository, UserRepository userRepository) {
        this.pageRepository = pageRepository;
        this.userRepository = userRepository;
    }

    @GetMapping("/sitemap.xml")
    @Transactional(readOnly = true)
    public ResponseEntity<String> getSitemap(HttpServletRequest request) {
        String baseUrl = resolveBaseUrl(request);
        List<PageEntity> publicPages = pageRepository.findByVisibilityIgnoreCaseOrderByUpdatedAtDesc("PUBLIC");

        Set<String> ownerIds = new HashSet<>();
        for (PageEntity page : publicPages) {
            if (page.getOwnerId() != null) {
                ownerIds.add(page.getOwnerId());
            }
        }
        Map<String, UserEntity> activeUsers = new HashMap<>();
        for (UserEntity user : userRepository.findAllById(ownerIds)) {
            if ("ACTIVE".equalsIgnoreCase(user.getStatus())) {
                activeUsers.put(user.getId(), user);
            }
        }

        StringBuilder xml = new StringBuilder();
        xml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        xml.append("<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");

        Set<String> emittedUrls = new LinkedHashSet<>();
        String homeUrl = baseUrl + "/";
        emittedUrls.add(homeUrl);
        appendUrlEntry(xml, homeUrl, null, "daily", "1.0");

        for (PageEntity page : publicPages) {
            UserEntity owner = activeUsers.get(page.getOwnerId());
            if (owner == null || owner.getUsername() == null || owner.getUsername().isBlank()) {
                continue;
            }
            String encodedUsername = UriUtils.encodePathSegment(owner.getUsername(), StandardCharsets.UTF_8);
            String lastMod = page.getUpdatedAt() != null ? page.getUpdatedAt().toString() : null;

            if (page.isPrimary()) {
                String primaryUrl = baseUrl + "/@" + encodedUsername;
                if (emittedUrls.add(primaryUrl)) {
                    appendUrlEntry(xml, primaryUrl, lastMod, "weekly", "0.8");
                }
            }

            if (page.getSlug() != null && !page.getSlug().isBlank()) {
                String encodedSlug = UriUtils.encodePathSegment(page.getSlug(), StandardCharsets.UTF_8);
                String pageUrl = baseUrl + "/@" + encodedUsername + "/" + encodedSlug;
                if (emittedUrls.add(pageUrl)) {
                    appendUrlEntry(xml, pageUrl, lastMod, "weekly", "0.7");
                }
            }
        }

        xml.append("</urlset>\n");
        return ResponseEntity.ok().contentType(XML_UTF8).body(xml.toString());
    }

    @GetMapping("/robots.txt")
    public ResponseEntity<String> getRobots(HttpServletRequest request) {
        String baseUrl = resolveBaseUrl(request);
        String body = """
                User-agent: *
                Allow: /
                Disallow: /api/
                Disallow: /admin
                Disallow: /dashboard
                Disallow: /editor/
                Disallow: /login
                Disallow: /register
                Disallow: /forgot-password
                Disallow: /reset-password
                Disallow: /@*/edit
                Sitemap: %s/sitemap.xml
                """.formatted(baseUrl);
        return ResponseEntity.ok().contentType(TEXT_UTF8).body(body);
    }

    private static void appendUrlEntry(
            StringBuilder xml,
            String loc,
            String lastMod,
            String changeFreq,
            String priority
    ) {
        xml.append("  <url>\n");
        xml.append("    <loc>").append(escapeXml(loc)).append("</loc>\n");
        if (lastMod != null && !lastMod.isBlank()) {
            xml.append("    <lastmod>").append(escapeXml(lastMod)).append("</lastmod>\n");
        }
        xml.append("    <changefreq>").append(changeFreq).append("</changefreq>\n");
        xml.append("    <priority>").append(priority).append("</priority>\n");
        xml.append("  </url>\n");
    }

    private static String resolveBaseUrl(HttpServletRequest request) {
        try {
            return ServletUriComponentsBuilder.fromContextPath(request).build().toUriString();
        } catch (Exception ex) {
            return "";
        }
    }

    private static String escapeXml(String input) {
        return input
                .replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\"", "&quot;")
                .replace("'", "&apos;");
    }
}
