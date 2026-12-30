import express from 'express';
import { once } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import locationRoutes from './locationRoutes.js';

const request = globalThis.fetch;
let server: ReturnType<ReturnType<typeof express>['listen']>;
let baseUrl = '';

beforeEach(async () => {
  const app = express();
  app.use(locationRoutes);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

const points: [number, number][] = [[101.69, 2.92], [101.7, 2.93]];

it('asks openrouteservice with the key in a header and answers in the shape the apps read', async () => {
  vi.stubEnv('ORS_API_KEY', 'test-key');
  const upstream = vi.fn().mockImplementation(async () => new Response(JSON.stringify({
    features: [{ geometry: { coordinates: points }, properties: { summary: { duration: 600, distance: 4200 } } }],
  })));
  vi.stubGlobal('fetch', upstream);

  const answer = await request(`${baseUrl}/locations/route?from=2.92,101.69&to=2.93,101.7`);
  expect(answer.status).toBe(200);
  expect(await answer.json()).toMatchObject({
    provider: 'openrouteservice',
    routes: [{ geometry: { coordinates: points }, duration: 600, distance: 4200 }],
  });
  const [url, options] = upstream.mock.calls[0];
  expect(url).toBe('https://api.heigit.org/openrouteservice/v2/directions/driving-car?start=101.69,2.92&end=101.7,2.93');
  expect(options.headers.Authorization).toBe('test-key');

  // The same road again within half a minute costs nothing.
  const again = await request(`${baseUrl}/locations/route?from=2.92,101.69&to=2.93,101.7`);
  expect(await again.json()).toMatchObject({ cached: true });
  expect(upstream).toHaveBeenCalledTimes(1);
});

it('uses the demo server only while no key is set', async () => {
  vi.stubEnv('ORS_API_KEY', '');
  const upstream = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    routes: [{ geometry: { coordinates: points }, duration: 60, distance: 100 }],
  })));
  vi.stubGlobal('fetch', upstream);

  const answer = await request(`${baseUrl}/locations/route?from=3.1,101.6&to=3.2,101.7`);
  expect(await answer.json()).toMatchObject({ provider: 'osrm', routes: [{ duration: 60 }] });
  expect(upstream.mock.calls[0][0]).toContain('router.project-osrm.org/route/v1/driving/101.6,3.1;101.7,3.2');
});

it('does not fall back to the demo server when the keyed service fails', async () => {
  vi.stubEnv('ORS_API_KEY', 'test-key');
  const upstream = vi.fn().mockResolvedValue(new Response('quota', { status: 429 }));
  vi.stubGlobal('fetch', upstream);

  const answer = await request(`${baseUrl}/locations/route?from=4.1,101.6&to=4.2,101.7`);
  expect(answer.status).toBe(502);
  expect(upstream).toHaveBeenCalledTimes(1);
});

it('refuses points that are missing or outside Malaysia without calling anyone', async () => {
  const upstream = vi.fn();
  vi.stubGlobal('fetch', upstream);

  for (const query of ['', 'from=2.9,101.7', 'from=51.5,-0.1&to=2.9,101.7', 'from=a,b&to=2.9,101.7']) {
    expect((await request(`${baseUrl}/locations/route?${query}`)).status).toBe(400);
  }
  expect(upstream).not.toHaveBeenCalled();
});
