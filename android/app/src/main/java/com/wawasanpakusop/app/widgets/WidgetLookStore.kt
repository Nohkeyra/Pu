package com.wawasanpakusop.app.widgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.appwidget.GlanceAppWidgetManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Keeps each widget's look (WidgetLook) by its appWidgetId, in plain preferences:
 * these are display choices only, nothing secret.
 */
object WidgetLookStore {
    private const val PREFS = "wawasan_widget_look"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    private fun key(id: Int, field: String) = "look_${id}_$field"

    @JvmStatic
    fun get(context: Context, appWidgetId: Int, kind: WidgetKind): WidgetLook {
        val d = WidgetLook.defaults(kind)
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return d
        val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val look = WidgetLook(
            opacity = WidgetLook.coerceOpacity(p.getInt(key(appWidgetId, "opacity"), d.opacity)),
            secondLine = SecondLine.fromKey(p.getString(key(appWidgetId, "line"), null)) ?: d.secondLine,
            showTime = p.getBoolean(key(appWidgetId, "time"), d.showTime),
            style = WidgetStyle.fromKey(p.getString(key(appWidgetId, "style"), null)) ?: d.style
        )
        return if (WidgetLook.hasLineOptions(kind)) look else look.copy(secondLine = d.secondLine, showTime = d.showTime)
    }

    @JvmStatic
    fun save(context: Context, appWidgetId: Int, look: WidgetLook) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putInt(key(appWidgetId, "opacity"), WidgetLook.coerceOpacity(look.opacity))
            .putString(key(appWidgetId, "line"), look.secondLine.key)
            .putBoolean(key(appWidgetId, "time"), look.showTime)
            .putString(key(appWidgetId, "style"), look.style.key)
            .apply()
    }

    @JvmStatic
    fun delete(context: Context, appWidgetIds: IntArray) {
        val e = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
        for (id in appWidgetIds) {
            e.remove(key(id, "opacity")).remove(key(id, "line")).remove(key(id, "time")).remove(key(id, "style"))
        }
        e.apply()
    }

    /** Which of our widgets this id belongs to, or null when it is not one of ours. */
    @JvmStatic
    fun kindOf(context: Context, appWidgetId: Int): WidgetKind? {
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return null
        val provider = AppWidgetManager.getInstance(context).getAppWidgetInfo(appWidgetId)?.provider ?: return null
        if (provider.packageName != context.packageName) return null
        return when (provider.className) {
            UpcomingOrdersWidgetReceiver::class.java.name -> WidgetKind.UPCOMING
            PricingWidgetReceiver::class.java.name -> WidgetKind.PRICING
            RespondWidgetReceiver::class.java.name -> WidgetKind.RESPOND
            else -> null
        }
    }

    /** Every placed widget of ours with its kind (for "Samakan kelegapan pada semua widget"). */
    @JvmStatic
    fun allWidgets(context: Context): List<Pair<Int, WidgetKind>> {
        val m = AppWidgetManager.getInstance(context)
        fun ids(cls: Class<*>) = m.getAppWidgetIds(ComponentName(context, cls)).toList()
        return ids(UpcomingOrdersWidgetReceiver::class.java).map { it to WidgetKind.UPCOMING } +
            ids(PricingWidgetReceiver::class.java).map { it to WidgetKind.PRICING } +
            ids(RespondWidgetReceiver::class.java).map { it to WidgetKind.RESPOND }
    }

    /** The look for the widget being drawn. */
    suspend fun lookFor(context: Context, glanceId: GlanceId, kind: WidgetKind): WidgetLook = try {
        get(context, GlanceAppWidgetManager(context).getAppWidgetId(glanceId), kind)
    } catch (e: Exception) {
        WidgetLook.defaults(kind)
    }

    /** Redraws one widget with its saved look (the settings screen calls this on every change). */
    @JvmStatic
    fun repaint(context: Context, appWidgetId: Int, kind: WidgetKind) {
        val app = context.applicationContext
        scope.launch {
            try {
                val glanceId = GlanceAppWidgetManager(app).getGlanceIdBy(appWidgetId)
                when (kind) {
                    WidgetKind.UPCOMING -> UpcomingOrdersGlanceWidget().update(app, glanceId)
                    WidgetKind.PRICING -> PricingGlanceWidget().update(app, glanceId)
                    WidgetKind.RESPOND -> RespondGlanceWidget().update(app, glanceId)
                }
            } catch (e: Exception) {
                android.util.Log.w("WidgetLookStore", "Could not redraw widget $appWidgetId", e)
            }
        }
    }
}
