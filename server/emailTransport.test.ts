import { afterEach, expect, it, vi } from 'vitest';
import { createBrevoTransporter } from './emailService.js';

afterEach(() => vi.unstubAllEnvs());

const options = () => (createBrevoTransporter() as unknown as { options: { port: number; secure: boolean } }).options;

it('uses direct TLS only on port 465 and STARTTLS elsewhere, whatever SMTP_SECURE says', () => {
  vi.stubEnv('SMTP_PORT', '465');
  expect(options()).toMatchObject({ port: 465, secure: true });
  vi.stubEnv('SMTP_PORT', '2525');
  vi.stubEnv('SMTP_SECURE', 'true');
  expect(options()).toMatchObject({ port: 2525, secure: false });
  vi.stubEnv('SMTP_PORT', '587');
  expect(options()).toMatchObject({ port: 587, secure: false });
});
