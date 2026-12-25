import { defineConfig, devices } from '@playwright/test';
import { FIREBASE_PROJECT_ID, MAIL_SINK_HTTP_PORT, MAIL_SINK_SMTP_PORT, MAIL_SINK_URL, REAL_STACK_SERVER_ENV, REAL_STACK_URL } from './e2e-real/support/stackEnv';

/**
 * Real-stack browser tests (audit H8). Unlike ./e2e, nothing here is mocked and
 * nothing runs in dev mode: the production build (`npm run build:e2e-real`) is served
 * by the built Express server, which talks to the Firestore and Auth emulators.
 * Build first, then run `npm run test:e2e:real`. Needs Java 21 for the emulators.
 */
export default defineConfig({
  testDir: './e2e-real',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? 'line' : 'list',
  timeout: 90_000,
  use: {
    baseURL: REAL_STACK_URL,
    trace: 'retain-on-failure',
    locale: 'en-US',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [{
    command: `node e2e-real/support/mailSink.mjs ${MAIL_SINK_SMTP_PORT} ${MAIL_SINK_HTTP_PORT}`,
    url: MAIL_SINK_URL,
    reuseExistingServer: !process.env.CI,
  }, {
    // emulators:exec starts both emulators, sets FIRESTORE_EMULATOR_HOST and
    // FIREBASE_AUTH_EMULATOR_HOST for the server, and stops them when it exits.
    command: `npx -y firebase-tools@15.38.1 emulators:exec --only firestore,auth --project ${FIREBASE_PROJECT_ID} "node server-dist/server.cjs"`,
    url: `${REAL_STACK_URL}/healthz`,
    env: REAL_STACK_SERVER_ENV,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: 'pipe',
    stderr: 'pipe',
  }],
});
