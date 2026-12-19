package com.wawasanpakusop.app.widget

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.widget.Toast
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
 */
object WidgetAuthGate {

    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val KEY_ALIAS = "WidgetAuthGateKey"
    private val AUTH_CHALLENGE = "WidgetAuthGateChallenge".toByteArray(Charsets.UTF_8)

    private fun allowedAuthenticators(): Int =
        // Strong biometrics with a screen-lock fallback is only supported from Android 11.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) BIOMETRIC_STRONG or DEVICE_CREDENTIAL
        else BIOMETRIC_WEAK or DEVICE_CREDENTIAL

    private fun ensureSecretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true)
            .build()
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    private fun buildAuthCipher(): Cipher {
        val cipher = Cipher.getInstance(
            "${KeyProperties.KEY_ALGORITHM_AES}/${KeyProperties.BLOCK_MODE_GCM}/${KeyProperties.ENCRYPTION_PADDING_NONE}"
        )
        cipher.init(Cipher.ENCRYPT_MODE, ensureSecretKey())
        return cipher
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

        val cipher = try {
            buildAuthCipher()
        } catch (_: Exception) {
            Toast.makeText(activity, "Tidak dapat menyediakan pengesahan selamat.", Toast.LENGTH_SHORT).show()
            return
        }

        val prompt = BiometricPrompt(
            activity,
            ContextCompat.getMainExecutor(activity),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    val authenticatedCipher = result.cryptoObject?.cipher
                    if (authenticatedCipher == null) {
                        Toast.makeText(activity, "Tidak disahkan: sesi keselamatan tiada.", Toast.LENGTH_SHORT).show()
                        return
                    }
                    try {
                        authenticatedCipher.doFinal(AUTH_CHALLENGE)
                        onConfirmed.run()
                    } catch (_: Exception) {
                        Toast.makeText(activity, "Tidak disahkan: sesi keselamatan gagal.", Toast.LENGTH_SHORT).show()
                    }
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
        prompt.authenticate(info, BiometricPrompt.CryptoObject(cipher))
    }
}
