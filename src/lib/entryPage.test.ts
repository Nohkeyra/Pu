import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { entryRoute } from './entryPage';

describe('the page a web visit opens on', () => {
  it('reads the route from the hash, without its query', () => {
    expect(entryRoute('#/calendar')).toBe('/calendar');
    expect(entryRoute('#/profile?tab=profile')).toBe('/profile');
  });

  it('opens the landing for its own addresses and for anything unknown', () => {
    for (const hash of ['', '#/', '#/home', '#/main', '#menu', '#/nowhere', '#constructor']) {
      expect(entryRoute(hash)).toBe('/');
    }
  });
});

describe('the module loaded during the splash', () => {
  it('is remembered under the chunk name the lazy route asks for', () => {
    const names = (file: string, pattern: RegExp) =>
      [...readFileSync(file, 'utf8').matchAll(pattern)].map(([, page, chunk]) => `${page}:${chunk}`).sort();
    const entry = [...readFileSync('src/lib/entryPage.ts', 'utf8').matchAll(/chunk: '(\w+)', load: \(\) => import\('@\/pages\/(\w+)'\)/g)]
      .map(([, chunk, page]) => `${page}:${chunk}`).sort();
    const routes = names('src/components/app/AppContent.tsx', /lazyWithRetry\(\(\) => import\('@\/pages\/(\w+)'\), '(\w+)'\)/g);
    expect(entry).toHaveLength(8);
    expect(entry).toEqual(routes);
  });
});
