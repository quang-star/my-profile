CREATE TABLE IF NOT EXISTS cached_icons (
    icon_key VARCHAR(160) PRIMARY KEY,
    prefix VARCHAR(64) NOT NULL,
    icon_name VARCHAR(96) NOT NULL,
    svg_content TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_cached_icons_prefix ON cached_icons(prefix);
