import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
