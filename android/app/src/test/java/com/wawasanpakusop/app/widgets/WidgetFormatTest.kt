package com.wawasanpakusop.app.widgets

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetFormatTest {
    // 2026-12-19 12:00 in Asia/Kuala_Lumpur (UTC+8).
    private val now = 1_797_652_800_000L

    @Test fun dateColumnShowsDayAndDateThisMonth() {
        assertEquals("SEL 22", WidgetFormat.dayColumn("2026-12-22", now))
        assertEquals("AHD 20", WidgetFormat.dayColumn("2026-12-20T00:00:00.000Z", now))
    }

    @Test fun dateColumnShowsMonthForAnotherMonth() {
        assertEquals("8 Jan", WidgetFormat.dayColumn("2027-01-08", now))
        assertEquals("22 Dis", WidgetFormat.dayColumn("2027-12-22", now))
    }

    @Test fun badDateGivesEmptyText() {
        assertEquals("", WidgetFormat.dayColumn(null, now))
        assertEquals("", WidgetFormat.dayColumn("null", now))
        assertEquals("", WidgetFormat.dayMonth("2026-13-01"))
    }

    @Test fun timeNeverShowsTheWordNull() {
        assertEquals("09:30", WidgetFormat.time("9:30"))
        assertEquals("", WidgetFormat.time("null"))
        assertEquals("", WidgetFormat.time(null))
        assertEquals("", WidgetFormat.time("25:00"))
    }

    @Test fun mealAndPaxDropsMissingParts() {
        assertEquals("Sarapan · 80 pax", WidgetFormat.mealAndPax("Sarapan", 80))
        assertEquals("80 pax", WidgetFormat.mealAndPax(null, 80))
        assertEquals("Sarapan", WidgetFormat.mealAndPax("Sarapan", 0))
    }

    @Test fun placePrefersTheRoomTheCustomerTyped() {
        assertEquals("Dewan Seri Perdana", WidgetFormat.place("Dewan Seri Perdana", "Menara PjH, Presint 2"))
        assertEquals("Menara PjH", WidgetFormat.place("", "Menara PjH, Presint 2"))
        assertEquals("", WidgetFormat.place(null, "Lokasi belum dinyatakan"))
    }

    @Test fun pastDatesAreBeforeTodayInKualaLumpur() {
        assertTrue(WidgetFormat.isPast("2026-12-18", now))
        assertFalse(WidgetFormat.isPast("2026-12-19", now))
    }

    @Test fun respondDateColumnIsDayNumberAndMonth() {
        assertEquals("23", WidgetFormat.dayNumber("2026-12-23"))
        assertEquals("DIS", WidgetFormat.monthUpper("2026-12-23"))
        assertEquals("8", WidgetFormat.dayNumber("2027-01-08"))
        assertEquals("JAN", WidgetFormat.monthUpper("2027-01-08"))
        assertEquals("", WidgetFormat.dayNumber("null"))
        assertEquals("", WidgetFormat.monthUpper(null))
    }

    @Test fun paxComesFirstForNarrowRows() {
        assertEquals("60 pax · Sarapan", WidgetFormat.paxAndMeal("Sarapan", 60))
        assertEquals("Sarapan", WidgetFormat.paxAndMeal("Sarapan", 0))
    }

    @Test fun menuBriefShowsTwoDishesThenEllipsis() {
        assertEquals("Nasi lemak, Mihun goreng…", WidgetFormat.menuBrief("Nasi lemak, Mihun goreng, Kuih muih, Teh tarik"))
        assertEquals("Karipap, Kopi", WidgetFormat.menuBrief("Karipap,  Kopi "))
        assertEquals("Roti jala, Kari ayam…", WidgetFormat.menuBrief("Roti jala\nKari ayam\nTeh O"))
        assertEquals("Nasi kerabu", WidgetFormat.menuBrief("Nasi kerabu"))
        assertEquals("", WidgetFormat.menuBrief("null"))
        assertEquals("", WidgetFormat.menuBrief(null))
    }
}
