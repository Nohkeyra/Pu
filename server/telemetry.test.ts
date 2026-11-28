import { describe, expect, it, vi } from 'vitest';
import express from 'express';
import { telemetry } from './telemetry.js';

describe('Express request telemetry', () => {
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
});
