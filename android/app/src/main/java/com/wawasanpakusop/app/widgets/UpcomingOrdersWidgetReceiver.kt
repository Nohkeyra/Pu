package com.wawasanpakusop.app.widgets

import android.appwidget.AppWidgetManager
import android.content.Context
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import com.wawasanpakusop.app.widget.WidgetUpdateService

class UpcomingOrdersWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = UpcomingOrdersGlanceWidget()

    /**
     * Runs when the widget is added and on the 30-minute system update.
     * Before this, only the refresh button fetched new data; now the scheduled
     * update fetches too, so the list does not sit on old data all day.
     */
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        super.onUpdate(context, appWidgetManager, appWidgetIds)
        WidgetUpdateService.fetchAndUpdate(context, appWidgetIds, null)
    }

    /** A removed widget's look is no longer needed. */
    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        WidgetLookStore.delete(context, appWidgetIds)
    }
}
