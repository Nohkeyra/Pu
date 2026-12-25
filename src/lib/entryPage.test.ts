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
