import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import express from 'express';
import sharp from 'sharp';
import { readUploadedPicture } from '../../src/lib/uploadedPicture.ts';
import { signAdminJwt } from '../adminAuth.js';
import { mountBodyParsers } from '../bodyParsers.js';
import menuPictureRoutes from './menuPictureRoutes.js';
import menuRoutes from './menuRoutes.js';

/** A plate at the foot with two things over it, on a flat ground. */
const drawing = (ground: string, tall = 1600) => sharp(Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${tall}"><rect width="900" height="${tall}" fill="${ground}"/>
  <ellipse cx="450" cy="1400" rx="380" ry="130" fill="#ececec"/><circle cx="450" cy="1330" r="120" fill="#e0b040"/>
  <ellipse cx="380" cy="300" rx="90" ry="50" fill="#2e7d32"/><circle cx="560" cy="700" r="70" fill="#c62828"/></svg>`,
)).jpeg({ quality: 92 }).toBuffer();

describe('pictures of dishes the owner adds', () => {
  let base: string;
  let close: () => Promise<void>;
  let headers: Record<string, string>;
  const upload = async (photo: string) => fetch(`${base}/admin/menu/pictures`, { method: 'POST', headers, body: JSON.stringify({ photo }) });

  beforeAll(async () => {
    vi.stubEnv('ADMIN_EMAILS', 'admin@wawasan.test');
    headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${signAdminJwt({ uid: 'menu-picture' })}` };
    const app = express();
    mountBodyParsers(app);
    app.use('/api', menuRoutes, menuPictureRoutes);
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
    close = () => new Promise(resolve => server.close(() => resolve()));
  });
  afterAll(async () => { vi.unstubAllEnvs(); await close(); });

  it('is for the admin only', async () => {
    const response = await fetch(`${base}/admin/menu/pictures`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"photo":"AAAA"}' });
    expect(response.status).toBe(401);
  });

  it('cuts out the blue, finds the plate and keeps the picture with the dish', async () => {
    const response = await upload((await drawing('#0047ff')).toString('base64'));
    const made = await response.json();
    expect(response.status).toBe(200);
    const own = readUploadedPicture(made.image)!;
    // The heap on the plate begins at 1210 of 1600 rows.
    expect(Math.abs(own.rim / own.height - 1210 / 1600)).toBeLessThan(0.01);

    const exploded = await fetch(`${base}/menu-pictures/${own.id}/exploded.webp`);
    expect(exploded.headers.get('access-control-allow-origin')).toBe('*');
    expect(exploded.headers.get('content-type')).toBe('image/webp');
    const { data, info } = await sharp(Buffer.from(await exploded.arrayBuffer())).raw().toBuffer({ resolveWithObject: true });
    const dot = (x: number, y: number) => [...data.subarray((Math.round(y * info.height) * info.width + Math.round(x * info.width)) * 4).subarray(0, 4)];
    expect(dot(0.05, 0.5)[3]).toBe(0);
    expect(dot(0.5, 0.45)[3]).toBe(0);
    const red = dot(560 / 900, 700 / 1600);
    expect(red[3]).toBe(255);
    expect(red[0]).toBeGreaterThan(170);
    expect(dot(380 / 900, 300 / 1600)[3]).toBe(255);

    const card = await sharp(Buffer.from(await (await fetch(`${base}${made.image.replace('/api', '')}`)).arrayBuffer())).metadata();
    expect([card.width, card.height]).toEqual([512, 512]);

    const dish = { nameEn: 'Aglio Olio', nameBm: 'Aglio Olio', price: 9, category: 'lunch' };
    const added = (await (await fetch(`${base}/admin/menu`, { method: 'POST', headers, body: JSON.stringify({ ...dish, image: `${made.image}&has=flour` }) })).json()).item;
    const stored = async () => (await (await fetch(`${base}/menu`)).json()).items.find((item: { id: string }) => item.id === added.id);
    expect(readUploadedPicture((await stored()).image)!.has).toEqual(['flour']);
    // An older app sends no picture; a strange address is no picture either.
    for (const image of [undefined, 'https://example.com/a.webp', `https://example.com${made.image}`, '/api/menu-pictures/../x']) {
      const saved = await fetch(`${base}/admin/menu/${added.id}`, { method: 'PUT', headers, body: JSON.stringify({ ...dish, price: 10, image }) });
      expect(saved.status).toBe(200);
      expect((await stored()).image).toBe(`${made.image}&has=flour`);
    }
  });

  it('says why a picture cannot be used', async () => {
    const reason = async (photo: string) => { const response = await upload(photo); return [response.status, (await response.json()).code]; };
    expect(await reason((await drawing('#777777')).toString('base64'))).toEqual([422, 'not_blue']);
    expect(await reason((await drawing('#ffffff')).toString('base64'))).toEqual([422, 'not_blue']);
    expect(await reason(Buffer.from('not a picture').toString('base64'))).toEqual([422, 'unreadable']);
    expect(await reason((await drawing('#0047ff', 2400)).toString('base64'))).toEqual([422, 'unreadable']);
    expect(await reason((await sharp({ create: { width: 600, height: 1000, channels: 3, background: '#0047ff' } }).jpeg().toBuffer()).toString('base64'))).toEqual([422, 'empty']);
    expect(await reason('not base64!')).toEqual([400, 'unreadable']);
  });

  it('answers 404 for a picture it does not have', async () => {
    for (const path of ['aaaaaaaaaaaaaaaaaaaaaaaa/exploded.webp', 'x/menu.webp', 'aaaaaaaaaaaaaaaaaaaaaaaa/other.webp']) {
      expect((await fetch(`${base}/menu-pictures/${path}`)).status).toBe(404);
    }
  });
});
