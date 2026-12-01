package dev.quang.portfolio.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.quang.portfolio.dto.AiDtos.*;
import dev.quang.portfolio.dto.MultiTenantDtos.FeatureFlagsDto;
import dev.quang.portfolio.security.AuthenticatedUser;
import dev.quang.portfolio.service.AiCvParserService;
import dev.quang.portfolio.service.FeatureFlagsService;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Function;
import java.util.function.IntConsumer;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/ai")
public class AiController {

    private static final long SSE_TIMEOUT_MS = 270_000L;

    private final AiCvParserService aiCvParserService;
    private final FeatureFlagsService featureFlagsService;
    private final ObjectMapper objectMapper;
    private final ScheduledExecutorService heartbeatScheduler = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "ai-sse-heartbeat");
        t.setDaemon(true);
        return t;
    });

    public AiController(
            AiCvParserService aiCvParserService,
            FeatureFlagsService featureFlagsService,
            ObjectMapper objectMapper
    ) {
        this.aiCvParserService = aiCvParserService;
        this.featureFlagsService = featureFlagsService;
        this.objectMapper = objectMapper;
    }

    @PreDestroy
    void shutdown() {
        heartbeatScheduler.shutdownNow();
    }

    @GetMapping("/status")
    public AiStatusDto getStatus(Authentication authentication) {
        AuthenticatedUser.require(authentication);
        return aiCvParserService.getPublicStatus();
    }

    @PostMapping("/parse-cv")
    public ParseCvResponse parseCv(
            Authentication authentication,
            @RequestBody ParseCvRequest request
    ) {
        AuthenticatedUser currentUser = AuthenticatedUser.require(authentication);
        FeatureFlagsDto flags = featureFlagsService.getFlags();
        featureFlagsService.requireFeature(flags.cvImportEnabled(), currentUser, "CV Import");
        return aiCvParserService.parseCv(request);
    }

    @PostMapping(value = "/parse-cv/stream", produces = "text/event-stream;charset=UTF-8")
    public SseEmitter parseCvStream(
            Authentication authentication,
            @RequestBody ParseCvRequest request,
            HttpServletResponse response
    ) {
        AuthenticatedUser currentUser = AuthenticatedUser.require(authentication);
        FeatureFlagsDto flags = featureFlagsService.getFlags();
        featureFlagsService.requireFeature(flags.cvImportEnabled(), currentUser, "CV Import");
        return streamSse(response, onProgress -> aiCvParserService.parseCv(request, onProgress));
    }

    @PostMapping("/translate-doc")
    public TranslateDocResponse translateDoc(
            Authentication authentication,
            @RequestBody TranslateDocRequest request
    ) {
        AuthenticatedUser currentUser = AuthenticatedUser.require(authentication);
        FeatureFlagsDto flags = featureFlagsService.getFlags();
        featureFlagsService.requireFeature(flags.aiTranslateEnabled(), currentUser, "AI Translate");
        return aiCvParserService.translateDoc(request);
    }

    @PostMapping(value = "/translate-doc/stream", produces = "text/event-stream;charset=UTF-8")
    public SseEmitter translateDocStream(
            Authentication authentication,
            @RequestBody TranslateDocRequest request,
            HttpServletResponse response
    ) {
        AuthenticatedUser currentUser = AuthenticatedUser.require(authentication);
        FeatureFlagsDto flags = featureFlagsService.getFlags();
        featureFlagsService.requireFeature(flags.aiTranslateEnabled(), currentUser, "AI Translate");
        return streamSse(response, onProgress -> aiCvParserService.translateDoc(request, onProgress));
    }

    @PostMapping("/build-page")
    public BuildPageResponse buildPage(
            Authentication authentication,
            @RequestBody BuildPageRequest request
    ) {
        AuthenticatedUser currentUser = AuthenticatedUser.require(authentication);
        FeatureFlagsDto flags = featureFlagsService.getFlags();
        featureFlagsService.requireFeature(flags.aiCopilotEnabled(), currentUser, "AI Copilot");
        return aiCvParserService.buildPage(request);
    }

    @PostMapping(value = "/build-page/stream", produces = "text/event-stream;charset=UTF-8")
    public SseEmitter buildPageStream(
            Authentication authentication,
            @RequestBody BuildPageRequest request,
            HttpServletResponse response
    ) {
        AuthenticatedUser currentUser = AuthenticatedUser.require(authentication);
        FeatureFlagsDto flags = featureFlagsService.getFlags();
        featureFlagsService.requireFeature(flags.aiCopilotEnabled(), currentUser, "AI Copilot");
        return streamSse(response, onProgress -> aiCvParserService.buildPage(request, onProgress));
    }

    private SseEmitter streamSse(HttpServletResponse response, Function<IntConsumer, Object> task) {
        response.setCharacterEncoding("UTF-8");
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader("Cache-Control", "no-cache, no-transform");

        SseEmitter emitter = new SseEmitter(SSE_TIMEOUT_MS);
        AtomicBoolean closed = new AtomicBoolean(false);

        sendJsonEvent(emitter, closed, "progress", Map.of("stage", "started", "chars", 0));

        ScheduledFuture<?> heartbeat = heartbeatScheduler.scheduleAtFixedRate(
                () -> sendJsonEvent(emitter, closed, "ping", Map.of("ts", System.currentTimeMillis())),
                5,
                5,
                TimeUnit.SECONDS
        );

        Runnable cleanup = () -> {
            closed.set(true);
            heartbeat.cancel(false);
        };
        emitter.onCompletion(cleanup);
        emitter.onTimeout(() -> {
            cleanup.run();
            emitter.complete();
        });
        emitter.onError(ex -> cleanup.run());

        Thread.startVirtualThread(() -> {
            try {
                Object result = task.apply(chars ->
                        sendJsonEvent(emitter, closed, "progress", Map.of("stage", "streaming", "chars", chars))
                );
                sendJsonEvent(emitter, closed, "result", result);
                if (closed.compareAndSet(false, true)) {
                    emitter.complete();
                }
            } catch (ResponseStatusException ex) {
                String message = ex.getReason() != null && !ex.getReason().isBlank()
                        ? ex.getReason()
                        : ex.getStatusCode().toString();
                sendJsonEvent(emitter, closed, "error", Map.of(
                        "status", ex.getStatusCode().value(),
                        "error", message
                ));
                if (closed.compareAndSet(false, true)) {
                    emitter.complete();
                }
            } catch (Exception ex) {
                String message = ex.getMessage() != null && !ex.getMessage().isBlank()
                        ? ex.getMessage()
                        : "AI request failed";
                sendJsonEvent(emitter, closed, "error", Map.of(
                        "status", 502,
                        "error", message
                ));
                if (closed.compareAndSet(false, true)) {
                    emitter.complete();
                }
            } finally {
                heartbeat.cancel(false);
            }
        });

        return emitter;
    }

    private void sendJsonEvent(SseEmitter emitter, AtomicBoolean closed, String eventName, Object payload) {
        if (closed.get()) {
            return;
        }
        synchronized (emitter) {
            if (closed.get()) {
                return;
            }
            try {
                String json = objectMapper.writeValueAsString(payload);
                emitter.send(SseEmitter.event().name(eventName).data(json));
            } catch (IOException | IllegalStateException ex) {
                closed.set(true);
            }
        }
    }
}
