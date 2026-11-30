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
