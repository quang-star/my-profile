package dev.quang.portfolio;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.quang.portfolio.entity.CachedIconEntity;
import dev.quang.portfolio.repository.CachedIconRepository;
import dev.quang.portfolio.service.IconCacheService;
import dev.quang.portfolio.service.TiptapDocumentSanitizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class TiptapDocumentSanitizerTest {

    private final TiptapDocumentSanitizer sanitizer = new TiptapDocumentSanitizer();

    @Test
    void stripsJavascriptAndDataLinksWhileKeepingText() {
        Map<String, Object> rawDoc = Map.of(
                "type", "doc",
                "content", List.of(Map.of(
                        "type", "paragraph",
                        "content", List.of(
                                Map.of(
                                        "type", "text",
                                        "text", "Click Evil",
                                        "marks", List.of(
                                                Map.of("type", "link", "attrs", Map.of("href", "javascript:alert(1)")),
                                                Map.of("type", "bold")
                                        )
                                ),
                                Map.of(
                                        "type", "text",
                                        "text", "Safe Link",
                                        "marks", List.of(
                                                Map.of("type", "link", "attrs", Map.of("href", "https://github.com/quang-star"))
                                        )
                                )
                        )
                ))
        );

        Map<String, Object> clean = sanitizer.sanitizeDocument(rawDoc);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> content = (List<Map<String, Object>>) clean.get("content");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> inline = (List<Map<String, Object>>) content.get(0).get("content");

        assertThat(inline).hasSize(2);
        assertThat(inline.get(0).get("text")).isEqualTo("Click Evil");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> firstMarks = (List<Map<String, Object>>) inline.get(0).get("marks");
        assertThat(firstMarks).hasSize(1);
        assertThat(firstMarks.get(0).get("type")).isEqualTo("bold");

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> secondMarks = (List<Map<String, Object>>) inline.get(1).get("marks");
        assertThat(secondMarks.get(0).get("type")).isEqualTo("link");
    }

    @Test
    void dropsUnsafeImagesUnknownNodesAndCssInjections() {
        Map<String, Object> rawDoc = Map.of(
                "type", "doc",
                "content", List.of(
                        Map.of("type", "script", "content", List.of()),
                        Map.of("type", "image", "attrs", Map.of("src", "data:text/html,<script>alert(1)</script>")),
                        Map.of("type", "image", "attrs", Map.of("src", "/api/files/avatar.png", "width", "120px")),
                        Map.of(
                                "type", "boxBlock",
                                "attrs", Map.of("bgColor", "url(http://evil)", "borderColor", "#e4e4e7", "radius", 999),
                                "content", List.of(Map.of(
                                        "type", "paragraph",
                                        "content", List.of(Map.of(
                                                "type", "text",
                                                "text", "Styled",
                                                "marks", List.of(Map.of(
                                                        "type", "textStyle",
                                                        "attrs", Map.of(
                                                                "color", "red; background:url(x)",
                                                                "fontSize", "999px",
                                                                "fontFamily", "Inter; expression(alert(1))"
                                                        )
                                                ))
                                        ))
                                ))
                        )
                )
        );

        Map<String, Object> clean = sanitizer.sanitizeDocument(rawDoc);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> content = (List<Map<String, Object>>) clean.get("content");

        assertThat(content).hasSize(2);
        assertThat(content.get(0).get("type")).isEqualTo("image");
        @SuppressWarnings("unchecked")
        Map<String, Object> imgAttrs = (Map<String, Object>) content.get(0).get("attrs");
        assertThat(imgAttrs.get("src")).isEqualTo("/api/files/avatar.png");

        @SuppressWarnings("unchecked")
        Map<String, Object> boxAttrs = (Map<String, Object>) content.get(1).get("attrs");
        assertThat(boxAttrs).doesNotContainKey("bgColor");
        assertThat(boxAttrs.get("borderColor")).isEqualTo("#e4e4e7");
        assertThat(boxAttrs.get("radius")).isEqualTo(48);
    }

    @Test
    void validatesInlineIconsAndPrunesHallucinatedOnesDuringPrewarm() {
        CachedIconRepository repo = mock(CachedIconRepository.class);
        CachedIconEntity gh = new CachedIconEntity();
        gh.setIconKey("fa6-brands:github");
        gh.setPrefix("fa6-brands");
        gh.setIconName("github");
        gh.setSvgContent("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"1em\" height=\"1em\" aria-hidden=\"true\"><path d=\"M0 0\"/></svg>");
        when(repo.findById("fa6-brands:github")).thenReturn(Optional.of(gh));
        when(repo.findById("fa6-solid:does-not-exist-xyz")).thenReturn(Optional.empty());

        IconCacheService iconService = new IconCacheService(repo, new ObjectMapper()) {
            @Override
            protected Optional<String> fetchIconSvgFromRemote(String prefix, String name) {
                return Optional.empty();
            }
        };

        Map<String, Object> rawDoc = new LinkedHashMap<>();
        rawDoc.put("type", "doc");
        rawDoc.put("content", new ArrayList<>(List.of(Map.of(
                "type", "paragraph",
                "content", new ArrayList<>(List.of(
                        Map.of("type", "inlineIcon", "attrs", Map.of("name", "mail")),
                        Map.of("type", "inlineIcon", "attrs", Map.of("name", "fa6-brands:github")),
                        Map.of("type", "inlineIcon", "attrs", Map.of("name", "fa6-solid:does-not-exist-xyz")),
                        Map.of("type", "inlineIcon", "attrs", Map.of("name", "evil-prefix:payload")),
                        Map.of("type", "text", "text", "Contact")
                ))
        ))));

        Map<String, Object> clean = sanitizer.sanitizeDocument(rawDoc);
        sanitizer.prewarmAndPruneIcons(clean, iconService, 20);

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> content = (List<Map<String, Object>>) clean.get("content");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> inline = (List<Map<String, Object>>) content.get(0).get("content");

        assertThat(inline).hasSize(3);
        assertThat(inline.get(0).get("type")).isEqualTo("inlineIcon");
        assertThat(inline.get(1).get("type")).isEqualTo("inlineIcon");
        assertThat(inline.get(2).get("text")).isEqualTo("Contact");
    }

    @Test
    void sanitizesThemeAndRejectsUnsafeOgImage() {
        Map<String, Object> theme = sanitizer.sanitizeTheme(Map.of(
                "primaryColor", "#1d4ed8",
                "bgColor", "javascript:alert(1)",
                "fontScalePct", 999,
                "pageLayout", "a4",
                "ogImageUrl", "javascript:alert(1)"
        ));
        assertThat(theme.get("primaryColor")).isEqualTo("#1d4ed8");
        assertThat(theme).doesNotContainKey("bgColor");
        assertThat(theme.get("fontScalePct")).isEqualTo(140);
        assertThat(theme).doesNotContainKey("ogImageUrl");
    }
}
