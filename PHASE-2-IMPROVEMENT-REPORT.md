# Wawasan Phase 2 engineering report

**Overall status — PARTIAL.** Local engineering changes are on `fix/wawasan-phase-2`. Device, production provider and infrastructure acceptance remain open.

## Baseline and scope

- Repository `Nohkeyra/Pu`, clean `main` at `08feb5bf8078f469ef0125245ab54dd07fa68c1f`, application version `1.3.286`, Android version code `418`. The shallow checkout contains 104 reachable baseline commits.
- Applied root `AGENTS.md` and the Phase 2 master brief. Reviewed the previous improvement and security reports, auth and rules contracts, client profile writers, widget bridge and worker, booking and invoice routes, lockfile, build workflow and CI policy.
- Used Node 22.23.5, npm 11.9.0 (CI pin), Java 21 and isolated synthetic data. A detached baseline worktree uses the same lockfile installation for the baseline checks.
- No new dependency, provider, quota configuration, background scheduler, account role, deployment or financial commitment. No index-readiness flag, invoice template, archived PDF, app version, APK signing or published release change.

## Findings and outcomes

| Item | Severity and observed issue | Change and evidence | Status and limits |
| --- | --- | --- | --- |
| RW-11 | High. Custom tokens accepted absent expiry. Widget refresh returned unrestricted admin credentials and rotation did not retain the logout reference. API surfaces duplicated Firebase administrator checks. | Require HS256, JWT header, finite whole-second claims, valid UID and session ID, and a lifetime of at most 24 hours. Scope new widget refresh tokens to existing widget routes and renewal. A rotated widget token carries the original revocation reference. Use the shared Firebase predicate for admin middleware, invoice ownership, widgets and MCP sign-in. Auth route tests cover valid sessions, missing and past expiry, future issuance, invalid signature, scope, rotation and parent logout. | **IMPLEMENTED_PARTIAL.** Physical Android restore, biometric behavior and real Firebase token exchange remain unverified. |
| RW-12 | High. A customer could write arbitrary fields to their own profile, including fields otherwise written by the server. | Rules allow only fields written by profile clients, validate changed field types and lengths, preserve legacy fields on unrelated edits, and make client UID and email immutable. Account deletion remains server-controlled. Emulator verifies customer profile create/edit, server-owned FCM token protection, wrong types, cross-user and anonymous access, and direct financial-write denial. | **IMPLEMENTED_VERIFIED** for the local rules. Saved locations use the existing list contract. Rules validate the list type. The application still owns the individual location shape. |
| RW-13 | High. Concurrent upcoming-widget pulls each performed a complete legacy orders read. | Share an in-flight legacy read within each process. Each caller still applies its own date and output limit. Existing tests cover filtered records and the indexed/legacy path. Admin JWT revocation uses one batched lookup, with the same two ordinary documents and an additional parent document for scoped widgets. | **IMPLEMENTED_PARTIAL.** The first legacy request still performs a complete read. Savings only apply to overlapping requests in one process. No measured production savings or index coverage. |
| RW-14 | Medium. Repeating an administrator hide overwrote the original hide timestamp. | Repeated soft-hide on an existing hidden record returns the existing success response without writing again. Regression tests check original timestamp and retention of invoiced records. Existing pricing transactions and email fencing remain in use. | **IMPLEMENTED_VERIFIED** for this defect. Widget pricing and existing owner workflows retain their permissions. |
| RW-15 | Medium. The booking parser accepted the general 5 MB payload limit. Direct listeners trusted one forwarded hop unconditionally. | Apply a 128 KiB JSON limit to booking creation before the general parser. Direct local HTTP smoke tests confirm HTTP 413 and a shared rate-limit bucket across distinct forwarded addresses. Limit forwarded-address trust to configured proxy peers or the existing Render one-hop convention. Booking replay and ownership tests exercise the existing contract. | **IMPLEMENTED_PARTIAL.** MCP issuer discovery also uses the trusted proxy configuration, which an HTTP test verifies for a direct client. Live provider ingress topology and rate-limit capacity are unverified. A shared submission URL remains shareable, and local rate-limit fallback is per process. |
| RW-16 | Medium. Existing expired preview cleanup deleted metadata first. A failed later chunk batch left orphaned data without its retry manifest. | Default to a count-only dry run. Existing preview creation explicitly applies the existing expiration policy. Cleanup rechecks eligibility in a transaction, marks the record, deletes bounded batches of scoped chunks, and removes metadata last. Tests cover dry run, interrupted cleanup, idempotence and protected records. | **IMPLEMENTED_VERIFIED** in memory Firestore. Production recovery and previously abandoned chunks remain unverified. |
| RW-17 | High. Application error logs could contain query values or snippets of malformed JSON. The keep-alive job inherited default token permissions and had no request timeout. | Strip query components from telemetry, replace parser messages and stacks with a generic error, and use a test with synthetic sensitive values. Remove a historical password literal from the current remediation comment. Give the existing job no token permissions and bound its HTTP request. | **IMPLEMENTED_PARTIAL.** Shallow history and selected patterns only. The owner needs to confirm the historical credential is unused, as described below. |
| RW-18 | Medium. A PDF preview tried to fetch its own data URL under a CSP that disallows such fetches. A startup test also timed out while importing the generated Calendar client. npm reported three moderate development entries. | Decode the already-loaded PDF locally and verify rendered current and archived versions in Chromium. Stub the unused Calendar and PDF engines in the readiness test without raising the timeout. Preserve the pinned lockfile. The production audit reported zero entries. Inspected installed `xcode/lib/pbxProject.js`, which calls `uuid.v4()` without a caller-supplied buffer. The advisory affects buffer paths, so the observed usage does not justify changing the Android toolchain. Ran deterministic install and local build checks. | **IMPLEMENTED_VERIFIED** for browser preview and isolated readiness. **VERIFIED_EXISTING** for npm lockfile reproducibility. **BLOCKED** for Android release acceptance in this workspace. [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) |

## Change inventory

| Path | Behavior and compatibility |
| --- | --- |
| `server/adminAuth.ts` | Rejects out-of-contract JWTs. Ordinary historical sessions with valid claims keep their original expiry. Scoped tokens are excluded from the default verifier. Revocation is batched and checks the original widget parent. |
| `server/routes/authRoutes.ts` | Widget rotation retains the same response shape. A signed expired app JWT can still revoke a widget family through logout. Verification of a protected route always requires a current token. |
| `server/routes/authRoutes.test.ts` | Adds missing-expiry and future-issuance tests and extends the existing refresh test for scoped access and parent logout. |
| `server/routes/invoiceRoutes.ts` | Uses the shared Firebase administrator predicate and explicitly runs the existing expiry policy after successful preview creation. |
| `server/routes/widgetRoutes.ts` | Accepts scoped tokens on existing native widget operations. Administrator conflict endpoints continue to require broad admin authority. Coalesces only active fallback reads and drops the reference after success or failure. |
| `firestore.rules` | Splits profile create, update and delete. Permits current email/password and Google profile writers, preference changes and saved location updates. Existing ownership reads and mutation boundaries for financial data are retained. |
| `scripts/verify-firestore-session-rules.cjs` | Adds synthetic profile scenarios to the existing emulator-only harness. |
| `server.ts`, `.env.example` | Adds the booking-specific parser limit and documents opt-in trusted proxy IPs/CIDRs for self-hosted traffic. The existing larger invoice-preview parser stays in use. |
| `server/routes/orderRoutes.ts`, `server/routes/orderRoutes.test.ts` | Keeps the first hide timestamp and verifies repeat behavior over HTTP. Existing hard-delete eligibility and 404 semantics are preserved. |
| `server/services/invoiceEmailPreviews.ts`, `server/services/invoiceFeatures.test.ts` | Makes the existing bounded expiry process resumable and adds count-only dry run. Pending/uncertain delivery records and chunks outside a preview's namespace are excluded. |
| `server/mcp/auth.ts`, `server/services/auditRepairs.test.ts` | Honor Express proxy trust during issuer discovery, preserve explicit issuer configuration and reuse the administrator identity predicate. Add a direct-peer metadata test. |
| `server/telemetry.ts`, `server/telemetry.test.ts` | Logs the path without query values and sanitizes malformed JSON errors. The new test exercises the Express error handler with synthetic values. |
| `.github/workflows/keep-alive.yml` | Applies empty token permissions, fails on HTTP errors, and caps each existing request at 30 seconds. Schedule is unchanged. |
| `src/components/admin/AdminPdfCanvasPreview.tsx`, `e2e/delete-account.spec.ts` | Decode preview bytes locally and keep authenticated HTTP fetching for remote PDF URLs. Assert document rendering and overlay readiness before testing Escape. |
| `server/deployReadiness.test.ts` | Mock unrelated Calendar and PDF engines while retaining the real MCP mount and Firestore side-effect assertion. |
| `PHASE-2-IMPROVEMENT-REPORT.md` | New review and verification record. |

## RM0 and resource inventory

Provider plan, consumption and production exhaustion behavior were not observed. The figures below are published limits as checked on 28 November 2026. No projected savings are counted as achieved savings.

| Provider | Plan eligibility and metered work | Exhaustion and existing protection |
| --- | --- | --- |
| Cloud Firestore | Plan unverified. Published no-cost quota for one eligible database is 50,000 reads, 20,000 writes and 20,000 deletes per day, 1 GiB stored data and 10 GiB outbound transfer per month. Orders, calendar reads, widget scans, revocation lookups and queue polling drive reads. Orders, evidence chunks, outbox, and rate-limit synchronization drive writes. | Code has a process-local quota pause for background and calendar work, local rate-limit fallback, and a recoverable booking quota error. TTL, backup, restore and PITR require billing. [Firestore quotas](https://firebase.google.com/docs/firestore/quotas) |
| Firebase Hosting | Hosting config exists. Plan and use unverified. Published no-cost storage and transfer are 10 GB storage and 10 GB/month transfer. | Spark has storage/deployment limits and can disable serving after transfer quota exhaustion. [Firebase Hosting quotas](https://firebase.google.com/docs/hosting/usage-quotas-pricing) |
| Render | Blueprint points to Render, with no plan confirmed. Free web services have a shared monthly pool of 750 instance-hours and can sleep after 15 idle minutes. Current scheduled health traffic can consume uptime. | Free services can suspend after exhaustion. The existing health job now reports HTTP failures and caps runtime. [Render free services](https://render.com/docs/free) |
| Vercel | A frontend config rewrites API requests to Render. Plan unverified. Hobby eligibility is subject to platform terms, including the personal/non-commercial restriction. | The commercial workload cannot be assumed eligible under Hobby. No host or plan changes were made. [Vercel Hobby](https://vercel.com/docs/plans/hobby) |
| Brevo SMTP | Account plan unverified. Published free plan allows up to 300 emails/day. Issuance and deliberate resend use relay sends and attachment bytes. | Existing queue fencing preserves work and quarantines ambiguous relay outcomes. Actual daily use, acceptance and inbox delivery remain unknown. [Brevo Free plan](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan) |
| Calendar and FCM | Project quotas and usage unverified. Calendar publishes project and per-user sliding-window limits that may vary by project. FCM throttles project fanout and device/message rates. | Calendar outbox has durable, bounded retries. Provider acceptance and actual device delivery remain separate operational checks. [Calendar quota guide](https://developers.google.com/workspace/calendar/api/guides/quotas) · [FCM quotas](https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas) |
| GitHub Actions | Repository is public. Standard GitHub-hosted runners on public repositories have free compute under published billing rules. Account-specific storage and runner eligibility are unverified. | CI cancels superseded runs. Existing artifact retention and the full ready-for-review APK gate remain. No workflows were triggered from this branch. [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) |

Issued invoice bytes and lineage, number history, booking jobs, invoice outbox and idempotency records remain durable. As an estimate, base64 represents about four bytes on disk for every three raw bytes before document and index overhead. Preview scan and deletion batches are bounded, and the current first-ten query can still leave expired drafts behind older protected records. A broader retention or index policy needs separate evidence and approval. Database recovery remains unverified.

## Credential contracts

| Credential | Intended audience, lifetime and revocation |
| --- | --- |
| App administrator JWT | Server-issued HS256 bearer for the Wawasan admin API. Historical app tokens have no issuer or audience claim and are bound to the configured server secret. Accepted issuance/expiry lasts at most 24 hours. The token ID and per-admin revocation records are checked. |
| Widget JWT | Server-issued HS256 bearer for upcoming orders, existing widget pricing and widget renewal. Each token has a 24-hour lifetime. Renewal retains the original parent reference and checks both the presented token and root revocation records. |
| Firebase custom token and ID token | Firebase custom tokens are exchanged by the client SDK for project ID tokens. The Admin SDK validates ID token signature, issuer, audience, expiry and provider revocation. Wawasan also checks the Firestore session record derived from UID and authentication time. Firestore direct admin rules require the admin claim and a current app session record. |
| MCP OAuth | Separate opaque access and refresh credentials, hashed before storage, with a resource-bound issuer contract. Existing access expiry is one hour and refresh expiry is 30 days, using the existing provider-independent revocation endpoints. The Firebase authorization predicate applies at sign-in. |

The opt-in Android biometric prompt stays an application gate backed by existing secure storage. Physical behavior and cryptographic authentication binding were outside local verification.

## Security review and rollout

- Searched tracked file paths and 104 reachable baseline commits for private-key markers, selected credential formats and credential-like URLs, with filename/commit-only output. Reviewed false positives in environment examples and synthetic tests. The public Firebase web config is present by design. No tracked standalone signing keystore or APK was found by filename. A synthetic token-shaped fixture produced one filename match without emitting its contents. No live credential tests, old release ZIP/APK inspection, deep history coverage or hosted security-scanner run was performed.
- Confirmed historical default administrator password disclosure, confidence high, `server/routes/authRoutes.ts`, reachable at the shallow boundary `2fcdd7f`. Category `historical-admin-default`, value masked in full. Current login requires an explicitly configured password. The owner should verify no current credentials reuse the old value and rotate any reuse privately. Removing the comment from HEAD leaves the historical content reachable.
- Rolling back rules restores previously broader profile-write authority. Keep the new rules unless the reason for reverting also requires a rules rollback. Test existing direct profile writers on the emulator before any authorised deployment.
- A native token minted by the previous backend remains broad until it expires or rotates. New widget tokens remain usable on the intended widget endpoints and rotate with their root revocation ID. A normal app logout revokes the parent using Firestore. Firebase claims and account-wide provider revocation remain separate controls. Removing an email from the environment does not revoke an already issued custom claim. Removing active administrator authority requires the owner to revoke the claim and sessions. Older Android devices should be tested for online restore, offline freshness and logout before rollout.
- For self-hosted reverse proxies, configure `TRUSTED_PROXY_ADDRESSES` with the proxy peers that sanitize forwarding headers. Without that configuration, proxied requests share the immediate peer's IP bucket. Render fallback assumes one trusted ingress hop and needs deployment-specific acceptance before rollout.
- Revert the affected app commits through Git if needed. A partially cleaned preview remains marked `cleanup_pending` for the updated cleanup to resume. Older application code leaves that state untouched. No data restoration follows from a code revert. No new migration, automated deletion schedule, database export, or retention-policy rollout was performed.

## Verification

| Command or check | Observed result |
| --- | --- |
| `npm ci --include=dev --no-audit` | Exit 0 under Node 22.23.5 and npm 11.9.0. No manifest or lockfile change. |
| Detached baseline `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` | Exit 0. Baseline Vitest reported 663 passing tests across 78 files. |
| `npm run lint`, `npm run typecheck`, `npm run lint:structure`, `npm run lint:visual` | Exit 0. Structure checker parsed 392 files and resolved 1,200 local imports. Visual checker validated 37 tokens. |
| `npm run test:migrations` | Exit 0. All 65 tests passed using local loopback for tests that start HTTP listeners. |
| `npm test` | Exit 0. All 669 tests passed across 79 files. |
| `npm run build` | Exit 0. Vite web output and bundled Express server produced. |
| `firebase emulators:exec --only firestore --project demo-local-audit "FIRESTORE_RULES_TEST_HOST=127.0.0.1:8080 node scripts/verify-firestore-session-rules.cjs"` | Exit 0. Firestore Emulator v1.22.0 passed all 30 assertions with synthetic data. |
| Local HTTP smoke on an isolated Express server | Passed. Anonymous booking gets 401, distinct forwarded IP values share one rate-limit bucket on a direct listener, and oversized JSON gets 413. |
| `npm run test:e2e -- --config /tmp/wawasan-playwright.config.ts e2e/app.spec.ts e2e/admin-order-recovery.spec.ts e2e/delete-account.spec.ts e2e/calendar-flow.spec.ts` | Exit 0. 48 tests passed on local Chromium 156. The temporary config uses the repository Playwright config with a system executable, two workers and no retries. It starts `node --import tsx server.ts` with memory Firestore and blocks resolution of external browser hosts. The first run had 47 passes and one reproducible invoice-preview failure. The fixed case passed individually and in the full selected run. |
| `npm audit --json`, `npm audit --omit=dev --json` | No high/critical findings in either report. Three moderate records in the development chain, zero reported in the production tree. The audits cover npm advisories available to the registry. |
| `bash -n scripts/build-apk.sh`; Gradle 8.14.3 `:app:assembleDebug --no-daemon` | Shell syntax passed. The downloaded Gradle distribution matched the repository SHA-256, and Gradle reached Android project configuration. Debug assembly exited 1 because the installed Java 21 runtime lacks `javac` (`JAVA_COMPILER`). No Android SDK location was configured or found in the standard workspace paths. Signing and device tests remain open. |
| `git diff --check` | Exit 0 before commits and on the completed branch delta. |

Loopback, emulator and dependency downloads used the sandbox's network permission. The ordinary sandbox denied local listening sockets. Initial checks that could not start local HTTP listeners were rerun with permission and are excluded from unique test counts. An intermediate test run hit the lazy MCP mount timeout under concurrent load and exposed an incomplete Host-less request fixture. The final checks cover deterministic provider mocks and the corrected Express fixture.

Phase 1 regression coverage includes the verified-customer booking and committed replay, order ownership, automatic pricing delivery and durable queue behavior, PIC/company consolidation, archived bytes and correction history, SMTP ambiguity, Firestore session revocation and indexed/legacy visibility. Playwright restored simulated Android administrator sessions and rejected a removed session. Production credentials, real inbox/device delivery, full Gradle release signing, live index completeness, live plan and quota levels, and production recovery remain unverified.

## Review delivery

The local review branch is `fix/wawasan-phase-2`. The code commits, in application order, are:

- `412e15172ef3e7f383784776c32922a34d20398a` — scope widget sessions, apply the shared administrator policy and harden profile rules.
- `68535a8767b35f8f718bfbae03690798e4b65e2a` — bound booking and widget work and preserve the original hide timestamp.
- `8aa9dc603aa8eb7aa175f6467085d3a58cce3c5f` — make the existing expired-preview cleanup resumable.
- `2ebb06a068745f1237111086a6b6cacddff998d4` — redact request errors and limit health workflow permissions.
- `66a84b26d69d25420e58dfb0570ab2d2786de16d` — decode invoice previews under the current CSP.
- `d4b634efbbb8b7d2c89b840a2300e7ff25f6557c` — isolate the MCP startup test from engine initialization.

The report is recorded in a subsequent documentation commit. Use the local branch or apply `/workspace/WAWASAN-PHASE-2.patch` from an independent clean checkout at `08feb5bf8078f469ef0125245ab54dd07fa68c1f`. Run `git apply --check /workspace/WAWASAN-PHASE-2.patch` first, then `git apply /workspace/WAWASAN-PHASE-2.patch`.

No push, pull request creation, production deployment, migration, provider calls using production credentials, release publication, signed APK distribution, billing activation or production data modification was performed.
