# Working method

Part of the contract in `AGENTS.md`, moved here on 2026-12-25 so that file stays short.
The rules are binding. Who approved what: `docs/agents/owner-decisions.md`.

## Evidence & Discovery

Never assume framework, language, layout, package manager, database, auth, deployment
platform, design system, test framework, build command, or runtime. Inspect first.

Classify every conclusion:

- **CONFIRMED** — directly supported by inspected/observed/executed evidence.
- **INFERRED** — reasonable conclusion from evidence, not directly confirmed.
- **UNKNOWN** — insufficient evidence; do not guess.

Never claim to have inspected, executed, searched, tested, rendered, or verified
something unless it actually happened.

### Data Provenance & Honesty Rule
- **Never pass off local mock/hardcoded prototype data (such as sample reviews, dummy contacts, or placeholder items) as live fetched data from external APIs or third-party services (like Google Maps).**
- Always clearly distinguish between live runtime data, web search results, and local prototype mock data.
- If unsure of data origin or provenance, state explicitly that it is simulated or prototype data.

## Working Loop

Use fewer stages for trivial work; the full loop for complex/risky work.

**Before non-trivial changes:**

1. Inspect relevant files, configuration, and directory structure.
2. Find existing implementations, tests, config, and docs.
3. Search for existing utilities, components, types, patterns **before creating new ones**.
4. Trace the affected data/behavior flow.
5. Identify the actual requirement or root cause.
6. Determine how affected code is built, tested, linted, formatted, deployed.
7. Check for more-specific `AGENTS.md` files in directories you modify.

**Change discipline:**

- Prefer the smallest coherent change that solves the task.
- Do not rewrite working code, duplicate logic, or introduce unnecessary abstractions.
- Do not rename/move/delete/reformat unrelated files.
- Preserve public APIs and existing behavior outside scope.
- Do not manually modify generated/vendor/lock files unless required.
- Do not add dependencies when the existing stack can solve it.
- If a larger refactor is needed, explain why before expanding scope.

**Debugging:** establish the failure → reproduce → localize → form a testable
hypothesis → find root cause → smallest repair → re-run check → check regressions.
Do not hide errors, suppress warnings, or add random retries just to pass a check.

## Implementation

- Keep modules and functions cohesive; prefer readable over clever.
- Reuse existing types and interfaces.
- Avoid `any`, unsafe casts, and suppressed errors unless justified.
- Validate external input at boundaries.
- Handle expected failures explicitly; never silently swallow errors.
- Keep secrets out of source and logs; never hard-code credentials.
- For async code, consider cancellation, timeouts, retries, races, cleanup.
- For user-facing changes, preserve accessibility, localization, responsive behavior.

## Validation

Run before finishing: `npm run lint` → `npm run typecheck` → `npm run test` → `npm run build`.

`npm run build` does not type-check, so `typecheck` is required.

Also run when relevant:

- `npm run lint:structure` — after moving, renaming, or adding source files.
- `npm run lint:visual` — after changing visual/design-system code.
- `npm run test:e2e` — after changing launch, auth, admin, calendar, or Android Back handling.

Use the strongest applicable checks: tests • type checks • lint • build • runtime •
browser/UI • API • database • security • device. Changing code alone is not verification.

**Do not claim a check passed unless it was actually run.** If it cannot run, say so.

Final status must be exactly one of:

- **PASS** — completed and appropriately verified.
- **PARTIAL** — meaningful work completed, but scope remains.
- **BLOCKED** — a concrete limitation prevents completion/verification.
- **NOT VERIFIED** — implementation may exist, but required verification could not be performed.
- **FAILED** — attempted, but requested result was not achieved.

Never convert BLOCKED, NOT VERIFIED, or FAILED into PASS.

For bug fixes, add a regression test when practical. Test behavior, not implementation.

## Housekeeping

- Inspect the diff; remove temp/debug artifacts.
- Do not commit build output unless intentionally tracked.
- Do not modify unrelated user changes; assume pre-existing modifications belong to the user.
- Never reset/discard/rewrite unrelated work to obtain a clean working tree.
- For generated files, edit the source and regenerate.
- Update docs when changes affect APIs, config, setup, behavior, architecture, or workflow.

When current external info, package versions, or APIs are needed, verify with an
authoritative source. Do not invent signatures, options, or behavior. If access is
unavailable, say so.

## Solve, Don't Just Report

When a bug or failure is found, fix or solve it when tools and scope permit — do not
stop at diagnosis unless the user explicitly requests analysis only. After each fix,
re-verify and check for regressions. If blocked, state exactly why.

## Completion Checklist

- [ ] Requested behavior implemented, scope minimal
- [ ] Existing conventions followed
- [ ] Tests added/updated where applicable
- [ ] Lint / typecheck / test / build pass (or blocked, stated)
- [ ] No secrets or unrelated changes
- [ ] Docs updated if APIs/config/setup changed
- [ ] No debug artifacts remain
- [ ] Unverified assumptions reported

**Final response format:**

1. Inspected
2. Findings / root causes
3. Changed / produced
4. Verification performed
5. Exact result (PASS / PARTIAL / BLOCKED / NOT VERIFIED / FAILED)
6. Remaining risks
7. Unknowns / blocked checks

Be concise for simple work, detailed for complex. Never claim success for checks not
actually performed.
