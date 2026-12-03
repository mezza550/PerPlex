package com.perplex.app;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * One Plex HLS transcode session.
 *
 * Plex only serves start.m3u8 for a session after it has answered a decision request with the
 * same parameters, and it rejects both requests (HTTP 400) unless X-Plex-Platform is set.
 * This class uses plain Java only (no Android APIs), so it can be compiled and checked
 * against a Plex server on a desktop JVM.
 */
final class PlexTranscode {
    static final String PRODUCT = "PerPlex";
    static final String VERSION = "0.1.0";
    static final String CLIENT_ID = "perplex-private-android";
    static final String PLATFORM = "Android";

    private static final String TRANSCODE_PATH = "/video/:/transcode/universal/";

    final String sessionId;
    final String startUrl;
    private final String decisionUrl;
    private final String stopUrl;

    private PlexTranscode(String sessionId, String startUrl, String decisionUrl, String stopUrl) {
        this.sessionId = sessionId;
        this.startUrl = startUrl;
        this.decisionUrl = decisionUrl;
        this.stopUrl = stopUrl;
    }

    /**
     * Builds the URLs for a new session.
     *
     * @param baseUrl     normalized Plex address, for example http://192.168.1.100:32400
     * @param token       Plex token
     * @param metadataKey the item's key, for example /library/metadata/123
     */
    static PlexTranscode create(String baseUrl, String token, String metadataKey) {
        String sessionId = "perplex-android-" + UUID.randomUUID();
        String query = "path=" + encode(metadataKey)
                + "&mediaIndex=0"
                + "&partIndex=0"
                + "&protocol=hls"
                + "&fastSeek=1"
                + "&directPlay=0"
                + "&directStream=1"
                + "&subtitleSize=100"
                + "&audioBoost=100"
                + "&location=lan"
                + "&session=" + encode(sessionId)
                + "&X-Plex-Session-Identifier=" + encode(sessionId)
                + "&X-Plex-Token=" + encode(token)
                + identityQuery();
        String prefix = baseUrl + TRANSCODE_PATH;
        String stop = prefix + "stop?session=" + encode(sessionId)
                + "&X-Plex-Token=" + encode(token)
                + identityQuery();
        return new PlexTranscode(sessionId, prefix + "start.m3u8?" + query, prefix + "decision?" + query, stop);
    }

    /** Asks Plex to prepare the session. Call this off the main thread, before playing startUrl. */
    void prepare() throws IOException {
        int status = request(decisionUrl);
        if (status < 200 || status >= 300) {
            throw new IOException("Plex could not prepare this video (HTTP " + status + ").");
        }
    }

    /** Ends the session on the Plex server. Errors are ignored; Plex also expires idle sessions. */
    void stop() {
        try {
            request(stopUrl);
        } catch (IOException ignored) {
            // The session may already be gone.
        }
    }

    /** Query parameters that identify this app to Plex. Starts with "&". */
    static String identityQuery() {
        return "&X-Plex-Product=" + PRODUCT
                + "&X-Plex-Version=" + VERSION
                + "&X-Plex-Client-Identifier=" + CLIENT_ID
                + "&X-Plex-Platform=" + PLATFORM;
    }

    static String encode(String value) {
        try {
            return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8.name());
        } catch (java.io.UnsupportedEncodingException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private int request(String url) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        try {
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(30000);
            connection.setRequestProperty("X-Plex-Session-Identifier", sessionId);
            return connection.getResponseCode();
        } finally {
            connection.disconnect();
        }
    }
}
