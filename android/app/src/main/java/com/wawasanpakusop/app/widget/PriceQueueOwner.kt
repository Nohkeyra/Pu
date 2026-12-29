package com.wawasanpakusop.app.widget

/**
 * Whose price a queued entry is. A price typed without internet is sent only while the admin who
 * typed it is signed in; until then it stays on the phone (owner, 2026-12-30).
 */
object PriceQueueOwner {
    /** Firebase ID tokens name the account in user_id and sub, the server's widget token in uid. */
    private val claims = listOf("user_id", "sub", "uid")

    /** The account named in a session token's decoded payload, or null when it names none. */
    fun fromPayload(payloadJson: String): String? = claims.firstNotNullOfOrNull { claim ->
        Regex("\"$claim\"\\s*:\\s*\"([^\"\\\\]+)\"").find(payloadJson)?.groupValues?.get(1)
    }

    /** An entry queued before owners were recorded has none, and goes with whoever is signed in. */
    fun maySend(entryOwner: String, signedIn: String?): Boolean = entryOwner.isEmpty() || entryOwner == signedIn
}
