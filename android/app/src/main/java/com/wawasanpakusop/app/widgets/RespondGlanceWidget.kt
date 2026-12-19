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
import com.wawasanpakusop.app.widget.RespondFetchService
import org.json.JSONArray

class RefreshRespondGlanceActionCallback : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        // Show "Memuat…" now; the service repaints with fresh data when the fetch ends.
        WidgetRefreshState.mark(context, WidgetRefreshState.RESPOND)
        RespondGlanceWidget().updateAll(context)
        RespondFetchService.fetchAndUpdate(context, IntArray(0), null)
    }
}

/** One order waiting for "Lulus" or "Tolak". */
data class RespondOrderItem(
    val id: String,
    val company: String,
    val menu: String,
    val quantity: Int,
    val date: String,
    val time: String,
    val mealType: String,
    val location: String,
    val locationDetails: String,
    val isPast: Boolean
) {
    val dayNumber: String get() = WidgetFormat.dayNumber(date)
    val month: String get() = WidgetFormat.monthUpper(date)
    val headline: String get() = WidgetFormat.mealAndPax(mealType, quantity)
    val narrowHeadline: String get() = WidgetFormat.paxAndMeal(mealType, quantity)
    val menuBrief: String get() = WidgetFormat.menuBrief(menu)
    val dayColumn: String get() = WidgetFormat.dayColumn(date)
    val timeLabel: String get() = WidgetFormat.time(time)
    val place: String get() = WidgetFormat.place(locationDetails, location)

    /** The grey line under the headline, as picked in the widget's settings (menu by default). */
    fun secondLine(look: WidgetLook): String = WidgetLook.secondLineText(look.secondLine, place, menu, company)
}

/**
 * "Respond": the orders still waiting for the owner's approve / reject decision.
 * The surface stays short (date, meal and pax, a taste of the menu); tapping an order
 * opens the shared order popup, where "Lulus" / "Tolak" ask for the fingerprint first.
 * No time on the widget by default (Noh's choice); the popup shows it. Customize can turn it on.
 */
class RespondGlanceWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val orders = try {
            loadOrders(context)
        } catch (e: Exception) {
            android.util.Log.e("RespondGlanceWidget", "Error reading order cache", e)
            emptyList()
        }
        val count = try {
            SecureStorage.getString(context, RespondFetchService.PREF_COUNT, null)?.toIntOrNull()
        } catch (e: Exception) {
            null
        } ?: orders.size
        val lastSuccessAt = try {
            SecureStorage.getString(context, RespondFetchService.PREF_LAST_SUCCESS_AT, null)?.toLongOrNull() ?: 0L
        } catch (e: Exception) {
            0L
        }
        val isAuthExpired = try {
            SecureStorage.isWidgetAuthExpired(context)
        } catch (e: Exception) {
            false
        }
        val isRefreshing = WidgetRefreshState.isRefreshing(context, WidgetRefreshState.RESPOND)
        val look = WidgetLookStore.lookFor(context, id, WidgetKind.RESPOND)

        provideContent {
            GlanceTheme {
                CompositionLocalProvider(LocalWidgetLook provides look) {
                    RespondScreen(context, orders, count, lastSuccessAt, isAuthExpired, isRefreshing)
                }
            }
        }
    }

    private fun loadOrders(context: Context): List<RespondOrderItem> {
        val rawJson = SecureStorage.getString(context, RespondFetchService.PREF_ORDERS_JSON, null) ?: return emptyList()
        val list = mutableListOf<RespondOrderItem>()
        val arr = JSONArray(rawJson)
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            // optString turns a JSON null into the text "null", so read nullable fields this way.
            fun str(key: String): String = if (o.isNull(key)) "" else o.optString(key, "")
            val id = str("id")
            if (id.isEmpty()) continue
            val date = str("eventDate").ifEmpty { str("date") }
            var company = str("to")
            if (company.isEmpty() || company == "N/A") company = str("name")
            list.add(
                RespondOrderItem(
                    id = id,
                    company = company,
                    menu = str("menu"),
                    quantity = o.optInt("quantity", 0),
                    date = date,
                    time = str("time"),
                    mealType = str("mealType"),
                    location = str("location"),
                    locationDetails = str("locationDetails"),
                    isPast = o.optBoolean("isPast", WidgetFormat.isPast(date))
                )
            )
        }
        return list
    }
}

private fun respondDetailIntent(context: Context, order: RespondOrderItem): Intent =
    Intent(context, OrderDetailActivity::class.java).apply {
        // Own URI scheme path so these PendingIntents never collide with Order! Order!'s.
        data = Uri.parse("wawasan-widget://respond/${Uri.encode(order.id)}")
        putExtra("order_id", order.id)
        putExtra("orderId", order.id)
        putExtra("popup_title", "Respond")
        putExtra("client_name", order.company)
        putExtra("pax", order.quantity)
        putExtra("menu", order.menu)
        putExtra("meal_type", order.mealType)
        putExtra("location", order.location)
        putExtra("location_details", order.locationDetails)
        val dateText = listOf(WidgetFormat.dayMonth(order.date), WidgetFormat.time(order.time))
            .filter { it.isNotEmpty() }.joinToString(", ")
        putExtra("date_time", dateText)
        putExtra("status", "pending")
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }

@Composable
fun RespondScreen(
    context: Context,
    orders: List<RespondOrderItem>,
    count: Int,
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
            title = "Respond",
            lastSuccessAt = lastSuccessAt,
            refresh = actionRunCallback<RefreshRespondGlanceActionCallback>(),
            isAuthExpired = isAuthExpired,
            isRefreshing = isRefreshing,
            count = if (isAuthExpired || orders.isEmpty()) null else count
        )
        when {
            isAuthExpired -> WidgetMessage("Sesi tamat", "Tekan untuk log masuk semula", openApp)
            orders.isEmpty() -> when {
                !freshness.hasSuccessfulSync -> WidgetMessage("Belum ada data", "Tekan ↻ untuk muat", openApp)
                freshness.isStale -> WidgetMessage("Data lama", "Tekan ↻ untuk segar semula", openApp)
                else -> WidgetMessage("Tiada tempahan menunggu", "Semua dah dijawab", openApp)
            }
            compact -> CompactRespond(context, orders, count, openApp)
            else -> RespondPanel(context, orders)
        }
    }
}

/** 3 cells and wider: one panel, day number and month on the left. */
@Composable
private fun RespondPanel(context: Context, orders: List<RespondOrderItem>) {
    val narrow = LocalSize.current.width < SHORT_TITLE_WIDTH
    Box(
        modifier = GlanceModifier.fillMaxSize()
            .background(ImageProvider(panelBackground(LocalWidgetLook.current)))
    ) {
        LazyColumn(modifier = GlanceModifier.fillMaxSize()) {
            items(orders.size) { index ->
                val order = orders[index]
                val sameDayAsAbove = index > 0 && orders[index - 1].date == order.date && order.date.isNotEmpty()
                Column(modifier = GlanceModifier.fillMaxWidth()) {
                    if (index > 0) WidgetDivider(inset = if (sameDayAsAbove) 62.dp else 12.dp)
                    RespondRow(context, order, showDate = !sameDayAsAbove, narrow = narrow)
                }
            }
        }
    }
}

@Composable
private fun RespondRow(context: Context, order: RespondOrderItem, showDate: Boolean, narrow: Boolean) {
    Row(
        modifier = GlanceModifier.fillMaxWidth().height(52.dp)
            .clickable(actionStartActivity(respondDetailIntent(context, order)))
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.Vertical.CenterVertically
    ) {
        // "23" over "DIS"; red once the date has passed. A second order on the same day leaves it blank.
        // With the time turned on (widget settings) it reads like Order! Order!: "SAB 20" over "12:30".
        val look = LocalWidgetLook.current
        val dateColor = if (order.isPast) widgetLate else widgetText
        val subColor = if (order.isPast) widgetLate else widgetMuted
        Column(
            modifier = GlanceModifier.width(44.dp),
            horizontalAlignment = Alignment.Horizontal.CenterHorizontally
        ) {
            if (look.showTime) {
                if (showDate && order.dayColumn.isNotEmpty()) {
                    Text(
                        order.dayColumn,
                        maxLines = 1,
                        style = TextStyle(color = subColor, fontSize = 11.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                    )
                }
                if (order.timeLabel.isNotEmpty()) {
                    Text(
                        order.timeLabel,
                        maxLines = 1,
                        style = TextStyle(color = dateColor, fontSize = 12.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
                    )
                }
            } else if (showDate && order.dayNumber.isNotEmpty()) {
                Text(
                    order.dayNumber,
                    maxLines = 1,
                    style = TextStyle(
                        color = dateColor,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        textAlign = TextAlign.Center
                    )
                )
                Text(
                    order.month,
                    maxLines = 1,
                    style = TextStyle(
                        color = subColor,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        textAlign = TextAlign.Center
                    )
                )
            }
        }
        Spacer(modifier = GlanceModifier.width(6.dp))
        Column(modifier = GlanceModifier.defaultWeight()) {
            val headline = if (narrow) order.narrowHeadline else order.headline
            Text(
                headline.ifEmpty { "Tempahan" },
                maxLines = 1,
                style = TextStyle(color = widgetText, fontSize = 14.sp, fontWeight = FontWeight.Bold)
            )
            val menuLine = order.secondLine(look)
            if (menuLine.isNotEmpty() || (order.isPast && !narrow)) {
                Row(verticalAlignment = Alignment.Vertical.CenterVertically) {
                    if (menuLine.isNotEmpty()) {
                        Text(
                            menuLine,
                            maxLines = 1,
                            modifier = GlanceModifier.defaultWeight(),
                            style = TextStyle(color = widgetMuted, fontSize = 12.sp)
                        )
                    }
                    if (order.isPast && !narrow) {
                        Text(
                            if (menuLine.isNotEmpty()) "  ·  lepas tarikh" else "lepas tarikh",
                            maxLines = 1,
                            style = TextStyle(color = widgetLate, fontSize = 12.sp)
                        )
                    }
                }
            }
        }
        Text("›", style = TextStyle(color = widgetMuted, fontSize = 16.sp))
    }
}

/** 2 cells: the first order waiting, then a quiet "+N lagi" that opens the app. */
@Composable
private fun CompactRespond(context: Context, orders: List<RespondOrderItem>, count: Int, openApp: Action) {
    val first = orders.first()
    val look = LocalWidgetLook.current
    Column(modifier = GlanceModifier.fillMaxSize()) {
        Column(
            modifier = GlanceModifier.fillMaxWidth()
                .background(ImageProvider(panelBackground(look)))
                .clickable(actionStartActivity(respondDetailIntent(context, first)))
                .padding(12.dp)
        ) {
            Text(
                first.narrowHeadline.ifEmpty { "Tempahan" },
                maxLines = 1,
                style = TextStyle(color = widgetText, fontSize = 14.sp, fontWeight = FontWeight.Bold)
            )
            val line = first.secondLine(look)
            if (line.isNotEmpty()) {
                Text(line, maxLines = 1, style = TextStyle(color = widgetMuted, fontSize = 12.sp))
            }
            val dateText = listOf(WidgetFormat.dayMonth(first.date), if (look.showTime) first.timeLabel else "")
                .filter { it.isNotEmpty() }.joinToString(" · ")
            val whenText = when {
                dateText.isEmpty() -> ""
                first.isPast -> "$dateText · lepas"
                else -> dateText
            }
            if (whenText.isNotEmpty()) {
                Text(
                    whenText,
                    maxLines = 1,
                    style = TextStyle(color = if (first.isPast) widgetLate else widgetGold, fontSize = 12.sp)
                )
            }
        }
        val more = maxOf(count, orders.size) - 1
        if (more > 0) {
            Spacer(modifier = GlanceModifier.height(8.dp))
            Text(
                "+$more lagi",
                modifier = GlanceModifier.padding(start = 4.dp).clickable(openApp),
                style = TextStyle(color = widgetGold, fontSize = 12.sp)
            )
        }
    }
}
