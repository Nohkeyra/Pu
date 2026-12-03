import express from 'express';
import { once } from 'node:events';
import { expect, it, vi } from 'vitest';
import locationRoutes from './locationRoutes.js';

it('shares the upstream request budget across search and reverse lookup while serving cache hits', async () => {
  const app = express();
  app.use(locationRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const request = globalThis.fetch;
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const upstream = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify([
      { place_id: 'example', display_name: 'Example Hall', lat: '2.9', lon: '101.7' },
    ])))
    .mockResolvedValueOnce(new Response(JSON.stringify({ display_name: 'Example Hall' })));
  vi.stubGlobal('fetch', upstream);

  try {
    const search = await request(`${baseUrl}/locations/search?q=Example%20Hall`);
    expect(search.status).toBe(200);
    expect(await search.json()).toMatchObject({ suggestions: [{ displayName: 'Example Hall', lat: 2.9, lng: 101.7 }] });

    const busy = await request(`${baseUrl}/locations/reverse?lat=2.9&lon=101.7`);
    expect(busy.status).toBe(429);
    expect(busy.headers.get('retry-after')).toBe('1');
    const cached = await request(`${baseUrl}/locations/search?q=example%20hall`);
    expect(await cached.json()).toMatchObject({ cached: true });
    expect(upstream).toHaveBeenCalledTimes(1);

    now += 1_000;
    const reverse = await request(`${baseUrl}/locations/reverse?lat=2.9&lon=101.7`);
    expect(reverse.status).toBe(200);
    expect(await reverse.json()).toMatchObject({ displayName: 'Example Hall' });
    expect(upstream).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

it('isolates geocoder rate limits per client so one user cannot block other users', async () => {
  const app = express();
  app.set('trust proxy', 1);
  app.use(locationRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const request = globalThis.fetch;
  let now = Date.now() + 10_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const upstream = vi.fn().mockImplementation(async () =>
    new Response(JSON.stringify([{ place_id: 'p1', display_name: 'KLCC', lat: '3.15', lon: '101.71' }]))
  );
  vi.stubGlobal('fetch', upstream);

  try {
    // User A makes 16 uncached requests (1s apart) until their per-IP minute quota is exhausted
    for (let i = 0; i < 15; i += 1) {
      const res = await request(`${baseUrl}/locations/search?q=isolated-a-${i}`, {
        headers: { 'X-Forwarded-For': '203.0.113.101' },
      });
      expect(res.status).toBe(200);
      now += 1_000;
    }

    const userABlocked = await request(`${baseUrl}/locations/search?q=isolated-a-15`, {
      headers: { 'X-Forwarded-For': '203.0.113.101' },
    });
    expect(userABlocked.status).toBe(429);

    // Immediately afterward (even within the same millisecond), User B succeeds
    const userBAllowed = await request(`${baseUrl}/locations/search?q=isolated-b-0`, {
      headers: { 'X-Forwarded-For': '203.0.113.202' },
    });
    expect(userBAllowed.status).toBe(200);
  } finally {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
