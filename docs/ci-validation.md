# CI validation: draft and release review

Wawasan uses two validation levels. Draft status is an explicit development phase, not release approval.

| Event | Standard CI / security | App Integrity QA | APK packaging |
| --- | --- | --- | --- |
| Draft PR update | Existing lint, typecheck, structure, unit and migration tests, production build, audit and CodeQL | Core app-integrity and delete-account suites plus changed e2e specs | Deferred; explicit draft notice |
| Ready-for-review PR or update | Existing checks | Full Chromium suite | Existing signed APK build |
| Manual workflow dispatch | Existing workflow behavior | Full Chromium suite | Existing fast/full build options |
| Main/master release push | Existing release gates | Release browser regression gate | Existing build, verification and publish gates |

Motion QA remains unchanged, including its existing path selection and artifacts.
Normal CI and CodeQL are not reduced. No dependency, app version, signing, publishing or production configuration change is involved.

## Review procedure

1. Keep work-in-progress pull requests in draft while grouping related changes. A green draft result is **not** evidence of a full browser or APK pass.
2. When engineering changes are complete, mark the PR ready for review. Both expensive workflows explicitly listen for `ready_for_review` and run the full existing jobs, even if no new commit was pushed.
3. Check the **latest ready-for-review run** for the current head, including the actual full browser step and signed APK build. Do not merge based on a previous draft check, a skipped job, or an old commit. Inspect all other required checks and obtain owner approval before merging.
4. If more changes are needed, convert back to draft. The draft event cancels stale PR runs and starts development validation. All new ready-PR commits trigger full checks.
5. To build a test APK before review, use the existing Build APK manual workflow on the **feature branch**, not main/master (manual release-branch runs can publish). App Integrity QA also supports an explicit full manual run. GitHub workflow reruns retry the same commit, not new code.

Branch-protection and ruleset configuration was not changed. GitHub reports skipped conditional jobs as successful checks, so a green draft does not certify the APK. The owner must observe the new full runs after marking ready; do not enable auto-merge based on draft results. Existing release-branch validation independently tests the actual versioned release before publishing. Verify required-check configuration in repository Settings before changing any protection policy.

No workflow-level paths-ignore filters were introduced: those can leave required checks pending. Unknown or runtime changes still receive full standard CI; the draft browser selector fails if it cannot calculate the changed paths. The full final verification has no changed-path exemption. This is conservative draft-based optimization, not a claim that backend changes can never affect Android.

## Rollback

Revert the CI optimization commit, then re-run the existing workflows on the review branch. Do not alter published versions or release artifacts. Expected savings are fewer draft APK builds and fewer browser test cases per draft update; measure actual runner durations before quoting a percentage.

## Firebase rules (Firestore and Storage)

- `npm run test:rules` starts the Firestore emulator and runs
  `scripts/verify-firestore-session-rules.cjs` against `firestore.rules`. It needs Java 21+
  and never touches a live project. CI runs it on every push and PR (`Firestore rules (emulator)`).
- `.github/workflows/deploy-rules.yml` runs when `firestore.rules` or `firebase.json` change on
  `main`, or by hand from the Actions tab. It tests on the emulator first, then runs
  `firebase deploy --only firestore:rules --project restoran-wawasan`.
- Storage rules are not deployed: Firebase Storage (`firebasestorage.googleapis.com`) is not enabled
  in the project and the app does not use it. If Storage is ever enabled, add `storage` to the
  deploy `--only` list.
- The deploy step needs the repository secret `FIREBASE_SERVICE_ACCOUNT_JSON`: the full JSON key of
  a service account with the **Firebase Rules Admin** and **Service Usage Viewer** roles (the project uses
  `github-deployer`) (Firebase console → Project settings →
  Service accounts → Generate new private key). Without it the workflow tests the rules, warns, and
  deploys nothing.

## Old deployment records

- `.github/workflows/cleanup-deployments.yml` runs only by hand (Actions → Cleanup old deployments →
  Run workflow). It deletes GitHub deployment records (the Deployments list that Vercel fills)
  created before the chosen date, default 30 days ago, and always keeps the newest deployment of
  each environment. It marks each one inactive first, because GitHub only deletes inactive
  deployments. It has only the `deployments: write` permission and never touches Vercel, Render,
  environments, workflow runs or code. Tick **dry_run** to see the count without deleting.
