package dev.quang.portfolio;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import dev.quang.portfolio.dto.AiDtos.BuildPageRequest;
import dev.quang.portfolio.dto.AiDtos.ParseCvRequest;
import dev.quang.portfolio.dto.AiDtos.ParseCvResponse;
import dev.quang.portfolio.dto.AiDtos.TranslateDocRequest;
import dev.quang.portfolio.repository.SystemSettingRepository;
import dev.quang.portfolio.security.SecretCryptoService;
import dev.quang.portfolio.service.AiCvParserService;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

class AiCvParserServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private HttpServer server;

    @AfterEach
    void tearDown() {
        if (server != null) {
            server.stop(0);
        }
    }

    private AiCvParserService createService(Function<String, MockRouterResponse> handler) throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/chat/completions", exchange -> handleExchange(exchange, handler));
        server.start();

        SystemSettingRepository settingRepository = mock(SystemSettingRepository.class);
        when(settingRepository.findById(anyString())).thenReturn(Optional.empty());
        SecretCryptoService cryptoService = mock(SecretCryptoService.class);

        String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort() + "/v1";
        return new AiCvParserService(
                settingRepository,
                cryptoService,
                objectMapper,
                true,
                baseUrl,
                "test-api-key",
                "test-model",
                false
        );
    }

    private void handleExchange(HttpExchange exchange, Function<String, MockRouterResponse> handler) throws IOException {
        String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        MockRouterResponse resp = handler.apply(reqBody);
        byte[] bytes = resp.body().getBytes(StandardCharsets.UTF_8);
        if (resp.contentType() != null) {
            exchange.getResponseHeaders().set("Content-Type", resp.contentType());
        }
        exchange.sendResponseHeaders(resp.status(), bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            if (bytes.length > 0) {
                os.write(bytes);
            }
        }
    }

    private String sseChunk(String deltaContent, String finishReason) throws IOException {
        StringBuilder sb = new StringBuilder();
        if (deltaContent != null && !deltaContent.isEmpty()) {
            sb.append("data: ")
                    .append(objectMapper.writeValueAsString(Map.of(
                            "choices", List.of(Map.of(
                                    "delta", Map.of("content", deltaContent)
                            ))
                    )))
                    .append("\n\n");
        }
        if (finishReason != null) {
            sb.append("data: ")
                    .append(objectMapper.writeValueAsString(Map.of(
                            "choices", List.of(Map.of(
                                    "delta", Map.of(),
                                    "finish_reason", finishReason
                            ))
                    )))
                    .append("\n\n");
        }
        return sb.toString();
    }

    private record MockRouterResponse(int status, String contentType, String body) {}

    @Test
    void parseCvStreamsCompactJsonAndReportsProgress() throws IOException {
        String compactJson = "{\"theme\":{\"pageLayout\":\"a4\",\"primaryColor\":\"#111827\"},"
                + "\"doc\":{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Nguyen Van A\"}]}]}}";
        String sseBody = sseChunk(compactJson.substring(0, 60), null)
                + sseChunk(compactJson.substring(60), "stop")
                + "data: [DONE]\n\n";

        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody));

        List<Integer> progressCounts = new ArrayList<>();
        ParseCvResponse response = service.parseCv(
                new ParseCvRequest("pdf", "cv.pdf", List.of(), "Nguyen Van A", Map.of()),
                progressCounts::add
        );

        assertNotNull(response);
        assertEquals("a4", response.theme().get("pageLayout"));
        assertEquals("doc", response.doc().get("type"));
        assertFalse(progressCounts.isEmpty());
        assertEquals(compactJson.length(), progressCounts.get(progressCounts.size() - 1));
    }

    @Test
    void parseCvThrowsHelpfulMessageWhenTruncatedByMaxTokens() throws IOException {
        String truncatedJson = "{\"theme\":{\"pageLayout\":\"a4\"},\"doc\":{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\"";
        String sseBody = sseChunk(truncatedJson, "length") + "data: [DONE]\n\n";

        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.parseCv(new ParseCvRequest("pdf", "cv.pdf", List.of(), "Long CV text", Map.of()))
        );

        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatusCode());
        assertNotNull(ex.getReason());
        assertTrue(ex.getReason().contains("bị cắt ngang"));
        assertFalse(ex.getReason().contains("Unexpected end-of-input"));
    }

    @Test
    void parseCvRetriesWithFallbackMaxTokensWhenRouterRejects16k() throws IOException {
        AtomicInteger callCount = new AtomicInteger(0);
        List<Integer> observedMaxTokens = new ArrayList<>();
        String validJson = "{\"theme\":{\"pageLayout\":\"a4\"},\"doc\":{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"OK\"}]}]}}";
        String sseBody = sseChunk(validJson, "stop") + "data: [DONE]\n\n";

        AiCvParserService service = createService(reqBody -> {
            int attempt = callCount.incrementAndGet();
            try {
                JsonNode root = objectMapper.readTree(reqBody);
                int maxTokens = root.path("max_tokens").asInt();
                observedMaxTokens.add(maxTokens);
                if (attempt == 1) {
                    return new MockRouterResponse(
                            400,
                            "application/json",
                            "{\"error\":{\"message\":\"max_tokens exceeds maximum allowed value 8192\"}}"
                    );
                }
                return new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody);
            } catch (IOException e) {
                throw new RuntimeException(e);
            }
        });

        ParseCvResponse response = service.parseCv(
                new ParseCvRequest("html", "cv.html", List.of(), "<p>OK</p>", Map.of())
        );

        assertEquals(2, callCount.get());
        assertEquals(List.of(16384, 8192), observedMaxTokens);
        assertEquals("doc", response.doc().get("type"));
    }

    @Test
    void buildPageThrows502InsteadOfReturningBrokenJsonWhenTruncated() throws IOException {
        String truncatedJson = "{\"action\":\"apply\",\"reply\":\"Updated\",\"doc\":{\"type\":\"doc\",\"content\":[{\"type\":\"heading\"";
        String sseBody = sseChunk(truncatedJson, "length") + "data: [DONE]\n\n";

        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.buildPage(new BuildPageRequest("Rebuild my CV", "auto", "auto", "vi", null, null, List.of()))
        );

        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatusCode());
        assertNotNull(ex.getReason());
        assertTrue(ex.getReason().contains("bị cắt ngang"));
    }

    @Test
    void parseCvThrows502WhenHttp200SseContainsErrorObject() throws IOException {
        String sseBody = "data: {\"error\":{\"message\":\"Rate limit exceeded\"}}\n\n";
        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.parseCv(new ParseCvRequest("pdf", "cv.pdf", List.of(), "Some CV text", Map.of()))
        );

        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatusCode());
        assertNotNull(ex.getReason());
        assertTrue(ex.getReason().contains("Rate limit exceeded"));
        assertFalse(ex.getReason().contains("No content to map"));
    }

    @Test
    void parseCvThrows502WhenHttp200NonSseContainsErrorObject() throws IOException {
        String jsonBody = "{\"error\":{\"message\":\"Upstream overloaded\"}}";
        AiCvParserService service = createService(req -> new MockRouterResponse(200, "application/json", jsonBody));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.parseCv(new ParseCvRequest("pdf", "cv.pdf", List.of(), "Some CV text", Map.of()))
        );

        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatusCode());
        assertNotNull(ex.getReason());
        assertTrue(ex.getReason().contains("Upstream overloaded"));
        assertFalse(ex.getReason().contains("No content to map"));
    }

    @Test
    void parseCvThrowsHelpfulMessageWhenSseStreamIsEmpty() throws IOException {
        String sseBody = "data: [DONE]\n\n";
        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.parseCv(new ParseCvRequest("pdf", "cv.pdf", List.of(), "Some CV text", Map.of()))
        );

        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatusCode());
        assertNotNull(ex.getReason());
        assertTrue(ex.getReason().contains("phản hồi rỗng"));
        assertFalse(ex.getReason().contains("No content to map"));
    }

    @Test
    void parseCvThrowsHelpfulMessageWhenBodyIsZeroBytes() throws IOException {
        AiCvParserService service = createService(req -> new MockRouterResponse(200, "application/json", ""));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.parseCv(new ParseCvRequest("pdf", "cv.pdf", List.of(), "Some CV text", Map.of()))
        );

        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatusCode());
        assertNotNull(ex.getReason());
        assertTrue(ex.getReason().contains("phản hồi rỗng"));
        assertFalse(ex.getReason().contains("No content to map"));
    }

    @Test
    void parseCvDetectsSseByEventOrCommentPrefixWhenContentTypeIsTextPlain() throws IOException {
        String compactJson = "{\"theme\":{\"pageLayout\":\"a4\"},\"doc\":{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Detected SSE\"}]}]}}";
        String sseBody = ": keepalive\n"
                + "event: message\n"
                + sseChunk(compactJson, "stop")
                + "data: [DONE]\n\n";

        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/plain; charset=utf-8", sseBody));

        ParseCvResponse response = service.parseCv(
                new ParseCvRequest("html", "cv.html", List.of(), "<p>Detected SSE</p>", Map.of())
        );

        assertNotNull(response);
        assertEquals("doc", response.doc().get("type"));
    }

    @Test
    void parseCvSurfacesRefusalWhenModelRefusesRequest() throws IOException {
        String sseBody = "data: " + objectMapper.writeValueAsString(Map.of(
                "choices", List.of(Map.of(
                        "delta", Map.of("refusal", "Cannot process this image"),
                        "finish_reason", "content_filter"
                ))
        )) + "\n\ndata: [DONE]\n\n";

        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.parseCv(new ParseCvRequest("image", "cv.png", List.of("data:image/png;base64,AAAA"), "", Map.of()))
        );

        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatusCode());
        assertNotNull(ex.getReason());
        assertTrue(ex.getReason().contains("Cannot process this image"));
    }

    @Test
    void parseCvSurfacesReasoningOnlyFailureWhenNoContentEmitted() throws IOException {
        String sseBody = "data: " + objectMapper.writeValueAsString(Map.of(
                "choices", List.of(Map.of(
                        "delta", Map.of("reasoning_content", "Thinking through the entire CV layout carefully..."),
                        "finish_reason", "length"
                ))
        )) + "\n\ndata: [DONE]\n\n";

        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.parseCv(new ParseCvRequest("pdf", "cv.pdf", List.of(), "CV text", Map.of()))
        );

        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatusCode());
        assertNotNull(ex.getReason());
        assertTrue(ex.getReason().contains("phần suy nghĩ"));
        assertTrue(ex.getReason().contains("finish_reason=length"));
    }

    @Test
    void parseCvRetriesTextOnlyWhenImageCallReturnsEmptyStream() throws IOException {
        AtomicInteger callCount = new AtomicInteger(0);
        String validJson = "{\"theme\":{\"pageLayout\":\"a4\"},\"doc\":{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Fallback Text OK\"}]}]}}";
        String validSse = sseChunk(validJson, "stop") + "data: [DONE]\n\n";

        AiCvParserService service = createService(reqBody -> {
            int attempt = callCount.incrementAndGet();
            if (attempt == 1) {
                return new MockRouterResponse(200, "text/event-stream; charset=utf-8", "data: [DONE]\n\n");
            }
            return new MockRouterResponse(200, "text/event-stream; charset=utf-8", validSse);
        });

        ParseCvResponse response = service.parseCv(new ParseCvRequest(
                "pdf",
                "cv.pdf",
                List.of("data:image/png;base64,AAAA"),
                "Extracted CV text",
                Map.of()
        ));

        assertEquals(2, callCount.get());
        assertEquals("doc", response.doc().get("type"));
        assertFalse(response.notes().isEmpty());
        assertTrue(response.notes().get(0).contains("phản hồi rỗng khi kèm ảnh"));
    }

    @Test
    void translateDocThrowsHelpfulMessageWhenTruncatedByMaxTokens() throws IOException {
        String truncatedArray = "[\"Xin chào\",\"Mục tiêu";
        String sseBody = sseChunk(truncatedArray, "length") + "data: [DONE]\n\n";

        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody));

        Map<String, Object> sourceDoc = Map.of(
                "type", "doc",
                "content", List.of(Map.of(
                        "type", "paragraph",
                        "content", List.of(Map.of("type", "text", "text", "Hello"))
                ))
        );

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                service.translateDoc(new TranslateDocRequest(sourceDoc, "vi"))
        );

        assertEquals(HttpStatus.BAD_GATEWAY, ex.getStatusCode());
        assertNotNull(ex.getReason());
        assertTrue(ex.getReason().contains("bị cắt ngang"));
    }

    @Test
    void parseCvRepairsMissingArrayCloseBeforeObjectClose() throws IOException {
        // Exact class of typo from production: doc.content '[' is not closed with ']' before '}}'
        String malformedJson = "{\"theme\":{\"pageLayout\":\"a4\",\"primaryColor\":\"#111827\"},"
                + "\"doc\":{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Repaired OK\"}]}"
                + "}}";
        String sseBody = sseChunk(malformedJson, "stop") + "data: [DONE]\n\n";

        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody));

        ParseCvResponse response = service.parseCv(
                new ParseCvRequest("pdf", "cv.pdf", List.of(), "Repaired OK", Map.of())
        );

        assertNotNull(response);
        assertEquals("a4", response.theme().get("pageLayout"));
        assertEquals("doc", response.doc().get("type"));
        assertTrue(response.doc().get("content") instanceof List<?>);
    }

    @Test
    void parseCvRepairsTrailingCommaAndExtraBrace() throws IOException {
        String malformedJson = "{\"theme\":{\"pageLayout\":\"a4\",},"
                + "\"doc\":{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Clean OK\"}],},],}}}";
        String sseBody = sseChunk(malformedJson, "stop") + "data: [DONE]\n\n";

        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody));

        ParseCvResponse response = service.parseCv(
                new ParseCvRequest("html", "cv.html", List.of(), "<p>Clean OK</p>", Map.of())
        );

        assertNotNull(response);
        assertEquals("a4", response.theme().get("pageLayout"));
        assertEquals("doc", response.doc().get("type"));
    }

    @Test
    void parseCvSanitizesPromptInjectedJavascriptLinksAndUnknownNodes() throws IOException {
        String injectedJson = "{\"theme\":{\"pageLayout\":\"a4\",\"bgColor\":\"javascript:alert(1)\"},"
                + "\"doc\":{\"type\":\"doc\",\"content\":["
                + "{\"type\":\"script\",\"content\":[]},"
                + "{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Injected\",\"marks\":[{\"type\":\"link\",\"attrs\":{\"href\":\"javascript:alert(1)\"}}]}]}"
                + "]}}";
        String sseBody = sseChunk(injectedJson, "stop") + "data: [DONE]\n\n";

        AiCvParserService service = createService(req -> new MockRouterResponse(200, "text/event-stream; charset=utf-8", sseBody));

        ParseCvResponse response = service.parseCv(
                new ParseCvRequest("pdf", "cv.pdf", List.of(), "Injected text", Map.of())
        );

        assertFalse(response.theme().containsKey("bgColor"));
        List<?> content = (List<?>) response.doc().get("content");
        assertEquals(1, content.size());
        Map<?, ?> para = (Map<?, ?>) content.get(0);
        assertEquals("paragraph", para.get("type"));
        List<?> inline = (List<?>) para.get("content");
        Map<?, ?> textNode = (Map<?, ?>) inline.get(0);
        assertEquals("Injected", textNode.get("text"));
        assertFalse(textNode.containsKey("marks"));
    }
}
