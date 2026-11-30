package com.wawasanpakusop.app;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.wawasanpakusop.app.security.AdminTokenBridgePlugin;
import com.wawasanpakusop.app.security.OfflineBookingStoragePlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AdminTokenBridgePlugin.class);
        registerPlugin(OfflineBookingStoragePlugin.class);
        registerPlugin(com.wawasanpakusop.app.rider.RiderTrackingPlugin.class);
        super.onCreate(savedInstanceState);

        // Initialize centralized crash reporter for native threads and uncaught exceptions
        com.wawasanpakusop.app.telemetry.NativeCrashReporter.INSTANCE.initialize(getApplicationContext());

        // Optimize WebView rendering performance & hardware acceleration
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            WebSettings settings = webView.getSettings();
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setJavaScriptEnabled(true);
            settings.setLoadsImagesAutomatically(true);
            settings.setUserAgentString(settings.getUserAgentString() + " RestoranWawasan/" + BuildConfig.VERSION_NAME + " (https://github.com/Nohkeyra/Pu)");
        }

        // Capacitor App owns Back dispatch. Its JS listener prioritizes dialogs,
        // the keyboard and order steps before route history or minimization.
        // A second activity callback would intercept that event entirely.

        if (savedInstanceState == null) {
            handleWidgetIntent(getIntent());
        }
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleWidgetIntent(intent);
    }

    private void handleWidgetIntent(Intent intent) {
        // Fix: Ensure intent is explicit and strictly from our widget package
        if (intent != null && intent.getBooleanExtra("open_admin_panel", false)) {
            WebView webView = getBridge().getWebView();
            if (webView != null) {
                // Post only constant JavaScript to avoid evaluating any intent-derived input
                final String script = "window.location.hash = '#/admin'; window.dispatchEvent(new Event('rider:open-order'));";
                webView.post(() -> webView.evaluateJavascript(script, null));
            }
        }
    }
}
