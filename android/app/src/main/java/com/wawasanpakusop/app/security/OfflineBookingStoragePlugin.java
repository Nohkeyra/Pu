package com.wawasanpakusop.app.security;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

@CapacitorPlugin(name = "OfflineBookingStorage")
public class OfflineBookingStoragePlugin extends Plugin {
    private static final String QUEUE_KEY = "offline_booking_queue_v1";

    @PluginMethod
    public void read(PluginCall call) {
        try {
            String value = SecureStorage.getString(getContext(), QUEUE_KEY, null);
            JSObject result = new JSObject();
            result.put("value", value == null ? JSONObject.NULL : value);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Protected offline booking storage is unavailable.");
        }
    }

    @PluginMethod
    public void write(PluginCall call) {
        String value = call.getString("value");
        if (value == null) {
            call.reject("An offline booking snapshot is required.");
            return;
        }
        try {
            // Confirm the encrypted write before JavaScript removes a legacy copy.
            if (!SecureStorage.getPrefs(getContext()).edit().putString(QUEUE_KEY, value).commit()) {
                call.reject("Could not save offline bookings.");
                return;
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("Protected offline booking storage is unavailable.");
        }
    }
}
