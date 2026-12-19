package com.wawasanpakusop.app.widgets

import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sqrt

/** The three home-screen widgets. [key] is stored with each widget's settings. */
enum class WidgetKind(val key: String) {
    UPCOMING("upcoming"),
    PRICING("pricing"),
    RESPOND("respond")
}

/** What the grey line under each order shows on Order! Order! and Respond. */
enum class SecondLine(val key: String) {
    PLACE("place"),
    MENU("menu"),
    COMPANY("company");

    companion object {
        fun fromKey(key: String?): SecondLine? = values().firstOrNull { it.key == key }
    }
}

/** Widget body style. GLASS = see-through tint, fine dot texture and a thin white rim (Noh's pick). */
enum class WidgetStyle(val key: String) {
    SOLID("solid"),
    GLASS("glass");

    companion object {
        fun fromKey(key: String?): WidgetStyle? = values().firstOrNull { it.key == key }
    }
}

/**
 * One widget's own look, picked from Android's "Customize" (long-press, pencil).
 * Each widget on the home screen keeps its own copy (see WidgetLookStore).
 * Opacity and style change the widget body only; the gold header always stays solid.
 * GLASS has its own fixed see-through level, so opacity only applies to SOLID.
 * Home-screen widgets cannot blur the wallpaper behind them (no blur for RemoteViews),
 * so the glass is a tint plus a baked texture, not a live blur.
 */
data class WidgetLook(
    val opacity: Int,
    val secondLine: SecondLine,
    val showTime: Boolean,
    val style: WidgetStyle = WidgetStyle.SOLID
) {
    /** Opacity that actually applies: GLASS ignores the opacity steps. */
    val isGlass: Boolean get() = style == WidgetStyle.GLASS

    companion object {
        /** Only these steps: below 70% the grey second line fights a busy wallpaper. */
        val OPACITY_STEPS = listOf(100, 85, 70)

        /** Today's look for each widget, so nothing changes until the owner picks something. */
        fun defaults(kind: WidgetKind): WidgetLook = when (kind) {
            WidgetKind.UPCOMING -> WidgetLook(100, SecondLine.PLACE, showTime = true)
            // Noh's choice for Respond: a taste of the menu, no time (the popup has it).
            WidgetKind.RESPOND -> WidgetLook(100, SecondLine.MENU, showTime = false)
            // Set Price's second line is the price status, so only opacity applies.
            WidgetKind.PRICING -> WidgetLook(100, SecondLine.PLACE, showTime = false)
        }

        /** Whether the settings screen offers "Baris kedua" and "Tunjuk waktu" for this widget. */
        fun hasLineOptions(kind: WidgetKind): Boolean = kind != WidgetKind.PRICING

        /** Snaps any stored or unknown value to the nearest offered step. */
        fun coerceOpacity(value: Int): Int = OPACITY_STEPS.minByOrNull { abs(it - value) } ?: 100

        /**
         * Alpha (0-255) for each of the two stacked layers (the outer shell and the list panel),
         * so that where both overlap the wallpaper shows through by the chosen total.
         * Two layers of alpha a cover 1 - (1 - a)^2, so a = 1 - sqrt(1 - total).
         * Without this "85%" would look almost solid (two 85% layers cover 98%).
         * The values must match the *_a85 / *_a70 colours in widget_dark_colors.xml.
         */
        fun layerAlpha(totalPercent: Int): Int {
            val total = coerceOpacity(totalPercent) / 100.0
            if (total >= 1.0) return 255
            return ((1 - sqrt(1 - total)) * 255).roundToInt()
        }

        /** The text for an order's second line, falling back to what is there when the pick is empty. */
        fun secondLineText(line: SecondLine, place: String, menu: String, company: String): String {
            val brief = WidgetFormat.menuBrief(menu)
            val picked = when (line) {
                SecondLine.PLACE -> place
                SecondLine.MENU -> brief
                SecondLine.COMPANY -> company
            }
            return picked.trim()
        }
    }
}
