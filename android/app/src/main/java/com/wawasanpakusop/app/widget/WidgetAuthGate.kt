package com.wawasanpakusop.app.widget

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Log
import android.widget.Toast
import androidx.annotation.ChecksSdkIntAtLeast
import androidx.annotation.RequiresApi
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Asks for the phone's own fingerprint or screen lock (PIN, pattern, password)
 * before a widget popup sends anything that changes an order or reaches a customer.
 * This guards against a mistaken tap or someone else holding an unlocked phone; the
 * server still checks the admin token on every call.
 *
 * From Android 11 the prompt unlocks a Keystore key and the action only runs after that
 * key has encrypted a value, so a hooked "success" callback alone is not enough
 * (CodeQL alert 102). The key accepts the fingerprint OR the screen lock, matching the
 * prompt. The server does not see this proof yet; that needs a signed request.
 *
 * Before Android 11, Android refuses a crypto prompt that also allows the screen lock,
 * so those phones use the plain prompt (the behaviour before alert 102).
 */
object WidgetAuthGate {

    private const val TAG = "WidgetAuthGate"
    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    // v2: the first key (from the GitHub autofix) only accepted a fingerprint, so the PIN
    // option on the same prompt always failed. It is deleted and replaced on first use.
    private const val KEY_ALIAS = "WidgetAuthGateKey.v2"
    private const val OLD_KEY_ALIAS = "WidgetAuthGateKey"
    private val AUTH_CHALLENGE = "WidgetAuthGateChallenge".toByteArray(Charsets.UTF_8)

    /** Android 11+: the Keystore key can be unlocked by a fingerprint or the screen lock. */
    @ChecksSdkIntAtLeast(api = Build.VERSION_CODES.R)
    private fun usesCryptoProof(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R

    private fun allowedAuthenticators(): Int =
        // Strong biometrics with a screen-lock fallback is only supported from Android 11.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) BIOMETRIC_STRONG or DEVICE_CREDENTIAL
        else BIOMETRIC_WEAK or DEVICE_CREDENTIAL

    @RequiresApi(Build.VERSION_CODES.R)
    private fun generateKey(): SecretKey {
        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setUserAuthenticationRequired(true)
            // 0 = every use needs a fresh prompt. Both kinds are allowed, like the prompt itself;
            // without AUTH_DEVICE_CREDENTIAL a PIN unlock leaves the key locked.
            .setUserAuthenticationParameters(
                0,
                KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL
            )
            // The screen lock unlocks this key anyway, so a newly added fingerprint should not
            // destroy it. (If Android still invalidates it, buildAuthCipher makes a new one.)
            .setInvalidatedByBiometricEnrollment(false)
            .build()
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    @RequiresApi(Build.VERSION_CODES.R)
    private fun buildAuthCipher(): Cipher {
        val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        try {
            if (keyStore.containsAlias(OLD_KEY_ALIAS)) keyStore.deleteEntry(OLD_KEY_ALIAS)
        } catch (e: Exception) {
            Log.w(TAG, "Could not remove the old widget key", e)
        }
        // A key is destroyed for good when the screen lock is removed or changed on some phones.
        // Without this retry the widget would refuse every action until the app was reinstalled.
        for (attempt in 0..1) {
            val key = (keyStore.getKey(KEY_ALIAS, null) as? SecretKey) ?: generateKey()
            val cipher = Cipher.getInstance(
                "${KeyProperties.KEY_ALGORITHM_AES}/${KeyProperties.BLOCK_MODE_GCM}/${KeyProperties.ENCRYPTION_PADDING_NONE}"
            )
            try {
                cipher.init(Cipher.ENCRYPT_MODE, key)
                return cipher
            } catch (e: KeyPermanentlyInvalidatedException) {
                Log.w(TAG, "Widget key was invalidated; making a new one", e)
                keyStore.deleteEntry(KEY_ALIAS)
            }
        }
        throw IllegalStateException("Widget key could not be prepared")
    }

    /**
     * Shows [description] (what will be sent) inside the system prompt, then runs
     * [onConfirmed] only after the phone confirms it is the owner. A cancel or failure does nothing.
     */
    @JvmStatic
    fun confirm(activity: FragmentActivity, title: String, subtitle: String?, description: String?, onConfirmed: Runnable) {
        val authenticators = allowedAuthenticators()
        val canAuth = BiometricManager.from(activity).canAuthenticate(authenticators)
        if (canAuth != BiometricManager.BIOMETRIC_SUCCESS) {
            // No screen lock means no way to prove it's the owner, so the action is not sent.
            Toast.makeText(
                activity,
                "Tetapkan kunci skrin (cap jari, PIN atau corak) di Tetapan telefon dahulu, atau buat tindakan ini dalam app.",
                Toast.LENGTH_LONG
            ).show()
            return
        }

        val cipher: Cipher? = if (usesCryptoProof()) {
            try {
                buildAuthCipher()
            } catch (e: Exception) {
                Log.e(TAG, "Could not prepare the widget key", e)
                Toast.makeText(activity, "Tidak dapat menyediakan pengesahan selamat. Buat tindakan ini dalam app.", Toast.LENGTH_LONG).show()
                return
            }
        } else {
            null
        }

        val prompt = BiometricPrompt(
            activity,
            ContextCompat.getMainExecutor(activity),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    if (cipher == null) {
                        // Before Android 11 there is no key to check (see the class comment).
                        onConfirmed.run()
                        return
                    }
                    val authenticatedCipher = result.cryptoObject?.cipher
                    if (authenticatedCipher == null) {
                        Toast.makeText(activity, "Tidak disahkan: sesi keselamatan tiada.", Toast.LENGTH_SHORT).show()
                        return
                    }
                    try {
                        authenticatedCipher.doFinal(AUTH_CHALLENGE)
                    } catch (e: Exception) {
                        Log.w(TAG, "Unlocked key could not be used", e)
                        Toast.makeText(activity, "Tidak disahkan: sesi keselamatan gagal.", Toast.LENGTH_SHORT).show()
                        return
                    }
                    onConfirmed.run()
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    val cancelled = errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
                        errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
                        errorCode == BiometricPrompt.ERROR_CANCELED
                    if (!cancelled) {
                        Toast.makeText(activity, "Tidak disahkan: $errString", Toast.LENGTH_SHORT).show()
                    }
                }
                // onAuthenticationFailed: the prompt stays open for another try, nothing to do.
            }
        )

        // With DEVICE_CREDENTIAL allowed the system shows its own "Use PIN" option, so no cancel button is set.
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setDescription(description)
            .setAllowedAuthenticators(authenticators)
            .setConfirmationRequired(true)
            .build()
        try {
            if (cipher != null) prompt.authenticate(info, BiometricPrompt.CryptoObject(cipher))
            else prompt.authenticate(info)
        } catch (e: Exception) {
            // Android rejects some combinations outright; never let that crash the popup.
            Log.e(TAG, "Prompt could not start", e)
            Toast.makeText(activity, "Tidak dapat membuka pengesahan. Buat tindakan ini dalam app.", Toast.LENGTH_LONG).show()
        }
    }
}
