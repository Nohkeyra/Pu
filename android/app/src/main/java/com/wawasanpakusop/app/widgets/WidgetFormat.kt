package com.wawasanpakusop.app.widgets

import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

/**
 * Plain text rules for the home-screen widgets, kept free of Android classes so
 * they can be unit tested. All dates are business dates in Asia/Kuala_Lumpur.
 */
internal object WidgetFormat {
    private val KL: TimeZone = TimeZone.getTimeZone("Asia/Kuala_Lumpur")
    private val DAY_SHORT = arrayOf("AHD", "ISN", "SEL", "RAB", "KHA", "JUM", "SAB")
    private val MONTH_SHORT = arrayOf("Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis")
    private val NO_LOCATION = setOf("", "-", "n/a", "lokasi belum dinyatakan")

    private fun parseDate(iso: String?): Calendar? {
        val m = Regex("^(\\d{4})-(\\d{2})-(\\d{2})").find(iso?.trim().orEmpty()) ?: return null
        val (y, mo, d) = m.destructured
        val month = mo.toInt()
        val day = d.toInt()
        if (month !in 1..12 || day !in 1..31) return null
        return Calendar.getInstance(KL, Locale.ROOT).apply {
            clear()
            set(y.toInt(), month - 1, day)
        }
    }

    /**
     * Top line of the date column: "SEL 22" for a date in the current month,
     * "8 Jan" for any other month so a later date never reads as this month.
     * "" when the date is missing or invalid.
     */
    fun dayColumn(iso: String?, nowMillis: Long = System.currentTimeMillis()): String {
        val c = parseDate(iso) ?: return ""
        val now = Calendar.getInstance(KL, Locale.ROOT).apply { timeInMillis = nowMillis }
        val sameMonth = c.get(Calendar.YEAR) == now.get(Calendar.YEAR) && c.get(Calendar.MONTH) == now.get(Calendar.MONTH)
        return if (sameMonth) {
            "${DAY_SHORT[c.get(Calendar.DAY_OF_WEEK) - 1]} ${c.get(Calendar.DAY_OF_MONTH)}"
        } else {
            dayMonth(iso)
        }
    }

    /** "22 Dis" for the pricing list. */
    fun dayMonth(iso: String?): String {
        val c = parseDate(iso) ?: return ""
        return "${c.get(Calendar.DAY_OF_MONTH)} ${MONTH_SHORT[c.get(Calendar.MONTH)]}"
    }

    /** "SEL" alone. */
    fun dayShort(iso: String?): String {
        val c = parseDate(iso) ?: return ""
        return DAY_SHORT[c.get(Calendar.DAY_OF_WEEK) - 1]
    }

    /** "09:30" when the value is a real HH:mm time, otherwise "" (never the word "null"). */
    fun time(raw: String?): String {
        val m = Regex("^(\\d{1,2}):(\\d{2})").find(raw?.trim().orEmpty()) ?: return ""
        val h = m.groupValues[1].toInt()
        val min = m.groupValues[2].toInt()
        if (h !in 0..23 || min !in 0..59) return ""
        return String.format(Locale.ROOT, "%02d:%02d", h, min)
    }

    /** "Sarapan · 80 pax"; drops whichever half is missing. */
    fun mealAndPax(mealType: String?, quantity: Int): String {
        val meal = mealType?.trim().orEmpty().takeUnless { it.equals("null", true) }.orEmpty()
        val pax = if (quantity > 0) "$quantity pax" else ""
        return listOf(meal, pax).filter { it.isNotEmpty() }.joinToString(" · ")
    }

    /**
     * The place a rider looks for: the room or building the customer typed
     * (locationDetails), else the first part of the address.
     */
    fun place(locationDetails: String?, location: String?): String {
        val details = locationDetails?.trim().orEmpty()
        if (details.isNotEmpty() && !details.equals("null", true)) return details
        val first = location?.split(',')?.firstOrNull()?.trim().orEmpty()
        return if (first.lowercase(Locale.ROOT) in NO_LOCATION || first.equals("null", true)) "" else first
    }

    /** True when the date is before today in Kuala Lumpur. */
    fun isPast(iso: String?, nowMillis: Long = System.currentTimeMillis()): Boolean {
        val c = parseDate(iso) ?: return false
        val today = Calendar.getInstance(KL, Locale.ROOT).apply {
            timeInMillis = nowMillis
            set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        }
        return c.before(today)
    }

    /** "23" for the Respond date column; "" when the date is missing or invalid. */
    fun dayNumber(iso: String?): String {
        val c = parseDate(iso) ?: return ""
        return c.get(Calendar.DAY_OF_MONTH).toString()
    }

    /** "DIS" under the day number in the Respond date column. */
    fun monthUpper(iso: String?): String {
        val c = parseDate(iso) ?: return ""
        return MONTH_SHORT[c.get(Calendar.MONTH)].uppercase(Locale.ROOT)
    }

    /** "60 pax · Sarapan" for narrow widgets, so the pax survives when the line is cut. */
    fun paxAndMeal(mealType: String?, quantity: Int): String {
        val meal = mealType?.trim().orEmpty().takeUnless { it.equals("null", true) }.orEmpty()
        val pax = if (quantity > 0) "$quantity pax" else ""
        return listOf(pax, meal).filter { it.isNotEmpty() }.joinToString(" · ")
    }

    /**
     * A short taste of the menu for a widget row: the first [items] dishes, then "…"
     * when there are more. The full menu is in the order popup.
     */
    fun menuBrief(menu: String?, items: Int = 2): String {
        val raw = menu?.trim().orEmpty()
        if (raw.isEmpty() || raw.equals("null", true)) return ""
        val parts = raw.split(',', '\n', ';').map { it.trim() }.filter { it.isNotEmpty() }
        if (parts.size <= items) return parts.joinToString(", ")
        return parts.take(items).joinToString(", ") + "…"
    }

}
