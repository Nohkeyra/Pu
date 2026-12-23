# UI QA screenshots

Before/after evidence for the UI/UX phases, referenced from their pull requests.
Captured with Playwright (Chromium) against `npm run dev` with every `/api` call mocked
(no real account or order). "APK" screens emulate the Android shell through Capacitor's
bridge (`e2e/support/androidShell.ts`); they are not taken on a device.

- `phase-1/`: navigation, neon logo and Order help panel (PR #159).
- `phase-2/`: whole-app audit (`AUDIT.md`) with evidence composites. Admin and signed-in
  Profile screens use local mock orders and a mock signed-in user, not Firestore data.
- `landing-motion/`: landing title line, card tilt and lower header, before left, after right.
