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
import com.wawasanpakusop.app.widget.OrderDetailActivity
import com.wawasanpakusop.app.widget.WidgetUpdateService
import org.json.JSONArray

class RefreshUpcomingOrdersGlanceActionCallback : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        // Show "Memuat…" now; the service repaints with fresh data when the fetch ends.
        WidgetRefreshState.mark(context, WidgetRefreshState.UPCOMING)
        UpcomingOrdersGlanceWidget().updateAll(context)
        WidgetUpdateService.fetchAndUpdate(context, IntArray(0), null)
    }
}

data class UpcomingOrderItem(
    val id: String,
    val company: String,
    val menu: String,
    val quantity: Int,
    val date: String,
    val time: String,
    val status: String,
    val mealType: String = "",
    val location: String = "",
    val locationDetails: String = ""
) {
    val dayColumn: String get() = WidgetFormat.dayColumn(date)
    val dayNumber: String get() = WidgetFormat.dayNumber(date)
    val month: String get() = WidgetFormat.monthUpper(date)
    val timeLabel: String get() = WidgetFormat.time(time)
    val headline: String get() = WidgetFormat.mealAndPax(mealType, quantity)
    val place: String get() = WidgetFormat.place(locationDetails, location)

    /** The grey line under the headline, as picked in the widget's settings. */
    fun secondLine(look: WidgetLook): String = WidgetLook.secondLineText(look.secondLine, place, menu, company)
}

class UpcomingOrdersGlanceWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val orders = try {
            loadOrders(context)
        } catch (e: Exception) {
            emptyList()
        }
        val prefs = context.getSharedPreferences(WidgetUpdateService.PREFS_NAME, Context.MODE_PRIVATE)
        val lastSuccessAt = prefs.getLong(WidgetUpdateService.PREF_LAST_SUCCESS_AT, 0L)
        val isAuthExpired = try {
            SecureStorage.isWidgetAuthExpired(context)
        } catch (e: Exception) {
            false
        }
        val isRefreshing = WidgetRefreshState.isRefreshing(context, WidgetRefreshState.UPCOMING)
        val look = WidgetLookStore.lookFor(context, id, WidgetKind.UPCOMING)

        provideContent {
            GlanceTheme {
                CompositionLocalProvider(LocalWidgetLook provides look) {
                    UpcomingOrdersScreen(context, orders, lastSuccessAt, isAuthExpired, isRefreshing)
                }
            }
        }
    }

    private fun loadOrders(context: Context): List<UpcomingOrderItem> {
        val prefs = context.getSharedPreferences(WidgetUpdateService.PREFS_NAME, Context.MODE_PRIVATE)
        val rawJson = prefs.getString(WidgetUpdateService.PREF_ORDERS_JSON, null) ?: return emptyList()

        val list = mutableListOf<UpcomingOrderItem>()
        val arr = JSONArray(rawJson)
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            // optString turns a JSON null into the text "null", so read nullable fields this way.
            fun str(key: String): String = if (o.isNull(key)) "" else o.optString(key, "")
            val id = str("id").ifEmpty { str("orderId") }
            var company = str("to")
            if (company.isEmpty() || company == "N/A") company = str("name")
            list.add(
                UpcomingOrderItem(
                    id = id,
                    company = company,
                    menu = str("menu"),
                    quantity = o.optInt("quantity", 0),
                    date = str("date").ifEmpty { str("eventDate") },
                    time = str("time"),
                    status = str("status").ifEmpty { "pending" },
                    mealType = str("mealType"),
                    location = str("location"),
                    // Block / floor / room typed by the customer; may be absent on older orders.
                    locationDetails = str("locationDetails")
                )
            )
        }
        return list
    }
}

private fun detailIntent(context: Context, order: UpcomingOrderItem): Intent =
    Intent(context, OrderDetailActivity::class.java).apply {
        data = Uri.parse("wawasan-widget://upcoming/${Uri.encode(order.id)}")
        putExtra("order_id", order.id)
        putExtra("orderId", order.id)
        putExtra("client_name", order.company)
        putExtra("pax", order.quantity)
        putExtra("menu", order.menu)
        putExtra("meal_type", order.mealType)
        putExtra("location", order.location)
        putExtra("location_details", order.locationDetails)
        val dateText = listOf(WidgetFormat.dayMonth(order.date), order.timeLabel).filter { it.isNotEmpty() }.joinToString(", ")
        putExtra("date_time", dateText)
        putExtra("status", order.status)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }

@Composable
fun UpcomingOrdersScreen(
    context: Context,
    orders: List<UpcomingOrderItem>,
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
            .background(ImageProvider(shellBackground(LocalWidgetLook.current)))
            .padding(12.dp)
    ) {
        GlassWidgetHeader(
            title = if (LocalSize.current.width < SHORT_TITLE_WIDTH) "Order!" else "Order! Order!",
            lastSuccessAt = lastSuccessAt,
            refresh = actionRunCallback<RefreshUpcomingOrdersGlanceActionCallback>(),
            isAuthExpired = isAuthExpired,
            isRefreshing = isRefreshing
        )
        when {
            isAuthExpired -> WidgetMessage("Sesi tamat", "Tekan untuk log masuk semula", openApp)
            orders.isEmpty() -> when {
                !freshness.hasSuccessfulSync -> WidgetMessage("Belum ada data", "Tekan ↻ untuk muat", openApp)
                freshness.isStale -> WidgetMessage("Data lama", "Tekan ↻ untuk segar semula", openApp)
                else -> WidgetMessage("Tiada tempahan akan datang", null, openApp)
            }
            compact -> CompactUpcoming(context, orders, openApp)
            else -> UpcomingPanel(context, orders)
        }
    }
}

/** 4x2 and larger: one glass panel, date and time on the left, rows split by thin lines. */
@Composable
private fun UpcomingPanel(context: Context, orders: List<UpcomingOrderItem>) {
    Box(
        modifier = GlanceModifier.fillMaxSize()
            .background(ImageProvider(panelBackground(LocalWidgetLook.current)))
    ) {
        LazyColumn(modifier = GlanceModifier.fillMaxSize()) {
            items(orders.size) { index ->
                val order = orders[index]
                val sameDayAsAbove = index > 0 && orders[index - 1].date == order.date
                Column(modifier = GlanceModifier.fillMaxWidth()) {
                    if (index > 0) WidgetDivider(inset = if (sameDayAsAbove) 62.dp else 12.dp)
                    UpcomingRow(context, order, showDate = !sameDayAsAbove, highlight = index == 0)
                }
            }
        }
    }
}

@Composable
private fun UpcomingRow(context: Context, order: UpcomingOrderItem, showDate: Boolean, highlight: Boolean) {
    Row(
        modifier = GlanceModifier.fillMaxWidth().height(52.dp)
            .clickable(actionStartActivity(detailIntent(context, order)))
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.Vertical.CenterVertically
    ) {
        // Date column: "SEL 22" above, the time below; a second order on the same day shows only its time.
        // With the time hidden (widget settings) it is the day number over the month, as on Respond.
        val look = LocalWidgetLook.current
        Column(
            modifier = GlanceModifier.width(44.dp),
            horizontalAlignment = Alignment.Horizontal.CenterHorizontally
        ) {
            if (look.showTime) {
                if (showDate && order.dayColumn.isNotEmpty()) {
                    Text(
                        order.dayColumn,
                        maxLines = 1,
                        style = TextStyle(
                            color = if (highlight) widgetGold else widgetMuted,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            textAlign = TextAlign.Center
                        )
                    )
                }
                if (order.timeLabel.isNotEmpty()) {
                    Text(
                        order.timeLabel,
                        maxLines = 1,
                        style = TextStyle(color = widgetText, fontSize = 12.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                    )
                }
            } else if (showDate && order.dayNumber.isNotEmpty()) {
                Text(
                    order.dayNumber,
                    maxLines = 1,
                    style = TextStyle(
                        color = if (highlight) widgetGold else widgetText,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        textAlign = TextAlign.Center
                    )
                )
                Text(
                    order.month,
                    maxLines = 1,
                    style = TextStyle(color = widgetMuted, fontSize = 11.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                )
            }
        }
        Spacer(modifier = GlanceModifier.width(6.dp))
        Column(modifier = GlanceModifier.defaultWeight()) {
            Text(
                order.headline.ifEmpty { "Tempahan" },
                maxLines = 1,
                style = TextStyle(color = widgetText, fontSize = 14.sp, fontWeight = FontWeight.Bold)
            )
            val line = order.secondLine(look)
            if (line.isNotEmpty()) {
                Text(line, maxLines = 1, style = TextStyle(color = widgetMuted, fontSize = 12.sp))
            }
        }
        Text("›", style = TextStyle(color = widgetMuted, fontSize = 16.sp))
    }
}

/** 2x2: the next order in full, then a quiet "+N lagi" that opens the app. */
@Composable
private fun CompactUpcoming(context: Context, orders: List<UpcomingOrderItem>, openApp: Action) {
    val first = orders.first()
    val look = LocalWidgetLook.current
    Column(modifier = GlanceModifier.fillMaxSize()) {
        Column(
            modifier = GlanceModifier.fillMaxWidth()
                .background(ImageProvider(panelBackground(look)))
                .clickable(actionStartActivity(detailIntent(context, first)))
                .padding(12.dp)
        ) {
            Text(
                first.headline.ifEmpty { "Tempahan" },
                maxLines = 2,
                style = TextStyle(color = widgetText, fontSize = 14.sp, fontWeight = FontWeight.Bold)
            )
            val line = first.secondLine(look)
            if (line.isNotEmpty()) {
                Text(line, maxLines = 1, style = TextStyle(color = widgetMuted, fontSize = 12.sp))
            }
            val timePart = if (look.showTime) first.timeLabel else ""
            val whenText = listOf(WidgetFormat.dayMonth(first.date), timePart).filter { it.isNotEmpty() }.joinToString(" · ")
            if (whenText.isNotEmpty()) {
                Text(whenText, maxLines = 1, style = TextStyle(color = widgetGold, fontSize = 12.sp))
            }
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
