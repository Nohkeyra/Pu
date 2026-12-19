import { afterAll, beforeAll, expect, it } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ASSET_LINKS_PATHS, mountAssetLinks } from './assetLinks';

const published = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', '.well-known', 'assetlinks.json'), 'utf8'));
let server: Server;
let base = '';

beforeAll(async () => {
  const app = express();
  mountAssetLinks(app);
  await new Promise<void>(resolve => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  base = `http://127.0.0.1:${address.port}`;
});

afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

it.each(ASSET_LINKS_PATHS)('serves %s as the published assetlinks.json without a redirect', async route => {
  const response = await fetch(`${base}${route}`, { redirect: 'manual' });
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toMatch(/^application\/json/);
  expect(await response.json()).toEqual(published);
});
