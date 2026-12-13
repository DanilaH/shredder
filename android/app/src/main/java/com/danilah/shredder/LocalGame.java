package com.danilah.shredder;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/** A fixed HTTPS origin gives DOM storage a stable key without a file: bridge.
 * No URL chosen by a launch Intent, the network, page content or an ad can
 * navigate the game WebView. All non-package requests end locally with a 404.
 */
class LocalGame extends WebViewClient {
    static final String HOST = "appassets.androidplatform.net";
    static final String START = "https://" + HOST + "/index.html";
    private static final String POLICY =
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; " +
        "connect-src 'none'; worker-src 'none'; frame-src 'none'; " +
        "form-action 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
    private final AssetManager assets;
    LocalGame(AssetManager assets) { this.assets = assets; }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return true;
    }
    static String mime(String path) {
        if (path == null || !path.matches("/([a-zA-Z0-9_-]+/)*[a-zA-Z0-9_.-]+") ||
                path.contains("..")) return null;
        if (path.equals("/index.html")) return "text/html";
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".webp")) return "image/webp";
        if (path.endsWith(".ogg")) return "audio/ogg";
        if (path.endsWith(".wav")) return "audio/wav";
        return null;
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        String path = url.getEncodedPath();
        String mime = mime(path);
        if ("GET".equals(request.getMethod()) && "https".equals(url.getScheme()) &&
                HOST.equals(url.getAuthority()) && mime != null &&
                (!request.isForMainFrame() || START.equals(url.toString()))) {
            try {
                InputStream stream = assets.open(path.substring(1), AssetManager.ACCESS_STREAMING);
                Map<String,String> headers = new HashMap<>();
                headers.put("Content-Security-Policy", POLICY);
                headers.put("Cache-Control", "no-store");
                headers.put("X-Content-Type-Options", "nosniff");
                return new WebResourceResponse(mime, mime.startsWith("text/") || mime.endsWith("javascript")
                        ? "UTF-8" : null, 200, "OK", headers, stream);
            } catch (IOException absent) { /* Deliberately no network fallback. */ }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }
}
