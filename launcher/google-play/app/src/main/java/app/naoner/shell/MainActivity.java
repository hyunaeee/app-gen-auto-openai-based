package app.naoner.shell;

import android.app.Activity;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;

public final class MainActivity extends Activity {
    private static final String ENTRY = "https://localhost/index.html";
    private WebView app;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        app = new WebView(this);
        app.setOnApplyWindowInsetsListener((view, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            }
            return insets;
        });
        app.getSettings().setJavaScriptEnabled(true);
        app.getSettings().setDomStorageEnabled(true);
        app.getSettings().setAllowFileAccess(false);
        app.getSettings().setAllowContentAccess(false);
        app.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !ENTRY.equals(request.getUrl().buildUpon().fragment(null).build().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (ENTRY.equals(request.getUrl().toString())) {
                    try { return new WebResourceResponse("text/html", "UTF-8", getAssets().open("index.html")); }
                    catch (IOException missing) { return new WebResourceResponse("text/plain", "UTF-8", null); }
                }
                if ("localhost".equals(request.getUrl().getHost())) return new WebResourceResponse("text/plain", "UTF-8", null);
                return null;
            }
        });
        setContentView(app);
        app.loadUrl(ENTRY);
    }
    @Override public void onBackPressed() {
        if (app.canGoBack()) app.goBack(); else super.onBackPressed();
    }
}
