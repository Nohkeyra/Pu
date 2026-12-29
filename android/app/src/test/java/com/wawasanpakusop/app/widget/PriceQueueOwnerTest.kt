package com.wawasanpakusop.app.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PriceQueueOwnerTest {
    @Test fun `reads the account from a Firebase token and from the widget token`() {
        assertEquals("abc123", PriceQueueOwner.fromPayload("""{"iss":"x","user_id":"abc123","sub":"abc123"}"""))
        assertEquals("abc123", PriceQueueOwner.fromPayload("""{"uid" : "abc123","admin":true}"""))
        assertNull(PriceQueueOwner.fromPayload("""{"email":"a@b.c"}"""))
    }

    @Test fun `a price waits for the admin who typed it`() {
        assertTrue(PriceQueueOwner.maySend("abc123", "abc123"))
        assertFalse(PriceQueueOwner.maySend("abc123", "other"))
        assertFalse(PriceQueueOwner.maySend("abc123", null))
    }

    @Test fun `an entry from before owners were recorded is still sent`() {
        assertTrue(PriceQueueOwner.maySend("", "other"))
    }
}
