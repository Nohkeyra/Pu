package com.wawasanpakusop.app.widget;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import com.wawasanpakusop.app.BuildConfig;
import com.wawasanpakusop.app.security.SecureStorage;
import com.wawasanpakusop.app.telemetry.NativeCrashReporter;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Fetches the orders still waiting for an approve / reject decision for the
 * "Respond" widget. Same rules as the pricing widget: admin token only, cache in
 * encrypted preferences, and drop the cache when the session ends.
 */
public class RespondFetchService {

    private static final String ENDPOINT = "/api/widget/pending-orders?limit=50";
    private static final int TIMEOUT_MS = 15000;

    public static final String PREF_ORDERS_JSON = "cached_respond_orders_json";
    public static final String PREF_COUNT = "cached_respond_orders_count";
    public static final String PREF_LAST_SUCCESS_AT = "cached_respond_orders_last_success_at";

    private static final ExecutorService executor = Executors.newSingleThreadExecutor();

    public static void fetchAndUpdate(Context context, int[] appWidgetIds, BroadcastReceiver.PendingResult pendingResult) {
        executor.execute(() -> {
            String ordersJson = null;
            int count = 0;
            boolean success = false;
            boolean authRejected = false;
            boolean tokenExisted = false;
            boolean serverAuthFailed = false;

            HttpURLConnection conn = null;
            try {
                String adminToken = SecureStorage.INSTANCE.getAdminToken(context);
                tokenExisted = adminToken != null && !adminToken.isEmpty();
                if (!tokenExisted) {
                    authRejected = true;
                    throw new SecurityException("Missing admin session token");
                }

                URL url = new URL(BuildConfig.API_BASE_URL + ENDPOINT);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setRequestProperty("Authorization", "Bearer " + adminToken);
                conn.setConnectTimeout(TIMEOUT_MS);
                conn.setReadTimeout(TIMEOUT_MS);

                int code = conn.getResponseCode();
                if (code == 200) {
                    try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()))) {
                        StringBuilder sb = new StringBuilder();
                        String line;
                        while ((line = reader.readLine()) != null) sb.append(line);

                        JSONObject json = new JSONObject(sb.toString());
                        if (json.optBoolean("success", false) && json.has("orders")) {
                            ordersJson = json.getJSONArray("orders").toString();
                            // count is the full number waiting; the list itself is capped at 50.
                            count = json.optInt("count", json.getJSONArray("orders").length());
                            success = true;
                        }
                    }
                } else if (code == 401 || code == 403) {
                    authRejected = true;
                    serverAuthFailed = true;
                }
            } catch (Exception e) {
                success = false;
                if (!(e instanceof SecurityException)) {
                    NativeCrashReporter.INSTANCE.recordException(e, java.util.Collections.singletonMap("component", "RespondFetchService"));
                }
            } finally {
                if (conn != null) conn.disconnect();
            }

            try {
                if (authRejected) {
                    if (serverAuthFailed) {
                        SecureStorage.setWidgetAuthExpired(context, true);
                    }
                    // Never keep admin order data after logout or a rejected token.
                    clearCache(context);
                    if (tokenExisted && serverAuthFailed) {
                        com.wawasanpakusop.app.widgets.WidgetTokenRefreshWorker.triggerImmediate(context);
                    }
                } else if (success && ordersJson != null) {
                    SecureStorage.setWidgetAuthExpired(context, false);
                    SecureStorage.INSTANCE.getPrefs(context).edit()
                        .putString(PREF_ORDERS_JSON, ordersJson)
                        .putString(PREF_COUNT, Integer.toString(count))
                        .putString(PREF_LAST_SUCCESS_AT, Long.toString(System.currentTimeMillis()))
                        .apply();
                    com.wawasanpakusop.app.widgets.WidgetTokenRefreshWorker.schedulePeriodic(context);
                }
            } catch (Exception e) {
                android.util.Log.e("RespondFetchService", "Could not persist secure widget cache", e);
            }

            new Handler(Looper.getMainLooper()).post(() -> {
                com.wawasanpakusop.app.widgets.WidgetRefreshState.clear(context, com.wawasanpakusop.app.widgets.WidgetRefreshState.RESPOND);
                com.wawasanpakusop.app.widgets.RespondWidgetUpdater.refresh(context);
                if (pendingResult != null) {
                    pendingResult.finish();
                }
            });
        });
    }

    /** Removes the cached list; used on logout and when the session is rejected. */
    public static void clearCache(Context context) {
        SecureStorage.INSTANCE.getPrefs(context).edit()
            .remove(PREF_ORDERS_JSON)
            .remove(PREF_COUNT)
            .remove(PREF_LAST_SUCCESS_AT)
            .apply();
    }
}
