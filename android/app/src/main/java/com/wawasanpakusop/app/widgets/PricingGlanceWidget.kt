package com.wawasanpakusop.app.widgets

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.Action
import androidx.glance.action.ActionParameters
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import com.wawasanpakusop.app.MainActivity
import com.wawasanpakusop.app.R
import com.wawasanpakusop.app.security.SecureStorage
import com.wawasanpakusop.app.widget.OfflinePricingQueue
import com.wawasanpakusop.app.widget.PricingInputActivity
import com.wawasanpakusop.app.widget.PricingWidgetFetchService
import org.json.JSONArray

class RefreshGlanceActionCallback : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        // Show "Memuat…" now; the service repaints with fresh data when the fetch ends.
        WidgetRefreshState.mark(context, WidgetRefreshState.PRICING)
        PricingGlanceWidget().updateAll(context)
        PricingWidgetFetchService.fetchAndUpdate(context, IntArray(0), null)
    }
}

data class GlanceOrderItem(
    val id: String,
    val company: String,
    val menu: String,
    val quantity: Int,
    val mealsLabel: String,
    val status: String,
    val date: String,
    val isPast: Boolean,
    val isPendingSync: Boolean,
    val isBilled: Boolean,
    /** Priced now, invoiced later on a consolidated invoice: no email on save. */
    val isConsolidated: Boolean = false,
    /** Who gets the invoice on save, and who gets a copy; empty when the server is older. */
    val invoiceEmailTo: String = "",
    val invoiceEmailCc: String = ""
)

class PricingGlanceWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val orders: List<GlanceOrderItem> = try {
            loadOrdersFromCache(context)
        } catch (e: Exception) {
            android.util.Log.e("PricingGlanceWidget", "Error reading order cache", e)
            emptyList()
        }
        val lastSuccessAt = try {
            SecureStorage.getString(context, PricingWidgetFetchService.PREF_LAST_SUCCESS_AT, null)
                ?.toLongOrNull() ?: 0L
        } catch (e: Exception) {
            android.util.Log.w("PricingGlanceWidget", "Unable to read cache freshness", e)
            0L
        }
        val isAuthExpired = try {
            SecureStorage.isWidgetAuthExpired(context)
        } catch (e: Exception) {
            false
        }
        val isRefreshing = WidgetRefreshState.isRefreshing(context, WidgetRefreshState.PRICING)
        val look = WidgetLookStore.lookFor(context, id, WidgetKind.PRICING)

        provideContent {
            GlanceTheme {
                CompositionLocalProvider(LocalWidgetLook provides look) {
                    PricingGlanceScreen(context, orders, lastSuccessAt, isAuthExpired, isRefreshing)
                }
            }
        }
    }

    private fun loadOrdersFromCache(context: Context): List<GlanceOrderItem> {
        val rawJson = SecureStorage.getString(context, PricingWidgetFetchService.PREF_ORDERS_JSON, null)
            ?: return emptyList()

        val list = mutableListOf<GlanceOrderItem>()
        val arr = JSONArray(rawJson)
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            fun str(key: String): String = if (o.isNull(key)) "" else o.optString(key, "")
            val orderId = str("id")
            val date = str("eventDate").ifEmpty { str("date") }
            var company = str("to")
            if (company.isEmpty() || company == "N/A") company = str("name")
            if (company.isEmpty()) company = "Pelanggan"
            val mealsLabel = buildMealsLabel(o.optJSONArray("meals"))
            val menu = str("menu").takeUnless { it.isEmpty() || it == "-" } ?: mealsLabel
            val status = str("status").ifEmpty { "pending" }
            list.add(
                GlanceOrderItem(
                    id = orderId,
                    company = company,
                    menu = menu,
                    quantity = o.optInt("quantity", 0),
                    mealsLabel = mealsLabel,
                    status = status,
                    date = date,
                    isPast = o.optBoolean("isPast", WidgetFormat.isPast(date)),
                    isPendingSync = OfflinePricingQueue.hasPendingOrder(context, orderId),
                    isBilled = "billed".equals(status, ignoreCase = true),
                    isConsolidated = str("billingMode") == "consolidated",
                    invoiceEmailTo = str("invoiceEmailTo"),
                    invoiceEmailCc = str("invoiceEmailCc")
                )
            )
        }
        return list
    }

    private fun buildMealsLabel(meals: JSONArray?): String {
        if (meals == null || meals.length() == 0) return "Tempahan"
        val labels = mutableListOf<String>()
        for (i in 0 until meals.length()) {
            val m = meals.optString(i, "")
            val label = when (m.lowercase()) {
                "breakfast", "sarapan" -> "Sarapan"
                "lunch", "tengahari" -> "Tengahari"
                "hi_tea", "hi-tea", "tea" -> "Hi-Tea"
                "dinner", "malam" -> "Makan Malam"
                else -> m
            }
            if (label.isNotEmpty()) labels.add(label)
        }
        return if (labels.isEmpty()) "Tempahan" else labels.joinToString(" + ")
    }
}

private fun pricingIntent(context: Context, order: GlanceOrderItem): Intent =
    Intent(context, PricingInputActivity::class.java).apply {
        data = Uri.parse("wawasan-widget://pricing/${Uri.encode(order.id)}")
        putExtra("order_id", order.id)
        putExtra("company_name", order.company)
        putExtra("menu", order.menu)
        putExtra("quantity", order.quantity)
        putExtra("meals_label", order.mealsLabel)
        putExtra("is_billed", order.isBilled)
        putExtra("is_consolidated", order.isConsolidated)
        putExtra("invoice_email_to", order.invoiceEmailTo)
        putExtra("invoice_email_cc", order.invoiceEmailCc)
        // "16 Dis · Rab" for the popup's date chip.
        val day = WidgetFormat.dayShort(order.date).lowercase().replaceFirstChar { it.uppercase() }
        putExtra("date_label", listOf(WidgetFormat.dayMonth(order.date), day).filter { it.isNotEmpty() }.joinToString(" · "))
        putExtra("is_past", order.isPast)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }

private fun statusLine(order: GlanceOrderItem): String {
    val pax = if (order.quantity > 0) "${order.quantity} pax" else ""
    val note = when {
        order.isPendingSync -> "menunggu sync"
        order.isPast -> "lepas tarikh"
        else -> ""
    }
    return listOf(pax, note).filter { it.isNotEmpty() }.joinToString(" · ")
}

@Composable
fun PricingGlanceScreen(
    context: Context,
    orders: List<GlanceOrderItem>,
    lastSuccessAt: Long,
    isAuthExpired: Boolean = false,
    isRefreshing: Boolean = false
) {
    val compact = LocalSize.current.width < COMPACT_WIDTH
    val freshness = WidgetFreshness.from(lastSuccessAt)
    val openAdminIntent = Intent(context, MainActivity::class.java).apply {
        putExtra("open_admin_panel", true)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val openApp = actionStartActivity(openAdminIntent)
    Column(
        modifier = GlanceModifier.fillMaxSize()
            .widgetShell(LocalWidgetLook.current)
            .padding(12.dp)
    ) {
        GlassWidgetHeader(
            title = if (LocalSize.current.width < COMPACT_WIDTH) "Price" else "Set Price",
            lastSuccessAt = lastSuccessAt,
            refresh = actionRunCallback<RefreshGlanceActionCallback>(),
            isAuthExpired = isAuthExpired,
            isRefreshing = isRefreshing
        )
        when {
            isAuthExpired -> WidgetMessage("Sesi tamat", "Tekan untuk log masuk semula", openApp)
            orders.isEmpty() -> when {
                !freshness.hasSuccessfulSync -> WidgetMessage("Belum ada data", "Tekan ↻ untuk muat", openApp)
                freshness.isStale -> WidgetMessage("Data lama", "Tekan ↻ untuk segar semula", openApp)
                else -> WidgetMessage("✓ Semua sudah berharga", null, openApp)
            }
            compact -> CompactPricing(context, orders, openApp)
            else -> PricingPanel(context, orders)
        }
    }
}

/** 4x2 and larger: one glass panel; date on the left, client and pax, small RM mark on the right. */
@Composable
private fun PricingPanel(context: Context, orders: List<GlanceOrderItem>) {
    Box(
        modifier = GlanceModifier.fillMaxSize()
            .widgetPanel(LocalWidgetLook.current)
    ) {
        LazyColumn(modifier = GlanceModifier.fillMaxSize()) {
            items(orders.size) { index ->
                Column(modifier = GlanceModifier.fillMaxWidth()) {
                    if (index > 0) WidgetDivider(inset = 12.dp)
                    PricingRow(context, orders[index])
                }
            }
        }
    }
}

@Composable
private fun PricingRow(context: Context, order: GlanceOrderItem) {
    val dateColor = if (order.isPast) widgetLate else widgetText
    Row(
        modifier = GlanceModifier.fillMaxWidth().height(52.dp)
            .clickable(actionStartActivity(pricingIntent(context, order)))
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.Vertical.CenterVertically
    ) {
        Column(
            modifier = GlanceModifier.width(44.dp),
            horizontalAlignment = Alignment.Horizontal.CenterHorizontally
        ) {
            Text(
                WidgetFormat.dayMonth(order.date),
                maxLines = 1,
                style = TextStyle(color = dateColor, fontSize = 12.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
            )
            Text(
                WidgetFormat.dayShort(order.date),
                maxLines = 1,
                style = TextStyle(color = if (order.isPast) widgetLate else widgetMuted, fontSize = 11.sp, textAlign = TextAlign.Center)
            )
        }
        Spacer(modifier = GlanceModifier.width(6.dp))
        Column(modifier = GlanceModifier.defaultWeight()) {
            Text(order.company, maxLines = 1, style = TextStyle(color = widgetText, fontSize = 14.sp, fontWeight = FontWeight.Bold))
            Text(
                statusLine(order),
                maxLines = 1,
                style = TextStyle(color = if (order.isPast || order.isPendingSync) widgetLate else widgetMuted, fontSize = 12.sp)
            )
        }
        Spacer(modifier = GlanceModifier.width(8.dp))
        // The whole row (52dp) is the touch target; the RM mark tells what it does.
        Box(
            modifier = GlanceModifier.width(32.dp).height(32.dp)
                .background(ImageProvider(if (order.isBilled) R.drawable.widget_rm_chip_done else R.drawable.widget_rm_chip)),
            contentAlignment = Alignment.Center
        ) {
            Text(
                if (order.isBilled) "✓" else "RM",
                style = TextStyle(color = widgetGold, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            )
        }
    }
}

/** 2x2: the oldest order in full, then "+N lagi". */
@Composable
private fun CompactPricing(context: Context, orders: List<GlanceOrderItem>, openApp: Action) {
    val first = orders.first()
    Column(modifier = GlanceModifier.fillMaxSize()) {
        Column(
            modifier = GlanceModifier.fillMaxWidth()
                .widgetPanel(LocalWidgetLook.current, late = first.isPast)
                .clickable(actionStartActivity(pricingIntent(context, first)))
                .padding(12.dp)
        ) {
            Text(first.company, maxLines = 2, style = TextStyle(color = widgetText, fontSize = 14.sp, fontWeight = FontWeight.Bold))
            val line = if (first.isPast) "Lepas tarikh" else WidgetFormat.dayMonth(first.date)
            Text(line, maxLines = 1, style = TextStyle(color = if (first.isPast) widgetLate else widgetMuted, fontSize = 12.sp))
        }
        if (orders.size > 1) {
            Spacer(modifier = GlanceModifier.height(8.dp))
            Text(
                "+${orders.size - 1} lagi",
                modifier = GlanceModifier.padding(start = 4.dp).clickable(openApp),
                style = TextStyle(color = widgetGold, fontSize = 12.sp)
            )
        }
    }
}
