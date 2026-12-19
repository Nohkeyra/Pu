package com.wawasanpakusop.app.widgets

import android.appwidget.AppWidgetManager
import android.content.Context
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import com.wawasanpakusop.app.widget.RespondFetchService

class RespondWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = RespondGlanceWidget()

    /** Fetches when the widget is added and on the system's 30-minute update. */
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        super.onUpdate(context, appWidgetManager, appWidgetIds)
        RespondFetchService.fetchAndUpdate(context, appWidgetIds, null)
    }

    /** A removed widget's look is no longer needed. */
    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        WidgetLookStore.delete(context, appWidgetIds)
    }
}
