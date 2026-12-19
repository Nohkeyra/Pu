package com.wawasanpakusop.app.widgets

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetLookTest {
    @Test fun defaultsKeepTodaysLook() {
        assertEquals(WidgetLook(100, SecondLine.PLACE, true), WidgetLook.defaults(WidgetKind.UPCOMING))
        assertEquals(WidgetLook(100, SecondLine.MENU, false), WidgetLook.defaults(WidgetKind.RESPOND))
        assertEquals(100, WidgetLook.defaults(WidgetKind.PRICING).opacity)
    }

    @Test fun setPriceHasOpacityOnly() {
        assertFalse(WidgetLook.hasLineOptions(WidgetKind.PRICING))
        assertTrue(WidgetLook.hasLineOptions(WidgetKind.UPCOMING))
        assertTrue(WidgetLook.hasLineOptions(WidgetKind.RESPOND))
    }

    @Test fun opacitySnapsToOfferedSteps() {
        assertEquals(100, WidgetLook.coerceOpacity(100))
        assertEquals(85, WidgetLook.coerceOpacity(85))
        assertEquals(85, WidgetLook.coerceOpacity(90))
        assertEquals(70, WidgetLook.coerceOpacity(55))
        assertEquals(70, WidgetLook.coerceOpacity(0))
        assertEquals(100, WidgetLook.coerceOpacity(250))
    }

    // These two numbers are baked into widget_dark_colors.xml (*_a85 = 0x9C, *_a70 = 0x73).
    @Test fun stackedLayersShowTheChosenTotal() {
        assertEquals(255, WidgetLook.layerAlpha(100))
        assertEquals(0x9C, WidgetLook.layerAlpha(85))
        assertEquals(0x73, WidgetLook.layerAlpha(70))
        for (total in listOf(85, 70)) {
            val a = WidgetLook.layerAlpha(total) / 255.0
            val covered = 1 - (1 - a) * (1 - a)
            assertEquals(total / 100.0, covered, 0.01)
        }
    }

    @Test fun secondLineFollowsThePick() {
        val place = "Aras 3, Menara Contoh"
        val menu = "Nasi lemak, Mihun goreng, Kuih muih"
        val company = "Syarikat Contoh"
        assertEquals(place, WidgetLook.secondLineText(SecondLine.PLACE, place, menu, company))
        assertEquals(WidgetFormat.menuBrief(menu), WidgetLook.secondLineText(SecondLine.MENU, place, menu, company))
        assertEquals(company, WidgetLook.secondLineText(SecondLine.COMPANY, place, menu, company))
        assertEquals("", WidgetLook.secondLineText(SecondLine.COMPANY, place, menu, "  "))
    }

    @Test fun unknownSecondLineKeyIsIgnored() {
        assertEquals(SecondLine.MENU, SecondLine.fromKey("menu"))
        assertNull(SecondLine.fromKey("time"))
        assertNull(SecondLine.fromKey(null))
    }

    @Test fun styleDefaultsToSolidAndGlassIsOptIn() {
        for (kind in WidgetKind.values()) {
            assertEquals(WidgetStyle.SOLID, WidgetLook.defaults(kind).style)
            assertFalse(WidgetLook.defaults(kind).isGlass)
        }
        assertTrue(WidgetLook(100, SecondLine.PLACE, true, WidgetStyle.GLASS).isGlass)
    }

    @Test fun unknownStyleKeyIsIgnored() {
        assertEquals(WidgetStyle.GLASS, WidgetStyle.fromKey("glass"))
        assertEquals(WidgetStyle.SOLID, WidgetStyle.fromKey("solid"))
        assertNull(WidgetStyle.fromKey("blur"))
        assertNull(WidgetStyle.fromKey(null))
    }
}
