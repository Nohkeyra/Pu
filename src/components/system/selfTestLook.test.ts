import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/selfTest', () => ({ NEEDS_SIGN_IN: 'needs-sign-in' }));

import { resultRows, resultText } from './selfTestLook';
import type { DiagnosticReportPayload } from '@/services/diagnosticReportService';

const words: Record<string, string> = {
  diag_title: 'Diagnostik app', diag_pass: 'Lulus', diag_fail: 'Gagal', diag_not_tested: 'Tak diuji',
  diag_network: 'Internet', diag_backend: 'Server restoran', diag_authentication: 'Log masuk', diag_session: 'Sesi',
  diag_code_needs_sign_in: 'Perlu log masuk',
};
const t = (key: string) => words[key] ?? key;
const report: DiagnosticReportPayload = {
  reportId: '11111111-2222-3333-4444-555555555555', app: 'pu', version: '1.3.533', platform: 'android',
  model: 'Google Pixel 7', os: 'Android 16', takenAt: '2026-12-30T22:48:00.000Z',
  checks: [
    { id: 'network', status: 'pass', error: '' },
    { id: 'backend', status: 'fail', error: 'HTTP 503' },
    { id: 'authentication', status: 'not_tested', error: 'needs-sign-in' },
    { id: 'session', status: 'not_tested', error: 'needs-sign-in' },
  ],
};

describe('what a guest copies', () => {
  it('holds the fields of the report in words, and nothing else', () => {
    // The whole text, so anything added to it has to be looked at here first.
    expect(resultText(report, t, 'bm').split('\n')).toEqual([
      'Diagnostik app: Wawasan Hub 1.3.533 (android)',
      'Google Pixel 7, Android 16',
      expect.stringMatching(/^31 Dis 2026.*6:48/),
      'Internet: Lulus',
      'Server restoran: Gagal (HTTP 503)',
      'Log masuk, Sesi: Tak diuji (Perlu log masuk)',
    ]);
  });

  it('leaves the rows of someone signed in one by one', () => {
    const signedIn = report.checks.slice(0, 2);
    expect(resultRows(signedIn)).toEqual(signedIn.map(({ id, status, error }) => ({ ids: [id], status, error })));
  });
});
