package com.wawasanpakusop.app.widget

import android.os.Build
import android.widget.Toast
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity

/**
 * Asks for the phone's own fingerprint or screen lock (PIN, pattern, password)
 * before a widget popup sends anything that changes an order or reaches a customer.
 * This guards against a mistaken tap or someone else holding an unlocked phone; the
 * server still checks the admin token on every call.
 */
object WidgetAuthGate {

    private fun allowedAuthenticators(): Int =
        // Strong biometrics with a screen-lock fallback is only supported from Android 11.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) BIOMETRIC_STRONG or DEVICE_CREDENTIAL
        else BIOMETRIC_WEAK or DEVICE_CREDENTIAL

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

        val prompt = BiometricPrompt(
            activity,
            ContextCompat.getMainExecutor(activity),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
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
        prompt.authenticate(info)
    }
}
