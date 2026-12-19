package com.wawasanpakusop.app.widget;

import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.Button;
import android.widget.TextView;
import android.widget.Toast;

import androidx.fragment.app.FragmentActivity;

import com.wawasanpakusop.app.BuildConfig;
import com.wawasanpakusop.app.MainActivity;
import com.wawasanpakusop.app.R;
import com.wawasanpakusop.app.security.SecureStorage;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Bottom-sheet style Activity that opens over the home screen when an order card
 * in "Order! Order!" or "Respond" is tapped.
 * Displays Date & Time, Meal Type, Menu, and Location details without leaving the home screen.
 * A pending order also gets "Lulus" and "Tolak"; each asks for the phone's fingerprint or
 * screen lock before it is sent.
 */
public class OrderDetailActivity extends FragmentActivity {

    private static final String DECISION_ENDPOINT = "/api/widget/order-decision";
    private static final ExecutorService executor = Executors.newSingleThreadExecutor();

    private Button approveBtn;
    private Button rejectBtn;
    private View reasonSection;
    private boolean sending;
    /** True after "Tolak": reasons are shown and the gold button confirms the rejection. */
    private boolean rejecting;
    /** Reason code sent with a rejection ("full", "date", "pax", "area"), or null for none. */
    private String reasonCode;
    private final java.util.Map<String, TextView> reasonChips = new java.util.LinkedHashMap<>();
    private static final java.util.Map<String, String> REASON_LABELS = new java.util.LinkedHashMap<>();
    static {
        REASON_LABELS.put("full", "Slot penuh");
        REASON_LABELS.put("date", "Tarikh / masa tidak sesuai");
        REASON_LABELS.put("pax", "Bilangan pax");
        REASON_LABELS.put("area", "Luar kawasan penghantaran");
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_order_detail);

        String orderId = getIntent().getStringExtra("order_id");
        String dateTime = getIntent().getStringExtra("date_time");
        String mealType = getIntent().getStringExtra("meal_type");
        String menu = getIntent().getStringExtra("menu");
        String location = getIntent().getStringExtra("location");
        String locationDetails = getIntent().getStringExtra("location_details");
        int pax = getIntent().getIntExtra("pax", 0);
        String clientName = getIntent().getStringExtra("client_name");
        String status = getIntent().getStringExtra("status");

        TextView statusBadge = findViewById(R.id.detail_status_badge);
        TextView headerTitle = findViewById(R.id.popup_header_title);
        TextView clientSummary = findViewById(R.id.popup_header_subtitle);
        TextView dateTimeText = findViewById(R.id.detail_date_time);
        TextView paxChip = findViewById(R.id.detail_pax_chip);
        TextView mealTypeText = findViewById(R.id.detail_meal_type);
        TextView menuText = findViewById(R.id.detail_menu);
        TextView locationText = findViewById(R.id.detail_location);
        TextView locationDetailsText = findViewById(R.id.detail_location_details);
        Button closeBtn = findViewById(R.id.detail_close_btn);
        Button openAppBtn = findViewById(R.id.detail_open_app_btn);
        View decisionRow = findViewById(R.id.detail_decision_row);
        approveBtn = findViewById(R.id.detail_approve_btn);
        rejectBtn = findViewById(R.id.detail_reject_btn);
        reasonSection = findViewById(R.id.detail_reason_section);
        reasonChips.put("full", findViewById(R.id.detail_reason_full));
        reasonChips.put("date", findViewById(R.id.detail_reason_date));
        reasonChips.put("pax", findViewById(R.id.detail_reason_pax));
        reasonChips.put("area", findViewById(R.id.detail_reason_area));

        // The Respond widget opens the same popup under its own name.
        String popupTitle = getIntent().getStringExtra("popup_title");
        headerTitle.setText(popupTitle != null && !popupTitle.trim().isEmpty() ? popupTitle.trim() : "Order! Order!");

        // Status chip, in Malay, coloured like the widget: gold while waiting, green once approved.
        String key = status != null ? status.trim().toLowerCase(java.util.Locale.ROOT) : "pending";
        if (key.isEmpty()) key = "pending";
        statusBadge.setText(statusLabel(key));
        if ("pending".equals(key)) {
            statusBadge.setBackgroundResource(R.drawable.popup_chip_gold);
            statusBadge.setTextColor(getResources().getColor(R.color.widget_dark_gold, getTheme()));
        } else if ("approved".equals(key)) {
            statusBadge.setBackgroundResource(R.drawable.popup_chip_green);
            statusBadge.setTextColor(getResources().getColor(R.color.popup_green_text, getTheme()));
        }

        String nameStr = (clientName != null && !clientName.trim().isEmpty() && !"N/A".equalsIgnoreCase(clientName))
            ? clientName.trim()
            : "Tempahan katering";
        clientSummary.setText(nameStr);
        paxChip.setText(pax + " pax");

        // 1. Date & Time
        dateTimeText.setText((dateTime != null && !dateTime.trim().isEmpty()) ? dateTime : "Tarikh belum ditetapkan");

        // 2. Meal Type
        mealTypeText.setText((mealType != null && !mealType.trim().isEmpty()) ? mealType : "Katering Utama");

        // 3. Menu
        menuText.setText((menu != null && !menu.trim().isEmpty()) ? menu : "Menu belum ditentukan");

        // 4. Location
        locationText.setText((location != null && !location.trim().isEmpty()) ? location : "Lokasi belum dinyatakan");

        // 5. Block / floor / room for the rider (hidden when the customer left it empty)
        if (locationDetails != null && !locationDetails.trim().isEmpty()) {
            locationDetailsText.setText(locationDetails.trim());
            locationDetailsText.setVisibility(View.VISIBLE);
        } else {
            locationDetailsText.setVisibility(View.GONE);
        }

        closeBtn.setOnClickListener(v -> finish());

        boolean isPending = status == null || status.trim().isEmpty() || "pending".equalsIgnoreCase(status.trim());
        if (isPending && orderId != null && !orderId.isEmpty()) {
            decisionRow.setVisibility(View.VISIBLE);
            // One gold button per sheet: while Lulus is shown, "Buka aplikasi" steps back.
            openAppBtn.setBackgroundResource(R.drawable.popup_button_secondary);
            openAppBtn.setTextColor(getResources().getColor(R.color.widget_dark_ink, getTheme()));
            openAppBtn.setTypeface(null, android.graphics.Typeface.NORMAL);
            // Keep the two button rows close together, as one group.
            View navRow = findViewById(R.id.detail_nav_row);
            android.view.ViewGroup.MarginLayoutParams lp = (android.view.ViewGroup.MarginLayoutParams) navRow.getLayoutParams();
            lp.topMargin = Math.round(8 * getResources().getDisplayMetrics().density);
            navRow.setLayoutParams(lp);
            String who = nameStr + "  •  " + pax + " pax";
            String when = (dateTime != null && !dateTime.trim().isEmpty()) ? dateTime.trim() : null;
            for (java.util.Map.Entry<String, TextView> chip : reasonChips.entrySet()) {
                chip.getValue().setOnClickListener(v -> selectReason(
                    chip.getKey().equals(reasonCode) ? null : chip.getKey()));
            }
            approveBtn.setOnClickListener(v -> {
                if (!rejecting) {
                    WidgetAuthGate.confirm(
                        this, "Luluskan tempahan?", who,
                        (when != null ? when + "\n" : "") + "Pelanggan akan dimaklumkan.",
                        () -> sendDecision(orderId, "approve", null));
                    return;
                }
                final String code = reasonCode;
                String reasonLine = code != null ? "Sebab: " + REASON_LABELS.get(code) : "Tanpa sebab";
                WidgetAuthGate.confirm(
                    this, "Tolak tempahan?", who,
                    (when != null ? when + "\n" : "") + reasonLine + "\nPelanggan akan dimaklumkan.",
                    () -> sendDecision(orderId, "reject", code));
            });
            // First "Tolak" shows the reasons; there it becomes "Kembali".
            rejectBtn.setOnClickListener(v -> setRejecting(!rejecting));
        } else {
            decisionRow.setVisibility(View.GONE);
        }

        openAppBtn.setOnClickListener(v -> {
            Intent appIntent = new Intent(this, MainActivity.class);
            appIntent.putExtra("open_admin_panel", true);
            if (orderId != null) {
                appIntent.putExtra("order_id", orderId);
            }
            appIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(appIntent);
            finish();
        });
    }

    private void setSending(boolean value) {
        sending = value;
        approveBtn.setEnabled(!value);
        rejectBtn.setEnabled(!value);
        for (TextView chip : reasonChips.values()) chip.setEnabled(!value);
        approveBtn.setText(value ? "Menghantar…" : (rejecting ? "Sahkan tolak" : "Lulus"));
    }

    private void setRejecting(boolean value) {
        rejecting = value;
        reasonSection.setVisibility(value ? View.VISIBLE : View.GONE);
        if (!value) selectReason(null);
        approveBtn.setText(value ? "Sahkan tolak" : "Lulus");
        rejectBtn.setText(value ? "Kembali" : "Tolak");
        rejectBtn.setTextColor(getResources().getColor(value ? R.color.widget_dark_ink : R.color.widget_dark_late, getTheme()));
    }

    private void selectReason(String code) {
        reasonCode = code;
        for (java.util.Map.Entry<String, TextView> chip : reasonChips.entrySet()) {
            boolean on = chip.getKey().equals(code);
            chip.getValue().setBackgroundResource(on ? R.drawable.popup_chip_gold : R.drawable.popup_chip);
            chip.getValue().setTextColor(getResources().getColor(on ? R.color.widget_dark_gold : R.color.widget_dark_muted, getTheme()));
            chip.getValue().setSelected(on);
        }
    }

    /** Sends the decision; the server only changes an order that is still pending. */
    private void sendDecision(String orderId, String decision, String reason) {
        if (sending) return;
        String adminToken = SecureStorage.INSTANCE.getAdminToken(this);
        if (adminToken == null || adminToken.isEmpty()) {
            Toast.makeText(this, "Sila buka aplikasi dan log masuk sebagai admin dahulu.", Toast.LENGTH_LONG).show();
            return;
        }
        setSending(true);
        executor.execute(() -> {
            int code = 0;
            String message;
            boolean ok = false;
            try {
                JSONObject body = new JSONObject();
                body.put("orderId", orderId);
                body.put("decision", decision);
                if (reason != null) body.put("reason", reason);
                HttpURLConnection conn = (HttpURLConnection) new URL(BuildConfig.API_BASE_URL + DECISION_ENDPOINT).openConnection();
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                conn.setRequestProperty("Authorization", "Bearer " + adminToken);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(20000);
                conn.setDoOutput(true);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
                code = conn.getResponseCode();
                StringBuilder sb = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                        code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) sb.append(line);
                }
                conn.disconnect();
                JSONObject json = new JSONObject(sb.length() > 0 ? sb.toString() : "{}");
                ok = code == 200 && json.optBoolean("success", false);
                if (ok) {
                    message = json.optString("message", "Berjaya.");
                } else if (code == 401 || code == 403) {
                    SecureStorage.setWidgetAuthExpired(getApplicationContext(), true);
                    com.wawasanpakusop.app.widgets.WidgetTokenRefreshWorker.triggerImmediate(getApplicationContext());
                    message = "Sesi tamat. Buka aplikasi untuk log masuk semula.";
                } else if (code == 409) {
                    message = "Tempahan ini sudah berubah status. Segar semula widget.";
                } else {
                    message = json.optString("error", "Gagal dihantar. Cuba lagi.");
                }
            } catch (Exception e) {
                // Not queued offline on purpose: approving or rejecting tells the customer, so it must not go out later unseen.
                message = "Tiada sambungan. Tiada apa-apa dihantar.";
            }
            final boolean success = ok;
            final String text = message;
            new Handler(Looper.getMainLooper()).post(() -> {
                setSending(false);
                Toast.makeText(getApplicationContext(), (success ? "✓ " : "✗ ") + text, Toast.LENGTH_LONG).show();
                if (success) {
                    WidgetUpdateService.fetchAndUpdate(getApplicationContext(), new int[0], null);
                    RespondFetchService.fetchAndUpdate(getApplicationContext(), new int[0], null);
                    finish();
                }
            });
        });
    }

    private static String statusLabel(String key) {
        switch (key) {
            case "pending": return "Menunggu";
            case "approved": return "Diluluskan";
            case "billed": return "Dibil";
            case "in_transit": return "Dalam perjalanan";
            case "cancel_requested": return "Minta batal";
            default: return key.isEmpty() ? "Menunggu" : Character.toUpperCase(key.charAt(0)) + key.substring(1).replace('_', ' ');
        }
    }
}
