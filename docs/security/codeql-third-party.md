# CodeQL java-kotlin: third-party findings (triage)

The Android CodeQL job (`.github/workflows/codeql.yml`) builds with Gradle, and CodeQL
analyses every file that build compiles, including each Capacitor plugin under
`node_modules/`. `paths-ignore` does not filter compiled languages
([GitHub docs](https://docs.github.com/en/code-security/reference/code-scanning/troubleshoot-analysis-errors/alerts-in-generated-code)).

Since 2026-12-20 the job runs `scripts/filter-codeql-sarif.cjs` before upload, so Code
scanning shows **only this app's own code** (`android/app/src/**`). Plugin findings are
**not fixed by this**: plugin code still ships in the APK. They are kept in the workflow
artifact `codeql-java-kotlin-full-sarif` (30 days) and triaged here. Plugin updates come
through Dependabot (`.github/dependabot.yml`).

Re-check this table when a plugin is updated or the full SARIF shows a new rule.

| Rule | Where (plugin, file) | Real risk for this app | Decision |
|---|---|---|---|
| `java/static-initialization-vector` | old `capacitor-native-biometric` 4.2.2, `NativeBiometric.java` (`FIXED_IV`, AES-GCM) | **Yes.** Same key and same IV for the stored username and secret. | Fixed: replaced by `@capgo/capacitor-native-biometric` 8.9.3, which uses a random IV and still reads the old format. Old entries are re-encrypted only when biometric login is set up again. |
| `java/rsa-without-oaep`, `java/weak-cryptographic-algorithm` | `@capgo/capacitor-native-biometric` `NativeBiometric.java` `getAESKey`/`rsaEncrypt`/`rsaDecrypt` (RSA/ECB/PKCS1) | No. Pre-Android 6 code with no caller; minSdk is 24. | Accept; report upstream if it stays. |
| `java/rsa-without-oaep`, `java/weak-cryptographic-algorithm` | `@capgo/capacitor-updater` `CryptoCipher.java` (RSA/ECB/PKCS1) | Low. Only used for encrypted OTA bundles, which this app does not publish. | Accept; follow plugin updates. |
| `java/android/insecure-local-authentication` | old biometric plugin `AuthActivity.java` (prompt without CryptoObject) | `verifyIdentity()` is a local check by design (plugin README says it can be bypassed on rooted phones). Server-side checks are the real gate. | Accept. The widget's own check (`WidgetAuthGate.kt`) binds a Keystore key on Android 11+. |
| `java/improper-intent-verification` | `@capacitor/local-notifications` `LocalNotificationRestoreReceiver` (BOOT_COMPLETED, action not checked) | Low. A forged intent only re-schedules notifications already saved. | Accept; report upstream. |
| `java/implicit-cast-in-compound-assignment` | `@capgo/capacitor-updater` `ThreeFingerPinchDetector.java` (`float += double`) | None (gesture maths). | Accept. |
| `java/xss` (1), `java/error-message-exposure` (2) | Not confirmed. Own code has no tainted WebView script (`MainActivity` posts a constant script). | Unknown until the full SARIF is read. | If a result is in `android/app/src/**` it stays visible and gets fixed; otherwise add it here. |

Own code fixed in the same change: `widget/PricingInputActivity.java` no longer shows a raw
parser error in the Set Price popup (the detail still goes to Crashlytics).

Locations above were mapped from the source (the alert API was not readable from the
session that wrote this). Confirm against the full SARIF artifact of the first run.
