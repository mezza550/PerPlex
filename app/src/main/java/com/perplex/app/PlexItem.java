package com.perplex.app;

final class PlexItem {
    enum Kind {
        SECTION,
        DIRECTORY,
        VIDEO
    }

    final Kind kind;
    final String title;
    final String subtitle;
    final String key;
    final String type;
    final String partKey;

    PlexItem(Kind kind, String title, String subtitle, String key, String type, String partKey) {
        this.kind = kind;
        this.title = title == null || title.trim().isEmpty() ? "Untitled" : title.trim();
        this.subtitle = subtitle == null ? "" : subtitle.trim();
        this.key = key == null ? "" : key.trim();
        this.type = type == null ? "" : type.trim();
        this.partKey = partKey == null ? "" : partKey.trim();
    }

    boolean isPlayable() {
        return kind == Kind.VIDEO;
    }

    @Override
    public String toString() {
        return subtitle.isEmpty() ? title : title + "\n" + subtitle;
    }
}
