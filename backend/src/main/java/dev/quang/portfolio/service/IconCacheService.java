package dev.quang.portfolio.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.quang.portfolio.entity.CachedIconEntity;
import dev.quang.portfolio.repository.CachedIconRepository;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Attribute;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.Node;
import org.jsoup.nodes.TextNode;
import org.jsoup.parser.Parser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

@Service
public class IconCacheService {

    private static final Logger log = LoggerFactory.getLogger(IconCacheService.class);

    private static final int MAX_MEMORY_CACHE = 2000;
    private static final int MAX_MISSING_CACHE = 2000;
    private static final int MAX_CACHED_ICONS = 10_000;
    private static final int MAX_RATE_BUCKETS = 10_000;
    private static final Duration MISSING_TTL = Duration.ofMinutes(10);
    private static final Duration RATE_WINDOW = Duration.ofMinutes(1);
    private static final int MISS_LIMIT_PER_MIN = 30;
    private static final int SEARCH_LIMIT_PER_MIN = 40;
    private static final int MAX_SVG_BYTES = 64 * 1024;

    public static final Set<String> ALLOWED_PREFIXES = Set.of(
            "fa6-solid", "fa6-regular", "fa6-brands", "lucide", "simple-icons",
            "mdi", "tabler", "heroicons", "bi", "ri", "ph", "logos", "devicon",
            "uil", "carbon", "octicon", "ion", "feather", "mingcute", "solar"
    );

    private static final Pattern PREFIX_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9-]{0,62}$");
    private static final Pattern NAME_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9-]{0,94}$");
    private static final Pattern UNSAFE_ATTR_VALUE = Pattern.compile("(?i)(javascript:|url\\s*\\(|expression\\s*\\(|<)");

    public static class RateLimitExceededException extends RuntimeException {
        public RateLimitExceededException(String message) {
            super(message);
        }
    }

    private static final Set<String> ALLOWED_TAGS = Set.of(
            "svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "clippath", "title"
    );

    private static final Set<String> SHAPE_TAGS = Set.of(
            "path", "circle", "ellipse", "rect", "line", "polyline", "polygon"
    );

    private static final Set<String> ALLOWED_SVG_ATTRS = Set.of(
            "viewbox", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "preserveaspectratio"
    );

    private static final Set<String> ALLOWED_CHILD_ATTRS = Set.of(
            "d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2",
            "width", "height", "points", "fill", "fill-rule", "fill-opacity",
            "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-opacity",
            "opacity", "transform", "clip-rule"
    );

    private final CachedIconRepository cachedIconRepository;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final boolean rateLimitEnabled;

    private final Map<String, String> memoryCache = Collections.synchronizedMap(
            new LinkedHashMap<>(256, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, String> eldest) {
                    return size() > MAX_MEMORY_CACHE;
                }
            }
    );

    private final Map<String, Instant> missingCache = Collections.synchronizedMap(
            new LinkedHashMap<>(256, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Instant> eldest) {
                    return size() > MAX_MISSING_CACHE;
                }
            }
    );

    private final Map<String, Deque<Instant>> missRateBuckets = Collections.synchronizedMap(
            new LinkedHashMap<>(256, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Deque<Instant>> eldest) {
                    return size() > MAX_RATE_BUCKETS;
                }
            }
    );

    private final Map<String, Deque<Instant>> searchRateBuckets = Collections.synchronizedMap(
            new LinkedHashMap<>(256, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Deque<Instant>> eldest) {
                    return size() > MAX_RATE_BUCKETS;
                }
            }
    );

    public IconCacheService(CachedIconRepository cachedIconRepository, ObjectMapper objectMapper) {
        this(cachedIconRepository, objectMapper, true);
    }

    @Autowired
    public IconCacheService(
            CachedIconRepository cachedIconRepository,
            ObjectMapper objectMapper,
            @Value("${app.rate-limit.enabled:true}") boolean rateLimitEnabled
    ) {
        this.cachedIconRepository = cachedIconRepository;
        this.objectMapper = objectMapper;
        this.rateLimitEnabled = rateLimitEnabled;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    public Optional<String> getOrFetchSvg(String rawPrefix, String rawName) {
        return getOrFetchSvg(rawPrefix, rawName, null);
    }

    public Optional<String> getOrFetchSvg(String rawPrefix, String rawName, String clientIp) {
        String prefix = normalizePrefix(rawPrefix);
        String name = normalizeName(rawName);
        String iconKey = prefix + ":" + name;

        String cachedMem = memoryCache.get(iconKey);
        if (cachedMem != null) {
            return Optional.of(cachedMem);
        }

        Optional<CachedIconEntity> existing = cachedIconRepository.findById(iconKey);
        if (existing.isPresent()) {
            String svg = existing.get().getSvgContent();
            memoryCache.put(iconKey, svg);
            return Optional.of(svg);
        }

        Instant missingUntil = missingCache.get(iconKey);
        if (missingUntil != null) {
            if (Instant.now().isBefore(missingUntil)) {
                return Optional.empty();
            }
            missingCache.remove(iconKey);
        }

        if (rateLimitEnabled && clientIp != null && !clientIp.isBlank()) {
            acquireRateSlot(missRateBuckets, clientIp, MISS_LIMIT_PER_MIN, "Too many uncached icon requests");
        }

        Optional<String> fetched = fetchIconSvgFromRemote(prefix, name);
        if (fetched.isEmpty()) {
            missingCache.put(iconKey, Instant.now().plus(MISSING_TTL));
            return Optional.empty();
        }

        Optional<String> sanitized = sanitizeSvg(fetched.get());
        if (sanitized.isEmpty()) {
            log.warn("Rejected unsafe or invalid SVG payload for icon {}", iconKey);
            missingCache.put(iconKey, Instant.now().plus(MISSING_TTL));
            return Optional.empty();
        }

        String cleanSvg = sanitized.get();
        try {
            if (cachedIconRepository.count() < MAX_CACHED_ICONS) {
                CachedIconEntity entity = new CachedIconEntity();
                entity.setIconKey(iconKey);
                entity.setPrefix(prefix);
                entity.setIconName(name);
                entity.setSvgContent(cleanSvg);
                entity.setCreatedAt(Instant.now());
                cachedIconRepository.save(entity);
            } else {
                log.warn("Cached icons DB cap ({}) reached; serving {} from memory cache only", MAX_CACHED_ICONS, iconKey);
            }
        } catch (DataIntegrityViolationException ex) {
            // Concurrent fetch already persisted this icon
        }
        memoryCache.put(iconKey, cleanSvg);
        return Optional.of(cleanSvg);
    }

    public List<String> searchIcons(String rawQuery, int limit) {
        return searchIcons(rawQuery, limit, null);
    }

    public List<String> searchIcons(String rawQuery, int limit, String clientIp) {
        String query = rawQuery == null ? "" : rawQuery.replaceAll("[\\r\\n\\t]+", " ").trim();
        if (query.length() < 2) {
            return List.of();
        }
        int clampedLimit = Math.max(1, Math.min(48, limit));
        String cleanedQuery = query.replaceAll("[^\\p{L}\\p{N}\\s:_-]", " ").trim();
        if (cleanedQuery.length() < 2) {
            return List.of();
        }

        if (rateLimitEnabled && clientIp != null && !clientIp.isBlank()) {
            acquireRateSlot(searchRateBuckets, clientIp, SEARCH_LIMIT_PER_MIN, "Too many icon search requests");
        }

        Optional<String> bodyOpt = fetchSearchJsonFromRemote(cleanedQuery, clampedLimit);
        if (bodyOpt.isEmpty()) {
            return List.of();
        }

        try {
            JsonNode root = objectMapper.readTree(bodyOpt.get());
            JsonNode iconsNode = root.get("icons");
            if (iconsNode == null || !iconsNode.isArray()) {
                return List.of();
            }
            List<String> results = new ArrayList<>();
            for (JsonNode item : iconsNode) {
                if (!item.isTextual()) continue;
                String id = item.asText().trim().toLowerCase(Locale.ROOT);
                int colon = id.indexOf(':');
                if (colon <= 0 || colon >= id.length() - 1) continue;
                String pfx = id.substring(0, colon);
                String nm = id.substring(colon + 1);
                if (isAllowedPrefix(pfx) && NAME_PATTERN.matcher(nm).matches()) {
                    results.add(id);
                }
            }
            return results;
        } catch (Exception ex) {
            log.warn("Failed to parse Iconify search response: {}", ex.getMessage());
            return List.of();
        }
    }

    private void acquireRateSlot(Map<String, Deque<Instant>> buckets, String key, int maxPerWindow, String message) {
        Instant now = Instant.now();
        Instant cutoff = now.minus(RATE_WINDOW);
        synchronized (buckets) {
            Deque<Instant> timestamps = buckets.computeIfAbsent(key, k -> new ArrayDeque<>());
            while (!timestamps.isEmpty() && !timestamps.peekFirst().isAfter(cutoff)) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= maxPerWindow) {
                throw new RateLimitExceededException(message);
            }
            timestamps.addLast(now);
        }
    }

    protected Optional<String> fetchIconSvgFromRemote(String prefix, String name) {
        String url = "https://api.iconify.design/" + prefix + "/" + name + ".svg";
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(8))
                .header("Accept", "image/svg+xml, text/plain, */*")
                .GET()
                .build();
        try {
            HttpResponse<byte[]> response = httpClient.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() != 200 || response.body() == null || response.body().length == 0) {
                return Optional.empty();
            }
            if (response.body().length > MAX_SVG_BYTES) {
                return Optional.empty();
            }
            return Optional.of(new String(response.body(), StandardCharsets.UTF_8));
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return Optional.empty();
        } catch (IOException ex) {
            log.warn("Failed to fetch icon {}/{}: {}", prefix, name, ex.getMessage());
            return Optional.empty();
        }
    }

    protected Optional<String> fetchSearchJsonFromRemote(String query, int limit) {
        String encoded = URLEncoder.encode(query, StandardCharsets.UTF_8);
        String url = "https://api.iconify.design/search?query=" + encoded + "&limit=" + limit;
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(6))
                .header("Accept", "application/json")
                .GET()
                .build();
        try {
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() != 200 || response.body() == null || response.body().isBlank()) {
                return Optional.empty();
            }
            return Optional.of(response.body());
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return Optional.empty();
        } catch (IOException ex) {
            log.warn("Iconify search request failed: {}", ex.getMessage());
            return Optional.empty();
        }
    }

    public static boolean isAllowedPrefix(String prefix) {
        return prefix != null && PREFIX_PATTERN.matcher(prefix).matches() && ALLOWED_PREFIXES.contains(prefix);
    }

    public static boolean isValidIconName(String name) {
        return name != null && NAME_PATTERN.matcher(name).matches();
    }

    public static String normalizePrefix(String rawPrefix) {
        String p = rawPrefix == null ? "" : rawPrefix.trim().toLowerCase(Locale.ROOT);
        if (!PREFIX_PATTERN.matcher(p).matches() || !ALLOWED_PREFIXES.contains(p)) {
            throw new IllegalArgumentException("Unsupported icon prefix");
        }
        return p;
    }

    public static String normalizeName(String rawName) {
        String n = rawName == null ? "" : rawName.trim().toLowerCase(Locale.ROOT);
        if (n.endsWith(".svg")) {
            n = n.substring(0, n.length() - 4);
        }
        if (!NAME_PATTERN.matcher(n).matches()) {
            throw new IllegalArgumentException("Invalid icon name");
        }
        return n;
    }

    public static Optional<String> sanitizeSvg(String rawSvg) {
        if (rawSvg == null || rawSvg.isBlank() || rawSvg.length() > MAX_SVG_BYTES) {
            return Optional.empty();
        }
        Document doc = Jsoup.parse(rawSvg, "", Parser.xmlParser());
        doc.outputSettings()
                .syntax(Document.OutputSettings.Syntax.xml)
                .prettyPrint(false);

        Element svg = doc.selectFirst("svg");
        if (svg == null) {
            return Optional.empty();
        }

        sanitizeElementTree(svg, true);

        boolean hasShape = false;
        for (Element el : svg.getAllElements()) {
            if (SHAPE_TAGS.contains(el.tagName().toLowerCase(Locale.ROOT))) {
                hasShape = true;
                break;
            }
        }
        if (!hasShape) {
            return Optional.empty();
        }

        svg.attr("xmlns", "http://www.w3.org/2000/svg");
        svg.attr("width", "1em");
        svg.attr("height", "1em");
        svg.attr("aria-hidden", "true");

        return Optional.of(svg.outerHtml());
    }

    private static void sanitizeElementTree(Element element, boolean isRoot) {
        Set<String> allowedAttrs = isRoot ? ALLOWED_SVG_ATTRS : ALLOWED_CHILD_ATTRS;
        List<String> toRemove = new ArrayList<>();
        for (Attribute attr : element.attributes()) {
            String lowerKey = attr.getKey().toLowerCase(Locale.ROOT);
            String val = attr.getValue();
            if (!allowedAttrs.contains(lowerKey) || (val != null && UNSAFE_ATTR_VALUE.matcher(val).find())) {
                toRemove.add(attr.getKey());
            }
        }
        for (String key : toRemove) {
            element.removeAttr(key);
        }

        List<Node> children = new ArrayList<>(element.childNodes());
        for (Node child : children) {
            if (child instanceof Element childEl) {
                String tag = childEl.tagName().toLowerCase(Locale.ROOT);
                if (!ALLOWED_TAGS.contains(tag) || "svg".equals(tag)) {
                    childEl.remove();
                } else {
                    sanitizeElementTree(childEl, false);
                }
            } else if (child instanceof TextNode textNode && textNode.isBlank()) {
                textNode.remove();
            }
        }
    }
}
