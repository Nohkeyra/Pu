import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RESTORAN_CONTACT } from './contact';

const indexHtml = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');

function restaurantJsonLd() {
  const match = indexHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  expect(match, 'index.html must contain schema.org JSON-LD').not.toBeNull();
  return JSON.parse(match![1]);
}

function to24h(time: string) {
  const [, h, m, period] = time.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i) ?? [];
  expect(h, `unparseable time: ${time}`).toBeDefined();
  const hour = (Number(h) % 12) + (period.toUpperCase() === 'PM' ? 12 : 0);
  return `${String(hour).padStart(2, '0')}:${m}`;
}

describe('index.html search metadata matches the contact constants', () => {
  it('uses the same phone, email and address', () => {
    const data = restaurantJsonLd();
    expect(data['@type']).toBe('Restaurant');
    expect(data.telephone).toBe(`+${RESTORAN_CONTACT.phoneRaw}`);
    expect(data.email).toBe(RESTORAN_CONTACT.email);
    const { streetAddress, postalCode, addressLocality } = data.address;
    expect(`${streetAddress}, ${postalCode} ${addressLocality}`).toBe(RESTORAN_CONTACT.address);
  });

  it('uses the same weekday opening hours', () => {
    const [weekdays] = restaurantJsonLd().openingHoursSpecification;
    const [opens, closes] = RESTORAN_CONTACT.operatingHours.weekdays.split('-').map(to24h);
    expect(weekdays.dayOfWeek).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
    expect({ opens: weekdays.opens, closes: weekdays.closes }).toEqual({ opens, closes });
  });

  it('describes the restaurant for customers rather than developers', () => {
    const description = indexHtml.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? '';
    expect(description.length).toBeGreaterThan(50);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description).not.toMatch(/dashboard|web application|PDF/i);
  });
});

// Audit H7: the order form once sent customers to 017-315 7731 while every other
// screen used 017-315 7721 (the right one, owner 2026-12-20).
describe('one restaurant WhatsApp number across the web app', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return files(path);
      return /\.(tsx?|jsx?)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
    });

  it('keeps 017-315 7721 as the number', () => {
    expect(RESTORAN_CONTACT.whatsappRaw).toBe('60173157721');
    expect(RESTORAN_CONTACT.whatsappFormatted.replace(/\D/g, '')).toBe('0173157721');
  });

  it('writes no other restaurant number anywhere in src', () => {
    const wrong: string[] = [];
    for (const file of files(resolve(__dirname, '..'))) {
      const text = readFileSync(file, 'utf8');
      if (/7731/.test(text.replace(/\s|-/g, ''))) wrong.push(file);
      if (!file.endsWith('contact.ts') && /wa\.me\/60\d/.test(text)) wrong.push(`${file} (hard-coded wa.me number)`);
    }
    expect(wrong).toEqual([]);
  });
});
