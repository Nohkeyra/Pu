import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/firebaseConfig', () => ({ auth: { currentUser: null } }));

import { GuestDashboardContent } from './CustomerDashboard';

const keys = ['customer_guest_welcome', 'customer_guest_identity', 'customer_guest_order_title',
  'customer_guest_order_message', 'customer_guest_sign_in', 'customer_guest_sign_in_benefit'];

describe('customer Home for a guest', () => {
  // Regression: a native guest tapping Home went /app -> /login -> /order and never saw Home.
  it('is a real screen that offers booking and sign-in instead of redirecting', () => {
    const html = renderToStaticMarkup(
      React.createElement(MemoryRouter, null, React.createElement(GuestDashboardContent, { t: (key: string) => `[${key}]` }))
    );
    expect(html).toContain('[customer_guest_welcome]');
    expect(html).toContain('href="/order"');
    expect(html).toContain('href="/login"');
    expect(html).toContain('[customer_guest_sign_in_benefit]');
  });

  it('no longer sends a signed-out visitor away from the dashboard', () => {
    const source = readFileSync(resolve(__dirname, 'CustomerDashboard.tsx'), 'utf8');
    expect(source).not.toContain('<Navigate to="/login"');
  });

  it('has English and Malay text for every guest string', () => {
    const dictionary = readFileSync(resolve(__dirname, '../context/LanguageContext.tsx'), 'utf8');
    for (const key of keys) expect(dictionary).toMatch(new RegExp(`${key}: \\{ en: '[^']+', bm: '[^']+' \\}`));
  });
});
