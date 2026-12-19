package com.wawasanpakusop.app.widget;

import androidx.annotation.NonNull;

import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/**
 * The app's single Firebase messaging service. It keeps everything the push plugin
 * does (notifications and tokens reach the web app as before) and, when the server
 * says an order was added or changed, fetches fresh data for the home-screen widgets
 * so "Respond" shows a new order within seconds instead of at the next 30-minute update.
 * Each fetch still needs the admin token; without one nothing is fetched.
 */
public class WidgetPushService extends MessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);
        Map<String, String> data = remoteMessage.getData();
        String type = data != null ? data.get("type") : null;
        if ("widget_refresh".equals(type) || "new_order".equals(type)) {
            RespondFetchService.fetchAndUpdate(getApplicationContext(), new int[0], null);
            WidgetUpdateService.fetchAndUpdate(getApplicationContext(), new int[0], null);
            PricingWidgetFetchService.fetchAndUpdate(getApplicationContext(), new int[0], null);
        }
    }
}
