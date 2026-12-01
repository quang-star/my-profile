package dev.quang.portfolio.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "cached_icons")
public class CachedIconEntity {

    @Id
    @Column(name = "icon_key", length = 160)
    private String iconKey;

    @Column(name = "prefix", nullable = false, length = 64)
    private String prefix;

    @Column(name = "icon_name", nullable = false, length = 96)
    private String iconName;

    @Column(name = "svg_content", nullable = false, columnDefinition = "TEXT")
    private String svgContent;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public String getIconKey() {
        return iconKey;
    }

    public void setIconKey(String iconKey) {
        this.iconKey = iconKey;
    }

    public String getPrefix() {
        return prefix;
    }

    public void setPrefix(String prefix) {
        this.prefix = prefix;
    }

    public String getIconName() {
        return iconName;
    }

    public void setIconName(String iconName) {
        this.iconName = iconName;
    }

    public String getSvgContent() {
        return svgContent;
    }

    public void setSvgContent(String svgContent) {
        this.svgContent = svgContent;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
