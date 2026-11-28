# Restoran Wawasan — Final Improvement Report

Date: 29 November 2026
Status: **Production Ready — Development Completed (agreed engineering scope)**
Maintenance: On demand; automated read-only monitoring.
Verified published release: [v1.3.285](https://github.com/Nohkeyra/Pu/releases/tag/v1.3.285), build 417. Main has subsequently bumped to 1.3.286 (418); publication of that version was not confirmed at review time.

## Scope and evidence
This is a retrospective closeout, based on 100 recent repository commit records, the merged PR #67 description, its detailed [engineering report](../IMPROVEMENT-REPORT.md), and latest release metadata. It is not an exhaustive audit of every historical commit or a new execution of tests. The earlier report records an intermediate release candidate and must be read with its follow-up and subsequent merge/release evidence.

## Implemented improvements
| Area | Recorded change | Evidence |
|---|---|---|
| Architecture | Shared connectivity observer, Excel workbook engine, consolidated PDF dispatch; retired duplicate wrappers and obsolete renderers | [#51](https://github.com/Nohkeyra/Pu/pull/51), [#52](https://github.com/Nohkeyra/Pu/pull/52), [#59](https://github.com/Nohkeyra/Pu/pull/59), [#63](https://github.com/Nohkeyra/Pu/pull/63) |
| Orders | Atomic submission, committed replay before booking validation, meal validation | [#53](https://github.com/Nohkeyra/Pu/pull/53) |
| Documents | Approved individual and consolidated masters V4; dedicated PIC page for individual invoice; shared RWxxxxx numbering and page planner; separate quotation; no in-app receipts | [#50](https://github.com/Nohkeyra/Pu/pull/50), [#54](https://github.com/Nohkeyra/Pu/pull/54), [#55](https://github.com/Nohkeyra/Pu/pull/55), [#63](https://github.com/Nohkeyra/Pu/pull/63) |
| Offline and updates | Durable IndexedDB transactions; fetched release metadata; notification ownership consolidation | [#57](https://github.com/Nohkeyra/Pu/pull/57), [#58](https://github.com/Nohkeyra/Pu/pull/58), [#64](https://github.com/Nohkeyra/Pu/pull/64) |
| Admin and customer | Restored operational workspace, contextual catering hub, session restoration and safe-area layout | [#65](https://github.com/Nohkeyra/Pu/pull/65), [#66](https://github.com/Nohkeyra/Pu/pull/66) |
| Android and CI | Explicit BuildConfig configuration, runtime import-cycle reporting, retention of ten official APK releases after verified publication, draft validation deferral | [#56](https://github.com/Nohkeyra/Pu/pull/56), [#60](https://github.com/Nohkeyra/Pu/pull/60), [#62](https://github.com/Nohkeyra/Pu/pull/62), [#67](https://github.com/Nohkeyra/Pu/pull/67) |

## Master engineering improvements (RW-01–RW-10)
All ten areas received implementation work in [merged PR #67](https://github.com/Nohkeyra/Pu/pull/67).
| ID | Improvement | Qualification |
|---|---|---|
| RW-01 | Matching normalized PIC required for new consolidation | Historical blank PIC requires legitimate correction |
| RW-02 | Shared issuance validation | Abandoned reservations can consume serials |
| RW-03 | Authoritative cent-based session pricing | Existing pricing policy retained |
| RW-04 | SMTP fencing, uncertain outcome quarantine, atomic first-invoice email queue | Provider acceptance is not inbox delivery |
| RW-05 | Immutable issued PDF bytes, correction lineage, actor capture, admin individual revision preview | 5 MB raw PDF cap; legacy PDFs without evidence are reconstructed; no consolidated revision-history UI |
| RW-06 | Transactional booking outbox, bounded recovery and audited retry | FCM delivery not guaranteed; crash can duplicate push |
| RW-07 | Deterministic calendar identity, strict Malaysian time and version-fenced sync jobs | Live-provider reconciliation not independently proven |
| RW-08 | Separate liveness/readiness, admin queue diagnostics and opt-in owner alerts | Queue metrics capped; live alert configuration not verified |
| RW-09 | Optional indexed widget/admin cursor pagination and hidden-order filtering | Cutover flags require verified coverage; no measured production read savings |
| RW-10 | Official PDF eligibility based on persisted issuance and authorization | Unissued orders remain quotations |

## Verification evidence
The final PR description records 663 unit/integration tests, 65 migration tests and 173 browser tests passed (901 total across these suites), lint, typecheck, structure, build, production dependency audit, ESLint, Motion QA and CodeQL passed; signed APK built and uploaded. [CI](https://github.com/Nohkeyra/Pu/actions/runs/46156075255), [browser](https://github.com/Nohkeyra/Pu/actions/runs/46156364059), [APK](https://github.com/Nohkeyra/Pu/actions/runs/46156364089).
Owner-supplied emulator report recorded in PR #67: 40 rules assertions, synthetic export/import, three archived PDF hash checks, serial continuity, uncertain-email preservation, booking reconciliation and migration parity/idempotence. This is isolated evidence, not managed-cloud recovery. Additional reruns of existing tests are not counted as unique tests.
[Main release workflow](https://github.com/Nohkeyra/Pu/actions/runs/46159562046) initially timed out in one browser regression (invoice preview recovery); rerun passed and v1.3.285 published. No source fix or root-cause determination for that timeout is claimed.

## Accepted scope boundaries
- Real operational/provider and physical Android UI/UX acceptance belong to the owner and are outside the engineering completion score.
- No billing activation, paid service, managed backup or manual backup is authorized. Production database recovery remains unverified; emulator export/import is not a production backup.
- Keep index readiness flags unchanged until actual coverage is verified. No production read/cost reduction percentage is claimed.
- No guarantee of zero defects or exhaustive security certification. No new production data mutation or configuration change performed for this report.

## Closeout
Development is complete within the agreed scope; production-ready status is the owner-approved engineering closeout, not a claim that every original operational gate was passed. Maintain on demand when a genuine issue is reported or detected; avoid speculative refactoring. Keep README concise.
Documentation-only updates currently trigger the APK pipeline on main; this report is staged separately to avoid an unnecessary release.
