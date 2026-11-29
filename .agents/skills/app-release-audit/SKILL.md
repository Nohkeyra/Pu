---
name: app-release-audit
description: Full pre-release audit of a finished mobile/hybrid application covering build health, security, environment config, UI/UX flows, and release readiness.
---

# Finished App Audit Workflow

Perform a comprehensive, evidence-based audit of the repository before release. Do not guess; cite exact file paths and line numbers for every finding.

## 1. Build & Pipeline Health
- Inspect `package.json`, build configs (`vite.config.*`, `tsconfig.*`), Capacitor config (`capacitor.config.*`), and Android/Gradle files (`android/app/build.gradle*`, `AndroidManifest.xml`), plus `.github/workflows/*`.
- Run available non-destructive verification commands (`lint`, `typecheck`, `test`, `build`) if dependencies are installed, or report missing scripts/lockfile mismatches.

## 2. Security, Secrets & Backend Exposure
- Scan for hardcoded API keys, tokens, signing passwords, or private URLs committed to source or workflow files.
- Verify `.env` handling and confirm only public client keys are exposed in frontend bundles (`VITE_*`).
- Check authentication, row-level security / database access rules, CORS, and error handling on API calls.

## 3. Mobile & Android Release Readiness
- Check `AndroidManifest.xml` for unnecessary permissions, `android:debuggable`, `usesCleartextTraffic`, exported activities/receivers, and deep-link intent filters.
- Verify app ID, `versionCode`, `versionName`, target SDK, signing config setup (without exposing secrets), splash screen/icon wiring, and offline/network-error states.

## 4. Core User Flows & Edge Cases
- Trace critical user journeys end-to-end (auth, data creation/checkout, history/tracking, error states, empty states, loading states).
- Flag dead routes, unhandled promise rejections, broken environment fallbacks, or mobile viewport/touch issues.

## Output Format
Group findings by severity (**Critical / Blocker**, **High**, **Medium**, **Low / Polish**). For each item include:
1. **File & Line**
2. **Issue & Real-World Impact**
3. **Exact Fix**
