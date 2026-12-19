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
}
