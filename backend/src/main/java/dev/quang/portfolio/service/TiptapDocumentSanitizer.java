package dev.quang.portfolio.service;

import java.util.*;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

@Service
public class TiptapDocumentSanitizer {

    public static final int MAX_DEPTH = 14;
    public static final int MAX_NODES = 2000;
    public static final int MAX_ATTRS_JSON_BYTES = 512 * 1024;

    private static final Pattern HEX_COLOR_PATTERN = Pattern.compile("^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$");
    private static final Pattern RGB_COLOR_PATTERN = Pattern.compile(
            "^rgba?\\(\\s*\\d{1,3}\\s*,\\s*\\d{1,3}\\s*,\\s*\\d{1,3}(?:\\s*,\\s*(?:0|1|0?\\.\\d+))?\\s*\\)$"
    );
    private static final Pattern FONT_SIZE_PX_PATTERN = Pattern.compile("^(\\d{1,2}(?:\\.\\d{1,2})?)px$");
    private static final Pattern FONT_SIZE_EM_PATTERN = Pattern.compile("^(\\d(?:\\.\\d{1,2})?)em$");
    private static final Pattern FONT_FAMILY_PATTERN = Pattern.compile("^[A-Za-z0-9\\s,\"'-]{1,140}$");
    private static final Pattern LINE_HEIGHT_PATTERN = Pattern.compile("^(\\d(?:\\.\\d{1,2})?)$");
    private static final Pattern IMAGE_WIDTH_PATTERN = Pattern.compile("^(\\d{1,4}(?:\\.\\d{1,2})?)(px|%)$");
    private static final Pattern LOCAL_ICON_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9-]{0,40}$");

    private static final Set<String> ALLOWED_NODES = Set.of(
            "doc", "boxBlock", "columnsBlock", "columnCell",
            "heading", "paragraph", "text", "hardBreak",
            "bulletList", "orderedList", "listItem", "blockquote", "codeBlock",
            "horizontalRule", "table", "tableRow", "tableHeader", "tableCell",
            "image", "skillBarBlock", "badgeListBlock", "linkButtonBlock", "inlineIcon"
    );

    private static final Set<String> ALLOWED_MARKS = Set.of(
            "bold", "italic", "underline", "strike", "code", "link", "textStyle", "highlight"
    );

    private static final Set<String> ALLOWED_FONTS = Set.of(
            "inter", "be-vietnam", "roboto", "merriweather", "lora", "times", "arial", "jetbrains"
    );
    private static final Set<String> ALLOWED_FONT_SCALES = Set.of("sm", "md", "lg");
    private static final Set<String> ALLOWED_LINE_HEIGHTS = Set.of("tight", "normal", "relaxed");
    private static final Set<String> ALLOWED_SECTION_SPACINGS = Set.of("compact", "normal", "spacious");
    private static final Set<String> ALLOWED_LAYOUTS = Set.of("a4", "web", "wide", "custom");
    private static final Set<String> ALLOWED_SHEET_MODES = Set.of("paper", "transparent");
    private static final Set<String> ALLOWED_LANG_MODES = Set.of("bilingual", "vi", "en");

    public Map<String, Object> sanitizeDocumentNodeAttrs(Map<String, Object> rawAttrs) {
        if (rawAttrs == null || rawAttrs.isEmpty()) {
            return Map.of();
        }
        Map<String, Object> out = new LinkedHashMap<>();
        if (rawAttrs.get("version") instanceof Number n) {
            out.put("version", Math.max(1, Math.min(10, n.intValue())));
        }
        if (rawAttrs.get("docVi") instanceof Map<?, ?> docVi) {
            out.put("docVi", sanitizeDocument(docVi));
        }
        if (rawAttrs.get("docEn") instanceof Map<?, ?> docEn) {
            out.put("docEn", sanitizeDocument(docEn));
        }
        return out;
    }

    public Map<String, Object> sanitizeDocument(Map<?, ?> rawDoc) {
        if (rawDoc == null) {
            return fallbackEmptyDoc();
        }
        int[] counter = {0};
        Map<String, Object> sanitized = sanitizeNode(rawDoc, 0, counter);
        if (sanitized == null || !"doc".equals(sanitized.get("type"))) {
            return fallbackEmptyDoc();
        }
        return sanitized;
    }

    public Map<String, Object> sanitizeTheme(Map<?, ?> rawTheme) {
        if (rawTheme == null || rawTheme.isEmpty()) {
            return Map.of();
        }
        Map<String, Object> out = new LinkedHashMap<>();
        putColorIfPresent(out, "bgColor", rawTheme.get("bgColor"));
        putColorIfPresent(out, "primaryColor", rawTheme.get("primaryColor"));
        putColorIfPresent(out, "paperBgColor", rawTheme.get("paperBgColor"));
        putColorIfPresent(out, "textColor", rawTheme.get("textColor"));

        if (rawTheme.get("fontFamily") instanceof String s && ALLOWED_FONTS.contains(s.trim())) {
            out.put("fontFamily", s.trim());
        }
        if (rawTheme.get("fontScale") instanceof String s && ALLOWED_FONT_SCALES.contains(s.trim())) {
            out.put("fontScale", s.trim());
        }
        if (rawTheme.get("fontScalePct") instanceof Number n) {
            out.put("fontScalePct", clampInt(n, 70, 140));
        }
        if (rawTheme.get("lineHeight") instanceof String s && ALLOWED_LINE_HEIGHTS.contains(s.trim())) {
            out.put("lineHeight", s.trim());
        }
        if (rawTheme.get("lineHeightValue") instanceof Number n) {
            out.put("lineHeightValue", clampDouble(n, 1.0, 2.4));
        }
        if (rawTheme.get("paragraphGapPx") instanceof Number n) {
            out.put("paragraphGapPx", clampInt(n, 0, 24));
        }
        if (rawTheme.get("sectionSpacing") instanceof String s && ALLOWED_SECTION_SPACINGS.contains(s.trim())) {
            out.put("sectionSpacing", s.trim());
        }
        if (rawTheme.get("pageLayout") instanceof String s) {
            String layout = s.trim();
            if ("narrow".equals(layout)) layout = "a4";
            if (ALLOWED_LAYOUTS.contains(layout)) {
                out.put("pageLayout", layout);
            }
        }
        if (rawTheme.get("customWidthPx") instanceof Number n) {
            out.put("customWidthPx", clampInt(n, 480, 1600));
        }
        if (rawTheme.get("sheetMode") instanceof String s && ALLOWED_SHEET_MODES.contains(s.trim())) {
            out.put("sheetMode", s.trim());
        }
        if (rawTheme.get("marginTop") instanceof Number n) out.put("marginTop", clampInt(n, 0, 120));
        if (rawTheme.get("marginBottom") instanceof Number n) out.put("marginBottom", clampInt(n, 0, 120));
        if (rawTheme.get("marginLeft") instanceof Number n) out.put("marginLeft", clampInt(n, 0, 120));
        if (rawTheme.get("marginRight") instanceof Number n) out.put("marginRight", clampInt(n, 0, 120));
        if (rawTheme.get("stackColumnsOnMobile") instanceof Boolean b) out.put("stackColumnsOnMobile", b);
        if (rawTheme.get("showPageBreaks") instanceof Boolean b) out.put("showPageBreaks", b);
        if (rawTheme.get("hideNavbar") instanceof Boolean b) out.put("hideNavbar", b);
        if (rawTheme.get("languageMode") instanceof String s && ALLOWED_LANG_MODES.contains(s.trim())) {
            out.put("languageMode", s.trim());
        }
        if (rawTheme.get("ogImageUrl") instanceof String s) {
            String safeSrc = sanitizeImageSrc(s);
            if (safeSrc != null) {
                out.put("ogImageUrl", safeSrc);
            }
        }
        if (rawTheme.get("category") instanceof String s) {
            String c = s.trim();
            if (c.matches("^[a-zA-Z0-9_-]{1,40}$")) {
                out.put("category", c);
            }
        }
        if (rawTheme.get("previewLayout") instanceof String s) {
            String p = s.trim();
            if (p.matches("^[a-zA-Z0-9_-]{1,40}$")) {
                out.put("previewLayout", p);
            }
        }
        return out;
    }

    public void prewarmAndPruneIcons(Map<String, Object> doc, IconCacheService iconCacheService, int maxUniqueRemoteIcons) {
        if (doc == null || iconCacheService == null) {
            return;
        }
        Set<String> remoteIcons = new LinkedHashSet<>();
        collectRemoteIconNames(doc, remoteIcons);
        if (remoteIcons.isEmpty()) {
            return;
        }

        Set<String> validRemote = new HashSet<>();
        int count = 0;
        for (String fullName : remoteIcons) {
            if (count >= maxUniqueRemoteIcons) {
                break;
            }
            int colon = fullName.indexOf(':');
            if (colon <= 0 || colon >= fullName.length() - 1) {
                continue;
            }
            String prefix = fullName.substring(0, colon);
            String iconName = fullName.substring(colon + 1);
            count++;
            try {
                if (iconCacheService.getOrFetchSvg(prefix, iconName).isPresent()) {
                    validRemote.add(fullName);
                }
            } catch (Exception ignored) {
                // Skip invalid/unavailable icons
            }
        }
        pruneInvalidRemoteIcons(doc, validRemote);
    }

    private void collectRemoteIconNames(Object nodeObj, Set<String> out) {
        if (!(nodeObj instanceof Map<?, ?> map)) return;
        if ("inlineIcon".equals(map.get("type")) && map.get("attrs") instanceof Map<?, ?> attrs) {
            Object rawName = attrs.get("name");
            if (rawName instanceof String s && s.contains(":")) {
                out.add(s.trim().toLowerCase(Locale.ROOT));
            }
        }
        if (map.get("content") instanceof List<?> children) {
            for (Object child : children) {
                collectRemoteIconNames(child, out);
            }
        }
    }

    @SuppressWarnings("unchecked")
    private void pruneInvalidRemoteIcons(Object nodeObj, Set<String> validRemote) {
        if (!(nodeObj instanceof Map<?, ?> rawMap)) return;
        Map<String, Object> map = (Map<String, Object>) rawMap;
        if (map.get("content") instanceof List<?> rawChildren) {
            List<Object> nextChildren = new ArrayList<>(rawChildren.size());
            for (Object child : rawChildren) {
                if (child instanceof Map<?, ?> childMap && "inlineIcon".equals(childMap.get("type"))) {
                    Object rawName = childMap.get("attrs") instanceof Map<?, ?> a ? a.get("name") : null;
                    if (rawName instanceof String s && s.contains(":")) {
                        if (!validRemote.contains(s.trim().toLowerCase(Locale.ROOT))) {
                            continue;
                        }
                    }
                }
                pruneInvalidRemoteIcons(child, validRemote);
                nextChildren.add(child);
            }
            if (nextChildren.isEmpty() && isContainerRequiringChild(String.valueOf(map.get("type")))) {
                nextChildren.add(emptyParagraph());
            }
            map.put("content", nextChildren);
        }
    }

    private Map<String, Object> sanitizeNode(Object rawObj, int depth, int[] counter) {
        if (depth > MAX_DEPTH || counter[0] >= MAX_NODES || !(rawObj instanceof Map<?, ?> rawMap)) {
            return null;
        }
        Object typeObj = rawMap.get("type");
        if (!(typeObj instanceof String rawType)) {
            return null;
        }
        String type = rawType.trim();
        if (!ALLOWED_NODES.contains(type)) {
            return null;
        }
        counter[0]++;

        if ("text".equals(type)) {
            Object textObj = rawMap.get("text");
            if (!(textObj instanceof String text) || text.isEmpty()) {
                return null;
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("type", "text");
            out.put("text", text.length() > 40_000 ? text.substring(0, 40_000) : text);
            if (rawMap.get("marks") instanceof List<?> rawMarks) {
                List<Map<String, Object>> cleanMarks = sanitizeMarks(rawMarks);
                if (!cleanMarks.isEmpty()) {
                    out.put("marks", cleanMarks);
                }
            }
            return out;
        }

        if ("inlineIcon".equals(type)) {
            Map<String, Object> cleanAttrs = sanitizeInlineIconAttrs(rawMap.get("attrs"));
            if (cleanAttrs == null) {
                return null;
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("type", "inlineIcon");
            out.put("attrs", cleanAttrs);
            if (rawMap.get("marks") instanceof List<?> rawMarks) {
                List<Map<String, Object>> cleanMarks = sanitizeMarks(rawMarks);
                if (!cleanMarks.isEmpty()) {
                    out.put("marks", cleanMarks);
                }
            }
            return out;
        }

        Map<String, Object> cleanAttrs = sanitizeNodeAttrs(type, rawMap.get("attrs"));
        if ("image".equals(type) && cleanAttrs == null) {
            return null;
        }
        if ("linkButtonBlock".equals(type) && cleanAttrs == null) {
            return null;
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("type", type);
        if (cleanAttrs != null && !cleanAttrs.isEmpty()) {
            out.put("attrs", cleanAttrs);
        }

        if (rawMap.get("content") instanceof List<?> rawChildren) {
            List<Map<String, Object>> children = new ArrayList<>();
            for (Object child : rawChildren) {
                Map<String, Object> sanitizedChild = sanitizeNode(child, depth + 1, counter);
                if (sanitizedChild == null) continue;
                if ("columnsBlock".equals(type) && !"columnCell".equals(sanitizedChild.get("type"))) {
                    continue;
                }
                if ("table".equals(type) && !"tableRow".equals(sanitizedChild.get("type"))) {
                    continue;
                }
                if ("tableRow".equals(type) && !"tableCell".equals(sanitizedChild.get("type"))
                        && !"tableHeader".equals(sanitizedChild.get("type"))) {
                    continue;
                }
                if (("bulletList".equals(type) || "orderedList".equals(type))
                        && !"listItem".equals(sanitizedChild.get("type"))) {
                    continue;
                }
                children.add(sanitizedChild);
                if ("columnsBlock".equals(type) && children.size() >= 6) {
                    break;
                }
            }

            if ("columnsBlock".equals(type) && children.size() < 2) {
                return null;
            }
            if ("table".equals(type) && children.isEmpty()) {
                return null;
            }
            if ("tableRow".equals(type) && children.isEmpty()) {
                return null;
            }
            if (("bulletList".equals(type) || "orderedList".equals(type)) && children.isEmpty()) {
                return null;
            }
            if (children.isEmpty() && isContainerRequiringChild(type)) {
                children.add(emptyParagraph());
            }
            if (!children.isEmpty()) {
                out.put("content", children);
            }
        } else if ("columnsBlock".equals(type) || "table".equals(type) || "tableRow".equals(type)
                || "bulletList".equals(type) || "orderedList".equals(type)) {
            return null;
        } else if (isContainerRequiringChild(type)) {
            out.put("content", List.of(emptyParagraph()));
        }

        return out;
    }

    private boolean isContainerRequiringChild(String type) {
        return "doc".equals(type)
                || "boxBlock".equals(type)
                || "columnCell".equals(type)
                || "listItem".equals(type)
                || "tableCell".equals(type)
                || "tableHeader".equals(type)
                || "blockquote".equals(type);
    }

    private List<Map<String, Object>> sanitizeMarks(List<?> rawMarks) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object mObj : rawMarks) {
            if (!(mObj instanceof Map<?, ?> m)) continue;
            Object tObj = m.get("type");
            if (!(tObj instanceof String rawType)) continue;
            String type = rawType.trim();
            if (!ALLOWED_MARKS.contains(type)) continue;

            if ("link".equals(type)) {
                Object hrefObj = m.get("attrs") instanceof Map<?, ?> a ? a.get("href") : null;
                String safeHref = hrefObj instanceof String s ? sanitizeHref(s) : null;
                if (safeHref == null) continue;
                Map<String, Object> attrs = new LinkedHashMap<>();
                attrs.put("href", safeHref);
                out.add(Map.of("type", "link", "attrs", attrs));
            } else if ("textStyle".equals(type)) {
                Map<String, Object> attrs = new LinkedHashMap<>();
                if (m.get("attrs") instanceof Map<?, ?> a) {
                    String color = sanitizeColor(a.get("color"));
                    if (!color.isEmpty()) attrs.put("color", color);
                    String fontSize = sanitizeFontSize(a.get("fontSize"));
                    if (fontSize != null) attrs.put("fontSize", fontSize);
                    String fontFamily = sanitizeFontFamily(a.get("fontFamily"));
                    if (fontFamily != null) attrs.put("fontFamily", fontFamily);
                }
                if (!attrs.isEmpty()) {
                    out.add(Map.of("type", "textStyle", "attrs", attrs));
                }
            } else if ("highlight".equals(type)) {
                Map<String, Object> attrs = new LinkedHashMap<>();
                if (m.get("attrs") instanceof Map<?, ?> a) {
                    String color = sanitizeColor(a.get("color"));
                    if (!color.isEmpty()) attrs.put("color", color);
                }
                out.add(attrs.isEmpty() ? Map.of("type", "highlight") : Map.of("type", "highlight", "attrs", attrs));
            } else {
                out.add(Map.of("type", type));
            }
        }
        return out;
    }

    private Map<String, Object> sanitizeInlineIconAttrs(Object rawAttrsObj) {
        if (!(rawAttrsObj instanceof Map<?, ?> rawAttrs)) return null;
        String safeName = sanitizeIconName(rawAttrs.get("name"));
        if (safeName == null) return null;

        Map<String, Object> attrs = new LinkedHashMap<>();
        attrs.put("name", safeName);
        String size = sanitizeFontSize(rawAttrs.get("size"));
        if (size != null) attrs.put("size", size);
        String color = sanitizeColor(rawAttrs.get("color"));
        if (!color.isEmpty()) attrs.put("color", color);
        return attrs;
    }

    private Map<String, Object> sanitizeNodeAttrs(String type, Object rawAttrsObj) {
        Map<?, ?> raw = rawAttrsObj instanceof Map<?, ?> m ? m : Map.of();
        Map<String, Object> out = new LinkedHashMap<>();

        switch (type) {
            case "boxBlock" -> {
                putColorOrTransparent(out, "bgColor", raw.get("bgColor"));
                putColorIfPresent(out, "textColor", raw.get("textColor"));
                putColorOrTransparent(out, "borderColor", raw.get("borderColor"));
                if (raw.get("borderWidth") instanceof Number n) out.put("borderWidth", clampInt(n, 0, 12));
                if (raw.get("borderSide") instanceof String s && Set.of("all", "left", "bottom", "top").contains(s)) {
                    out.put("borderSide", s);
                }
                if (raw.get("radius") instanceof Number n) out.put("radius", clampInt(n, 0, 48));
                if (raw.get("shadow") instanceof String s && Set.of("none", "sm", "md").contains(s)) {
                    out.put("shadow", s);
                }
                if (raw.get("paddingX") instanceof Number n) out.put("paddingX", clampInt(n, 0, 96));
                if (raw.get("paddingY") instanceof Number n) out.put("paddingY", clampInt(n, 0, 96));
                if (raw.get("marginTop") instanceof Number n) out.put("marginTop", clampInt(n, 0, 96));
                if (raw.get("marginBottom") instanceof Number n) out.put("marginBottom", clampInt(n, 0, 96));
                if (raw.get("widthPct") instanceof Number n) out.put("widthPct", clampInt(n, 20, 100));
                if (raw.get("align") instanceof String s && Set.of("left", "center", "right").contains(s)) {
                    out.put("align", s);
                }
            }
            case "columnsBlock" -> {
                if (raw.get("widths") instanceof List<?> ws && ws.size() >= 2 && ws.size() <= 6) {
                    List<Integer> cleanW = new ArrayList<>(ws.size());
                    for (Object w : ws) {
                        cleanW.add(w instanceof Number n ? clampInt(n, 5, 95) : 50);
                    }
                    out.put("widths", cleanW);
                }
                if (raw.get("gap") instanceof Number n) out.put("gap", clampInt(n, 0, 64));
                if (raw.get("marginTop") instanceof Number n) out.put("marginTop", clampInt(n, 0, 96));
                if (raw.get("marginBottom") instanceof Number n) out.put("marginBottom", clampInt(n, 0, 96));
                if (raw.get("stackMobile") instanceof Boolean b) out.put("stackMobile", b);
            }
            case "columnCell" -> {
                putColorOrTransparent(out, "bgColor", raw.get("bgColor"));
                putColorIfPresent(out, "textColor", raw.get("textColor"));
                putColorOrTransparent(out, "borderColor", raw.get("borderColor"));
                if (raw.get("paddingX") instanceof Number n) out.put("paddingX", clampInt(n, 0, 96));
                if (raw.get("paddingY") instanceof Number n) out.put("paddingY", clampInt(n, 0, 96));
                if (raw.get("radius") instanceof Number n) out.put("radius", clampInt(n, 0, 48));
            }
            case "heading" -> {
                int level = raw.get("level") instanceof Number n ? clampInt(n, 1, 4) : 2;
                out.put("level", level);
                if (raw.get("textAlign") instanceof String s && Set.of("left", "center", "right", "justify").contains(s)) {
                    out.put("textAlign", s);
                }
                String lh = sanitizeLineHeight(raw.get("lineHeight"));
                if (lh != null) out.put("lineHeight", lh);
            }
            case "paragraph" -> {
                if (raw.get("textAlign") instanceof String s && Set.of("left", "center", "right", "justify").contains(s)) {
                    out.put("textAlign", s);
                }
                String lh = sanitizeLineHeight(raw.get("lineHeight"));
                if (lh != null) out.put("lineHeight", lh);
            }
            case "orderedList" -> {
                if (raw.get("start") instanceof Number n) {
                    out.put("start", clampInt(n, 1, 9999));
                }
            }
            case "horizontalRule" -> {
                putColorIfPresent(out, "color", raw.get("color"));
                if (raw.get("thickness") instanceof Number n) out.put("thickness", clampInt(n, 1, 12));
                if (raw.get("lineStyle") instanceof String s && Set.of("solid", "dashed", "dotted").contains(s)) {
                    out.put("lineStyle", s);
                }
                if (raw.get("widthPct") instanceof Number n) out.put("widthPct", clampInt(n, 10, 100));
                if (raw.get("align") instanceof String s && Set.of("left", "center", "right").contains(s)) {
                    out.put("align", s);
                }
                if (raw.get("marginTop") instanceof Number n) out.put("marginTop", clampInt(n, 0, 96));
                if (raw.get("marginBottom") instanceof Number n) out.put("marginBottom", clampInt(n, 0, 96));
            }
            case "table" -> {
                if (raw.get("borderStyle") instanceof String s && Set.of("none", "horizontal", "grid").contains(s)) {
                    out.put("borderStyle", s);
                }
                putColorIfPresent(out, "borderColor", raw.get("borderColor"));
                if (raw.get("cellPadding") instanceof String s && Set.of("compact", "normal", "relaxed").contains(s)) {
                    out.put("cellPadding", s);
                }
                if (raw.get("striped") instanceof Boolean b) out.put("striped", b);
            }
            case "tableCell", "tableHeader" -> {
                if (raw.get("colspan") instanceof Number n) out.put("colspan", clampInt(n, 1, 20));
                if (raw.get("rowspan") instanceof Number n) out.put("rowspan", clampInt(n, 1, 20));
                if (raw.get("colwidth") instanceof List<?> cw && !cw.isEmpty()) {
                    List<Integer> cleanCw = new ArrayList<>();
                    for (Object v : cw) {
                        if (v instanceof Number n) cleanCw.add(clampInt(n, 20, 2000));
                    }
                    if (!cleanCw.isEmpty()) out.put("colwidth", cleanCw);
                }
                putColorIfPresent(out, "backgroundColor", raw.get("backgroundColor"));
            }
            case "image" -> {
                String safeSrc = raw.get("src") instanceof String s ? sanitizeImageSrc(s) : null;
                if (safeSrc == null) return null;
                out.put("src", safeSrc);
                if (raw.get("alt") instanceof String s) out.put("alt", truncate(s, 300));
                if (raw.get("title") instanceof String s) out.put("title", truncate(s, 300));
                if (raw.get("width") instanceof String s && IMAGE_WIDTH_PATTERN.matcher(s.trim()).matches()) {
                    out.put("width", s.trim());
                }
                if (raw.get("align") instanceof String s && Set.of("left", "center", "right").contains(s)) {
                    out.put("align", s);
                }
            }
            case "skillBarBlock" -> {
                if (raw.get("label") instanceof String s) out.put("label", truncate(s.trim(), 120));
                if (raw.get("level") instanceof Number n) out.put("level", clampInt(n, 0, 100));
                putColorIfPresent(out, "color", raw.get("color"));
                if (raw.get("showPercent") instanceof Boolean b) out.put("showPercent", b);
                if (raw.get("marginBottom") instanceof Number n) out.put("marginBottom", clampInt(n, 0, 96));
            }
            case "badgeListBlock" -> {
                if (raw.get("items") instanceof List<?> items) {
                    List<String> cleanItems = new ArrayList<>();
                    for (Object item : items) {
                        if (item instanceof String s) {
                            String trimmed = s.trim();
                            if (!trimmed.isEmpty()) {
                                cleanItems.add(truncate(trimmed, 80));
                            }
                        }
                        if (cleanItems.size() >= 40) break;
                    }
                    out.put("items", cleanItems);
                }
                putColorIfPresent(out, "bgColor", raw.get("bgColor"));
                putColorIfPresent(out, "textColor", raw.get("textColor"));
                putColorIfPresent(out, "borderColor", raw.get("borderColor"));
                if (raw.get("radius") instanceof Number n) out.put("radius", clampInt(n, 0, 999));
                if (raw.get("align") instanceof String s && Set.of("left", "center", "right").contains(s)) {
                    out.put("align", s);
                }
                if (raw.get("marginBottom") instanceof Number n) out.put("marginBottom", clampInt(n, 0, 96));
            }
            case "linkButtonBlock" -> {
                if (!(raw.get("items") instanceof List<?> rawItems)) return null;
                List<Map<String, Object>> cleanItems = new ArrayList<>();
                for (Object itemObj : rawItems) {
                    if (!(itemObj instanceof Map<?, ?> item)) continue;
                    String href = item.get("href") instanceof String s ? sanitizeHref(s) : null;
                    String label = item.get("label") instanceof String s ? truncate(s.trim(), 80) : "";
                    if (href == null || label.isEmpty()) continue;
                    String variant = "outline".equals(item.get("variant")) ? "outline" : "primary";
                    Map<String, Object> cleanItem = new LinkedHashMap<>();
                    cleanItem.put("label", label);
                    cleanItem.put("href", href);
                    cleanItem.put("variant", variant);
                    cleanItems.add(cleanItem);
                    if (cleanItems.size() >= 16) break;
                }
                if (cleanItems.isEmpty()) return null;
                out.put("items", cleanItems);
                if (raw.get("align") instanceof String s && Set.of("left", "center", "right").contains(s)) {
                    out.put("align", s);
                }
                if (raw.get("marginBottom") instanceof Number n) out.put("marginBottom", clampInt(n, 0, 96));
            }
            default -> {
                // doc, hardBreak, bulletList, listItem, blockquote, codeBlock, tableRow
            }
        }
        return out;
    }

    public static String sanitizeHref(String rawHref) {
        if (rawHref == null) return null;
        String clean = rawHref.trim();
        if (clean.isEmpty() || clean.length() > 2048) return null;
        for (int i = 0; i < clean.length(); i++) {
            char c = clean.charAt(i);
            if (c <= 0x1f || c == 0x7f) return null;
        }
        String lower = clean.toLowerCase(Locale.ROOT);
        if (lower.startsWith("https://") || lower.startsWith("http://")
                || lower.startsWith("mailto:") || lower.startsWith("tel:")
                || lower.startsWith("/api/files/") || lower.startsWith("#")) {
            return clean;
        }
        return null;
    }

    public static String sanitizeImageSrc(String rawSrc) {
        if (rawSrc == null) return null;
        String clean = rawSrc.trim();
        if (clean.isEmpty() || clean.length() > 2048) return null;
        for (int i = 0; i < clean.length(); i++) {
            char c = clean.charAt(i);
            if (c <= 0x1f || c == 0x7f) return null;
        }
        String lower = clean.toLowerCase(Locale.ROOT);
        if (lower.startsWith("https://") || lower.startsWith("http://") || lower.startsWith("/api/files/")) {
            return clean;
        }
        return null;
    }

    public static String sanitizeColor(Object rawObj) {
        if (!(rawObj instanceof String raw)) return "";
        String clean = raw.trim();
        if (clean.isEmpty()) return "";
        if ("transparent".equalsIgnoreCase(clean) || "inherit".equalsIgnoreCase(clean)) {
            return clean.toLowerCase(Locale.ROOT);
        }
        if ("currentcolor".equalsIgnoreCase(clean)) {
            return "currentColor";
        }
        if (HEX_COLOR_PATTERN.matcher(clean).matches() || RGB_COLOR_PATTERN.matcher(clean).matches()) {
            return clean;
        }
        return "";
    }

    public static String sanitizeFontSize(Object rawObj) {
        if (!(rawObj instanceof String raw)) return null;
        String clean = raw.trim().toLowerCase(Locale.ROOT);
        var pxMatcher = FONT_SIZE_PX_PATTERN.matcher(clean);
        if (pxMatcher.matches()) {
            double val = Double.parseDouble(pxMatcher.group(1));
            if (val >= 6 && val <= 96) return clean;
            return null;
        }
        var emMatcher = FONT_SIZE_EM_PATTERN.matcher(clean);
        if (emMatcher.matches()) {
            double val = Double.parseDouble(emMatcher.group(1));
            if (val >= 0.5 && val <= 6.0) return clean;
            return null;
        }
        return null;
    }

    public static String sanitizeFontFamily(Object rawObj) {
        if (!(rawObj instanceof String raw)) return null;
        String clean = raw.trim();
        if (clean.isEmpty() || !FONT_FAMILY_PATTERN.matcher(clean).matches()) return null;
        String lower = clean.toLowerCase(Locale.ROOT);
        if (lower.contains("url(") || lower.contains("expression(")) return null;
        return clean;
    }

    public static String sanitizeLineHeight(Object rawObj) {
        if (!(rawObj instanceof String raw)) return null;
        String clean = raw.trim();
        if (!LINE_HEIGHT_PATTERN.matcher(clean).matches()) return null;
        double val = Double.parseDouble(clean);
        return (val >= 0.8 && val <= 3.0) ? clean : null;
    }

    public static String sanitizeIconName(Object rawObj) {
        if (!(rawObj instanceof String raw)) return null;
        String clean = raw.trim().toLowerCase(Locale.ROOT);
        if (clean.isEmpty()) return null;
        int colon = clean.indexOf(':');
        if (colon < 0) {
            return LOCAL_ICON_PATTERN.matcher(clean).matches() ? clean : null;
        }
        if (colon == 0 || colon >= clean.length() - 1) return null;
        String prefix = clean.substring(0, colon);
        String name = clean.substring(colon + 1);
        if (IconCacheService.isAllowedPrefix(prefix) && IconCacheService.isValidIconName(name)) {
            return prefix + ":" + name;
        }
        return null;
    }

    private void putColorIfPresent(Map<String, Object> out, String key, Object raw) {
        String c = sanitizeColor(raw);
        if (!c.isEmpty()) {
            out.put(key, c);
        }
    }

    private void putColorOrTransparent(Map<String, Object> out, String key, Object raw) {
        String c = sanitizeColor(raw);
        if (!c.isEmpty()) {
            out.put(key, c);
        }
    }

    private int clampInt(Number n, int min, int max) {
        return Math.max(min, Math.min(max, n.intValue()));
    }

    private double clampDouble(Number n, double min, double max) {
        return Math.max(min, Math.min(max, n.doubleValue()));
    }

    private String truncate(String s, int maxLen) {
        return s.length() <= maxLen ? s : s.substring(0, maxLen);
    }

    private Map<String, Object> emptyParagraph() {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("type", "paragraph");
        return p;
    }

    private Map<String, Object> fallbackEmptyDoc() {
        Map<String, Object> doc = new LinkedHashMap<>();
        doc.put("type", "doc");
        doc.put("content", List.of(emptyParagraph()));
        return doc;
    }
}
