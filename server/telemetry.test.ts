import { describe, expect, it, vi } from 'vitest';
import express from 'express';
import { maskEmail, telemetry } from './telemetry.js';
import { sendOrderStatusEmail } from './emailService.js';

describe('Express request telemetry & PII log masking', () => {
  it('omits query values and rejected JSON bodies from logs and responses', async () => {
    const logs = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = express();
    app.use(express.json());
    app.use(telemetry.expressErrorHandler());
    const server = app.listen(0, '127.0.0.1');
    try {
      await new Promise<void>((resolve) => server.once('listening', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Test server unavailable');
      const response = await fetch(`http://127.0.0.1:${address.port}/booking?token=synthetic-query-value`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"name":synthetic-body-value}',
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: 'Malformed JSON request.' });
      const logged = JSON.stringify(logs.mock.calls);
      expect(logged).toContain('/booking');
      expect(logged).not.toContain('synthetic-query-value');
      expect(logged).not.toContain('synthetic-body-value');
    } finally {
      logs.mockRestore();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('masks customer email addresses in telemetry metadata and status notification logs', async () => {
    expect(maskEmail('customer.name@example.com')).toBe('c***@example.com');
    expect(maskEmail('a@example.com')).toBe('*@example.com');
    expect(maskEmail('not-an-email')).toBe('***');

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      telemetry.captureBreadcrumb('Enqueued durable invoice outbox job', {
        jobId: 'job_1',
        recipient: 'secret.customer@example.org',
      });
      await sendOrderStatusEmail(
        { sendMail: vi.fn().mockResolvedValue({ messageId: 'msg-1' }) } as any,
        { email: 'secret.customer@example.org', name: 'Secret Customer', invoiceNo: 'RW260001', lang: 'en' },
        'approved',
        'sender@wawasan.test',
        'smtp-user',
        'smtp-pass',
      );
      const output = JSON.stringify(logSpy.mock.calls);
      expect(output).not.toContain('secret.customer@example.org');
      expect(output).toContain('s***@example.org');
    } finally {
      logSpy.mockRestore();
    }
  });
});
