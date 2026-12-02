package com.perplex.app;

import android.net.Uri;
import android.util.Xml;

import org.xmlpull.v1.XmlPullParser;
import org.xmlpull.v1.XmlPullParserException;

import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

final class PlexClient {
    private static final String CLIENT_ID = "perplex-private-android";
    private final String baseUrl;
    private final String token;

    PlexClient(String baseUrl, String token) {
        this.baseUrl = normalizeBaseUrl(baseUrl);
        this.token = token == null ? "" : token.trim();
    }

    List<PlexItem> fetchSections() throws IOException, XmlPullParserException {
        return parseItems(openXml("/library/sections"), true);
    }

    List<PlexItem> fetchChildren(String key) throws IOException, XmlPullParserException {
        return parseItems(openXml(key), false);
    }

    PlexItem fetchPlayableDetails(PlexItem item) throws IOException, XmlPullParserException {
        if (item.partKey != null && !item.partKey.isEmpty()) {
            return item;
        }

        List<PlexItem> details = parseItems(openXml(item.key), false);
        for (PlexItem detail : details) {
            if (detail.isPlayable()) {
                return detail;
            }
        }
        return item;
    }

    Uri buildDirectPlayUri(PlexItem item) {
        String path = item.partKey == null || item.partKey.isEmpty() ? item.key : item.partKey;
        return Uri.parse(appendToken(toAbsoluteUrl(path)));
    }

    Uri buildTranscodeUri(PlexItem item) {
        String encodedPath = urlEncode(item.key);
        StringBuilder url = new StringBuilder(baseUrl);
        url.append("/video/:/transcode/universal/start.m3u8");
        url.append("?path=").append(encodedPath);
        url.append("&mediaIndex=0");
        url.append("&partIndex=0");
        url.append("&protocol=hls");
        url.append("&fastSeek=1");
        url.append("&directPlay=0");
        url.append("&directStream=1");
        url.append("&subtitleSize=100");
        url.append("&audioBoost=100");
        url.append("&location=lan");
        url.append("&X-Plex-Token=").append(urlEncode(token));
        appendPlexIdentity(url);
        return Uri.parse(url.toString());
    }

    String getBaseUrl() {
        return baseUrl;
    }

    private InputStream openXml(String key) throws IOException {
        String url = appendToken(toAbsoluteUrl(key));
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(12000);
        connection.setReadTimeout(30000);
        connection.setRequestProperty("Accept", "application/xml");
        connection.setRequestProperty("X-Plex-Product", "PerPlex");
        connection.setRequestProperty("X-Plex-Version", "0.1.0");
        connection.setRequestProperty("X-Plex-Client-Identifier", CLIENT_ID);

        int status = connection.getResponseCode();
        if (status < 200 || status >= 300) {
            String message = status == 401
                    ? "Plex rejected the request. Check the token."
                    : "Plex returned HTTP " + status + ".";
            connection.disconnect();
            throw new IOException(message);
        }
        return new BufferedInputStream(connection.getInputStream());
    }

    private List<PlexItem> parseItems(InputStream stream, boolean sections)
            throws IOException, XmlPullParserException {
        try (InputStream input = stream) {
            XmlPullParser parser = Xml.newPullParser();
            parser.setInput(input, StandardCharsets.UTF_8.name());
            List<PlexItem> items = new ArrayList<>();

            int event = parser.getEventType();
            while (event != XmlPullParser.END_DOCUMENT) {
                if (event == XmlPullParser.START_TAG) {
                    String tag = parser.getName();
                    if ("Directory".equals(tag)) {
                        items.add(parseDirectory(parser, sections));
                    } else if ("Video".equals(tag)) {
                        items.add(parseVideo(parser));
                    }
                }
                event = parser.next();
            }
            return items;
        }
    }

    private PlexItem parseDirectory(XmlPullParser parser, boolean section) {
        String title = attr(parser, "title");
        String type = attr(parser, "type");
        String key = attr(parser, "key");
        String secondary = attr(parser, "summary");

        if (section) {
            String path = "/library/sections/" + key + "/all";
            String subtitle = type.isEmpty() ? "Library" : capitalize(type) + " library";
            return new PlexItem(PlexItem.Kind.SECTION, title, subtitle, path, type, "");
        }

        String subtitle = secondary.isEmpty() ? capitalize(type) : secondary;
        return new PlexItem(PlexItem.Kind.DIRECTORY, title, subtitle, key, type, "");
    }

    private PlexItem parseVideo(XmlPullParser parser) throws XmlPullParserException, IOException {
        String title = attr(parser, "title");
        String type = attr(parser, "type");
        String key = attr(parser, "key");
        String year = attr(parser, "year");
        String grandparent = attr(parser, "grandparentTitle");
        String index = attr(parser, "index");
        String parentIndex = attr(parser, "parentIndex");
        String duration = attr(parser, "duration");
        String partKey = "";

        int depth = parser.getDepth();
        while (parser.next() != XmlPullParser.END_DOCUMENT) {
            if (parser.getEventType() == XmlPullParser.START_TAG && "Part".equals(parser.getName())) {
                partKey = attr(parser, "key");
            } else if (parser.getEventType() == XmlPullParser.END_TAG && parser.getDepth() == depth) {
                break;
            }
        }

        String subtitle = buildVideoSubtitle(type, grandparent, parentIndex, index, year, duration);
        return new PlexItem(PlexItem.Kind.VIDEO, title, subtitle, key, type, partKey);
    }

    private String buildVideoSubtitle(
            String type,
            String grandparent,
            String parentIndex,
            String index,
            String year,
            String duration
    ) {
        List<String> parts = new ArrayList<>();
        if (!grandparent.isEmpty()) {
            String episode = "";
            if (!parentIndex.isEmpty() && !index.isEmpty()) {
                episode = String.format(Locale.US, "S%s E%s", parentIndex, index);
            }
            parts.add(episode.isEmpty() ? grandparent : grandparent + " - " + episode);
        } else if (!year.isEmpty()) {
            parts.add(year);
        } else if (!type.isEmpty()) {
            parts.add(capitalize(type));
        }

        long minutes = parseLong(duration) / 60000L;
        if (minutes > 0) {
            parts.add(minutes + " min");
        }
        return join(parts, " | ");
    }

    private String appendToken(String url) {
        StringBuilder builder = new StringBuilder(url);
        if (url.contains("?")) {
            builder.append("&");
        } else {
            builder.append("?");
        }
        builder.append("X-Plex-Token=").append(urlEncode(token));
        appendPlexIdentity(builder);
        return builder.toString();
    }

    private void appendPlexIdentity(StringBuilder builder) {
        builder.append("&X-Plex-Product=PerPlex");
        builder.append("&X-Plex-Version=0.1.0");
        builder.append("&X-Plex-Client-Identifier=").append(CLIENT_ID);
    }

    private String toAbsoluteUrl(String key) {
        if (key == null || key.trim().isEmpty()) {
            return baseUrl;
        }

        String trimmed = key.trim();
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            return trimmed;
        }
        if (trimmed.startsWith("/")) {
            return baseUrl + trimmed;
        }
        return baseUrl + "/" + trimmed;
    }

    private static String normalizeBaseUrl(String value) {
        String normalized = value == null ? "" : value.trim();
        if (normalized.isEmpty()) {
            normalized = "http://192.168.1.100:32400";
        }
        if (!normalized.startsWith("http://") && !normalized.startsWith("https://")) {
            normalized = "http://" + normalized;
        }
        while (normalized.endsWith("/")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        return normalized;
    }

    private static String attr(XmlPullParser parser, String name) {
        String value = parser.getAttributeValue(null, name);
        return value == null ? "" : value;
    }

    private static String capitalize(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        return value.substring(0, 1).toUpperCase(Locale.US) + value.substring(1);
    }

    private static String join(List<String> values, String separator) {
        StringBuilder builder = new StringBuilder();
        for (String value : values) {
            if (value == null || value.isEmpty()) {
                continue;
            }
            if (builder.length() > 0) {
                builder.append(separator);
            }
            builder.append(value);
        }
        return builder.toString();
    }

    private static long parseLong(String value) {
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException ignored) {
            return 0L;
        }
    }

    private static String urlEncode(String value) {
        try {
            return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8.name());
        } catch (Exception ignored) {
            return "";
        }
    }
}
