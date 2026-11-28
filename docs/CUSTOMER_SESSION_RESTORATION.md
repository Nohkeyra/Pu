# Personal Catering Hub — Customer Session Restoration
Base: 32892fcc847703bc0110de11e35e58fec857447e. Admin restoration preserved.
## Design decision
Compare: (1) conventional shortcut dashboard, (2) contextual booking workspace, (3) decorative story/feed. Choose (2): booking state drives information hierarchy; avoids duplicating bottom navigation and heavy media. Existing Wawasan themes, art, fonts, safe-area shell and core routes remain.
## Layout
Home identity (compact), verification only when needed, priority booking with status, date, reference and existing detail link, two compact task shortcuts. Empty state reuses the carton illustration. On desktop two columns; phone one column with key actions first; allow scrolling for long text or accessibility. Profile orders offer All/Active/History using the same dataset; selection/export retains full original list. Account shortcut opens profile details. Existing booking deep link always opens orders.
## Boundaries
No new Firestore collection/query, auth change, invoice rendering change, order form validation change, admin route change or dependencies. Close order-side profile by unmounting it; this avoids hidden profile reads. Calendar account action opens profile details; customer settings link to their existing account and notification sections without duplicate controls. Calendar data architecture and booking form internals retain existing behavior and are not fully redesigned in this increment. Profile uses the shell's existing pull-to-refresh instead of a competing gesture. Full restoration is not complete until remaining screens and physical APK visual QA are reviewed.
## QA
Unit priority sorting: OTW, cancellation review, nearest upcoming, stale/unresolved, history; Malaysia date boundary; hidden orders. E2E focused booking in Malay dark 320px and English light desktop with retry, reference, status and history. Run existing CI, browser visual checks and Android build; physical APK review remains owner responsibility. No claim of actual visual fit until rendered.

## Increment 2
Restore shared header/dock clearance by removing home-specific padding overrides; add native compact/desktop browser geometry checks. Calendar links target a booking only when it is confirmed in the member's authorized order stream. Order progress identifies the current step; successful orders no longer repeat the draft summary. No changes to booking deadlines, pricing, admin workflow or database queries. Visual QA remains pending actual browser results and physical APK checks.

## Increment 3

- Home shows the priority booking and the two catering shortcuts before the dock on compact APK layouts. Profile keeps the primary order action in view and reuses the same account view for Settings links and booking deep links.
- Profile tabs share the existing order subscription. Account details and notification preferences each save their own fields on the existing user document.
- Calendar offers a dated draft alongside the public schedule when the date is eligible. A direct link to a booking requires a visible order that the member can also open in Profile.
- Browser regression uses the shared navigation to reach Settings in English and Malay. The suite covers dated drafts, checkout confirmation, notification saves, and compact Home and Profile at 320px and 390px, alongside a 1280px desktop view. APK layout assertions use Capacitor simulation in Chromium. A physical Android walkthrough is still pending.
