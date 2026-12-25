package com.wawasanpakusop.app.widget;

import android.os.AsyncTask;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.fragment.app.FragmentActivity;

import com.wawasanpakusop.app.BuildConfig;
import com.wawasanpakusop.app.R;
import com.wawasanpakusop.app.widgets.PricingWidgetUpdater;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Transparent bottom-sheet-style Activity that opens when tapping a "Tetapkan
 * Harga" row in the pricing widget. Shows one price-per-pax input per meal
 * type present in that specific order, calculates the live total, and on
 * submit calls POST /api/widget/set-pricing which — server-side — computes
 * the final total, generates the official invoice PDF, emails it to the
 * customer, and marks the order 'billed'.
 *
 * This looks like a small popup over the home screen (the widget stays
 * visible behind it) rather than opening the full app — true inline typing
 * directly inside a RemoteViews AppWidget surface isn't reliably supported
 * across Android versions, so this is the standard, stable pattern for
 * "quick input from a widget" on Android.
 */
public class PricingInputActivity extends FragmentActivity {

    private String orderId;
    private int quantity;
    private String mealsLabel;
    private String companyName;
    private boolean isBilled;
    private boolean isConsolidated;

    private LinearLayout rowBreakfast, rowLunch, rowHitea;
    private EditText inputBreakfast, inputLunch, inputHitea;
    private TextView totalPreview, orderSummaryText, menuPreviewText;
    private TextView dateChip, paxChip, mealsChip;
    private TextView lineBreakfast, lineLunch, lineHitea;
    private View fieldBreakfast, fieldLunch, fieldHitea, dividerLunch, dividerHitea;
    private Button submitBtn, cancelBtn;

    private boolean hasBreakfast, hasLunch, hasHitea;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_pricing_input);

        orderId = getIntent().getStringExtra("order_id");
        companyName = getIntent().getStringExtra("company_name");
        String menu = getIntent().getStringExtra("menu");
        quantity = getIntent().getIntExtra("quantity", 0);
        mealsLabel = getIntent().getStringExtra("meals_label");
        isBilled = getIntent().getBooleanExtra("is_billed", false);
        isConsolidated = getIntent().getBooleanExtra("is_consolidated", false);

        bindViews();

        if (orderId == null || orderId.isEmpty()) {
            Toast.makeText(this, "Ralat: Order ID tiada.", Toast.LENGTH_SHORT).show();
            finish();
            return;
        }

        // Privileged pricing requires an admin session token; no APK-shared-key fallback.
        String adminToken = com.wawasanpakusop.app.security.SecureStorage.INSTANCE.getAdminToken(this);
        if (adminToken == null || adminToken.isEmpty()) {
            Toast.makeText(this, "Akses Terhad: Sila sahkan kelayakan pentadbir.", Toast.LENGTH_LONG).show();
            finish();
            return;
        }

        if (isBilled) {
            Toast.makeText(this, "Tempahan ini sudah dibil dan invois telah dihantar.", Toast.LENGTH_LONG).show();
            finish();
            return;
        }

        orderSummaryText.setText(companyName != null && !companyName.trim().isEmpty() ? companyName.trim() : "Pelanggan");
        String dateLabel = getIntent().getStringExtra("date_label");
        if (dateLabel != null && !dateLabel.isEmpty()) {
            dateChip.setText(dateLabel);
            if (getIntent().getBooleanExtra("is_past", false)) {
                dateChip.setBackgroundResource(R.drawable.popup_chip_late);
                dateChip.setTextColor(getResources().getColor(R.color.widget_dark_late, getTheme()));
            }
        } else {
            dateChip.setVisibility(View.GONE);
        }
        paxChip.setText(quantity + " pax");
        if (mealsLabel != null && !mealsLabel.isEmpty()) mealsChip.setText(mealsLabel); else mealsChip.setVisibility(View.GONE);
        menuPreviewText.setText(menu != null && !menu.isEmpty() ? "Menu: " + menu : "");
        menuPreviewText.setVisibility(menu != null && !menu.isEmpty() ? View.VISIBLE : View.GONE);

        // Show only the meal-type rows actually present in this order.
        String meals = mealsLabel != null ? mealsLabel : "";
        hasBreakfast = meals.contains("Sarapan") || meals.toLowerCase().contains("breakfast");
        hasLunch = meals.contains("Tengahari") || meals.toLowerCase().contains("lunch");
        hasHitea = meals.contains("Hi-Tea") || meals.toLowerCase().contains("hi-tea") || meals.toLowerCase().contains("hi_tea");

        // Fallback: if label parsing found nothing (unexpected format), show all three.
        if (!hasBreakfast && !hasLunch && !hasHitea) {
            hasBreakfast = true; hasLunch = true; hasHitea = true;
        }

        rowBreakfast.setVisibility(hasBreakfast ? View.VISIBLE : View.GONE);
        rowLunch.setVisibility(hasLunch ? View.VISIBLE : View.GONE);
        rowHitea.setVisibility(hasHitea ? View.VISIBLE : View.GONE);
        // A line between rows only where two rows meet.
        dividerLunch.setVisibility(hasLunch && hasBreakfast ? View.VISIBLE : View.GONE);
        dividerHitea.setVisibility(hasHitea && (hasBreakfast || hasLunch) ? View.VISIBLE : View.GONE);
        highlightWhenTyping(inputBreakfast, fieldBreakfast);
        highlightWhenTyping(inputLunch, fieldLunch);
        highlightWhenTyping(inputHitea, fieldHitea);

        TextWatcher recalc = new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { updateTotalPreview(); }
            @Override public void afterTextChanged(Editable s) {}
        };
        inputBreakfast.addTextChangedListener(recalc);
        inputLunch.addTextChangedListener(recalc);
        inputHitea.addTextChangedListener(recalc);

        cancelBtn.setOnClickListener(v -> finish());
        submitBtn.setOnClickListener(v -> confirmThenSubmit());

        updateTotalPreview();
    }

    private void bindViews() {
        rowBreakfast = findViewById(R.id.price_row_breakfast);
        rowLunch = findViewById(R.id.price_row_lunch);
        rowHitea = findViewById(R.id.price_row_hitea);
        inputBreakfast = findViewById(R.id.price_input_breakfast);
        inputLunch = findViewById(R.id.price_input_lunch);
        inputHitea = findViewById(R.id.price_input_hitea);
        totalPreview = findViewById(R.id.price_input_total_preview);
        orderSummaryText = findViewById(R.id.popup_header_subtitle);
        ((TextView) findViewById(R.id.popup_header_title)).setText("Set Price");
        menuPreviewText = findViewById(R.id.price_input_menu_preview);
        submitBtn = findViewById(R.id.price_input_submit_btn);
        cancelBtn = findViewById(R.id.price_input_cancel_btn);
        dateChip = findViewById(R.id.price_input_date_chip);
        paxChip = findViewById(R.id.price_input_pax_chip);
        mealsChip = findViewById(R.id.price_input_meals_chip);
        lineBreakfast = findViewById(R.id.price_line_breakfast);
        lineLunch = findViewById(R.id.price_line_lunch);
        lineHitea = findViewById(R.id.price_line_hitea);
        fieldBreakfast = findViewById(R.id.price_field_breakfast);
        fieldLunch = findViewById(R.id.price_field_lunch);
        fieldHitea = findViewById(R.id.price_field_hitea);
        dividerLunch = findViewById(R.id.price_divider_lunch);
        dividerHitea = findViewById(R.id.price_divider_hitea);
    }

    /** Gold outline on the price box being typed in. */
    private void highlightWhenTyping(EditText input, View field) {
        input.setOnFocusChangeListener((v, hasFocus) -> field.setBackgroundResource(
            hasFocus ? R.drawable.pricing_input_field_focused : R.drawable.pricing_input_field));
    }

    private static String rm(double amount) {
        return String.format(java.util.Locale.ROOT, "RM %,.2f", amount);
    }

    private double parseOrZero(EditText field) {
        try {
            String text = field.getText().toString().trim();
            if (text.isEmpty()) return 0;
            return Double.parseDouble(text);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private void updateTotalPreview() {
        double breakfast = hasBreakfast ? parseOrZero(inputBreakfast) : 0;
        double lunch = hasLunch ? parseOrZero(inputLunch) : 0;
        double hitea = hasHitea ? parseOrZero(inputHitea) : 0;
        lineBreakfast.setText("× " + quantity + " pax = " + rm(breakfast * quantity));
        lineLunch.setText("× " + quantity + " pax = " + rm(lunch * quantity));
        lineHitea.setText("× " + quantity + " pax = " + rm(hitea * quantity));
        totalPreview.setText(rm((breakfast + lunch + hitea) * quantity));
    }

    /**
     * Setting a price bills the order and emails the invoice to the customer in
     * one step, so the phone's fingerprint or screen lock confirms it first.
     */
    private void confirmThenSubmit() {
        double breakfastPrice = hasBreakfast ? parseOrZero(inputBreakfast) : 0;
        double lunchPrice = hasLunch ? parseOrZero(inputLunch) : 0;
        double hiteaPrice = hasHitea ? parseOrZero(inputHitea) : 0;
        if (breakfastPrice <= 0 && lunchPrice <= 0 && hiteaPrice <= 0) {
            Toast.makeText(this, "Sila isi sekurang-kurangnya satu harga.", Toast.LENGTH_SHORT).show();
            return;
        }

        StringBuilder msg = new StringBuilder();
        double total = 0;
        if (breakfastPrice > 0) { msg.append(priceLine("Sarapan", breakfastPrice)); total += breakfastPrice * quantity; }
        if (lunchPrice > 0) { msg.append(priceLine("Tengahari", lunchPrice)); total += lunchPrice * quantity; }
        if (hiteaPrice > 0) { msg.append(priceLine("Hi-Tea", hiteaPrice)); total += hiteaPrice * quantity; }
        msg.append("Jumlah makanan: ").append(rm(total)).append("\n");
        msg.append("Caj penghantaran dan servis (jika ada) ditambah oleh sistem.\n");
        msg.append(isConsolidated
            ? "Harga disimpan untuk invois gabungan. Tiada emel dihantar sekarang."
            : invoiceRecipientLine());

        // The phone's fingerprint or screen lock is the confirmation; the summary shows inside the prompt.
        WidgetAuthGate.confirm(
            this,
            isConsolidated ? "Sahkan harga" : "Sahkan harga dan hantar invois",
            companyName != null && !companyName.trim().isEmpty() ? companyName.trim() : null,
            msg.toString().trim(),
            this::submitPricing
        );
    }

    /** Names the real recipients; an order loaded before the server sent them keeps the general line. */
    private String invoiceRecipientLine() {
        String to = getIntent().getStringExtra("invoice_email_to");
        String cc = getIntent().getStringExtra("invoice_email_cc");
        if (to == null || to.trim().isEmpty()) return "Invois akan dihantar ke emel pelanggan.";
        return "Invois akan dihantar ke " + to.trim()
            + (cc == null || cc.trim().isEmpty() ? "." : ", salinan ke " + cc.trim() + ".");
    }

    private String priceLine(String meal, double pricePerPax) {
        return meal + ": " + rm(pricePerPax) + " × " + quantity + " pax = " + rm(pricePerPax * quantity) + "\n";
    }

    private void submitPricing() {
        double breakfastPrice = hasBreakfast ? parseOrZero(inputBreakfast) : 0;
        double lunchPrice = hasLunch ? parseOrZero(inputLunch) : 0;
        double hiteaPrice = hasHitea ? parseOrZero(inputHitea) : 0;

        boolean anyEntered = (hasBreakfast && breakfastPrice > 0)
            || (hasLunch && lunchPrice > 0)
            || (hasHitea && hiteaPrice > 0);

        if (!anyEntered) {
            Toast.makeText(this, "Sila isi sekurang-kurangnya satu harga.", Toast.LENGTH_SHORT).show();
            return;
        }

        java.util.Map<String, Double> pricesMap = new java.util.HashMap<>();
        if (hasBreakfast && breakfastPrice > 0) pricesMap.put("breakfast", breakfastPrice);
        if (hasLunch && lunchPrice > 0) pricesMap.put("lunch", lunchPrice);
        if (hasHitea && hiteaPrice > 0) pricesMap.put("hi_tea", hiteaPrice);

        // Offline resilience check
        if (!OfflinePricingQueue.INSTANCE.isOnline(this)) {
            OfflinePricingQueue.INSTANCE.enqueue(this, orderId, pricesMap);
            Toast.makeText(this, "✓ Disimpan di luar talian (menunggu sync). Akan dihantar apabila dalam talian.", Toast.LENGTH_LONG).show();
            PricingWidgetUpdater.refresh(getApplicationContext());
            finish();
            return;
        }

        submitBtn.setEnabled(false);
        submitBtn.setText("Menghantar...");

        try {
            JSONObject prices = new JSONObject(pricesMap);
            JSONObject body = new JSONObject();
            body.put("orderId", orderId);
            body.put("prices", prices);
            body.put("clientTimestamp", System.currentTimeMillis());

            new SubmitPricingTask(pricesMap).execute(body.toString());
        } catch (JSONException e) {
            Toast.makeText(this, "Ralat membina permintaan.", Toast.LENGTH_SHORT).show();
            submitBtn.setEnabled(true);
            submitBtn.setText("Simpan harga");
        }
    }

    private class SubmitPricingTask extends AsyncTask<String, Void, TaskResult> {

        static final String ENDPOINT = "/api/widget/set-pricing";
        private final java.util.Map<String, Double> fallbackPrices;

        SubmitPricingTask(java.util.Map<String, Double> prices) {
            this.fallbackPrices = prices;
        }

        @Override
        protected TaskResult doInBackground(String... params) {
            String requestBody = params[0];
            try {
                String adminToken = com.wawasanpakusop.app.security.SecureStorage.INSTANCE.getAdminToken(PricingInputActivity.this);
                if (adminToken == null || adminToken.isEmpty()) {
                    return new TaskResult(false, "Sila buka aplikasi dan log masuk sebagai admin sebelum menetapkan harga.", null, false, false);
                }

                URL url = new URL(BuildConfig.API_BASE_URL + ENDPOINT);
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                conn.setRequestProperty("Authorization", "Bearer " + adminToken);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(20000);
                conn.setDoOutput(true);

                try (OutputStream os = conn.getOutputStream()) {
                    byte[] input = requestBody.getBytes(StandardCharsets.UTF_8);
                    os.write(input, 0, input.length);
                }

                int code = conn.getResponseCode();
                InputStreamReader streamReader = new InputStreamReader(
                    code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream(),
                    StandardCharsets.UTF_8
                );
                BufferedReader reader = new BufferedReader(streamReader);
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) sb.append(line);
                reader.close();
                conn.disconnect();

                JSONObject json = new JSONObject(sb.toString());
                if (code == 401 || code == 403) {
                    com.wawasanpakusop.app.security.SecureStorage.setWidgetAuthExpired(PricingInputActivity.this, true);
                    com.wawasanpakusop.app.widgets.WidgetTokenRefreshWorker.triggerImmediate(getApplicationContext());
                    return new TaskResult(false, "Sesi tamat. Buka aplikasi untuk log masuk semula.", null, false, true);
                }
                boolean success = json.optBoolean("success", false);
                String message = json.optString(success ? "message" : "error", success ? "Berjaya." : "Ralat tidak diketahui.");
                String invoiceNo = json.optString("invoiceNo", null);

                return new TaskResult(success, message, invoiceNo, false, code == 409);
            } catch (IOException e) {
                // Network disconnect or timeout: queue locally
                OfflinePricingQueue.INSTANCE.enqueue(PricingInputActivity.this, orderId, fallbackPrices);
                return new TaskResult(true, "Rangkaian terputus. Disimpan di luar talian (menunggu sync).", null, true, false);
            } catch (JSONException e) {
                com.wawasanpakusop.app.telemetry.NativeCrashReporter.INSTANCE.recordException(e, java.util.Collections.singletonMap("orderId", orderId));
                // The parser's detail is already in Crashlytics above; the popup shows plain text only.
                return new TaskResult(false, "Format jawapan pelayan tidak sah.", null, false, false);
            }
        }

        @Override
        protected void onPostExecute(TaskResult result) {
            submitBtn.setEnabled(true);
            submitBtn.setText("Simpan harga");

            if (result.success) {
                if (result.isOfflineQueued) {
                    Toast.makeText(PricingInputActivity.this,
                        "⏳ " + result.message,
                        Toast.LENGTH_LONG).show();
                } else {
                    // The server says what really happened: emailed, no email on file, or held for a consolidated invoice.
                    Toast.makeText(PricingInputActivity.this,
                        "✓ " + result.message,
                        Toast.LENGTH_LONG).show();
                }
                PricingWidgetUpdater.refresh(getApplicationContext());
                // A pending order that was just priced is billed, so it leaves Respond.
                RespondFetchService.fetchAndUpdate(getApplicationContext(), new int[0], null);
                finish();
            } else {
                if (result.shouldRefreshWidgets) {
                    PricingWidgetUpdater.refresh(getApplicationContext());
                    com.wawasanpakusop.app.widgets.UpcomingOrdersWidgetUpdater.refresh(getApplicationContext());
                }
                Toast.makeText(PricingInputActivity.this, "✗ " + result.message, Toast.LENGTH_LONG).show();
            }
        }
    }

    private static class TaskResult {
        final boolean success;
        final String message;
        final String invoiceNo;
        final boolean isOfflineQueued;
        final boolean shouldRefreshWidgets;

        TaskResult(boolean success, String message, String invoiceNo, boolean isOfflineQueued, boolean shouldRefreshWidgets) {
            this.success = success;
            this.message = message;
            this.invoiceNo = invoiceNo;
            this.isOfflineQueued = isOfflineQueued;
            this.shouldRefreshWidgets = shouldRefreshWidgets;
        }
    }
}
