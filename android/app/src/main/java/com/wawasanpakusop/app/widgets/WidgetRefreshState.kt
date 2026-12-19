package com.wawasanpakusop.app.widgets

import android.content.Context

/**
 * Shows "Memuat…" in a widget header while its fetch runs. The mark expires by
 * itself so a fetch that never reports back cannot leave the widget stuck.
 */
object WidgetRefreshState {
    private const val PREFS = "wawasan_widget_prefs"
    const val UPCOMING = "upcoming_refreshing_until"
    const val PRICING = "pricing_refreshing_until"
    const val RESPOND = "respond_refreshing_until"
    private const val MAX_MS = 20_000L

    @JvmStatic
    fun mark(context: Context, key: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putLong(key, System.currentTimeMillis() + MAX_MS).apply()
    }

    @JvmStatic
    fun clear(context: Context, key: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(key).apply()
    }

    @JvmStatic
    fun isRefreshing(context: Context, key: String): Boolean =
        System.currentTimeMillis() < context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(key, 0L)
}
