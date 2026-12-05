import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('leaflet', () => ({
  default: {
    divIcon: vi.fn(() => ({})),
    map: vi.fn(),
    tileLayer: vi.fn(),
    control: { zoom: vi.fn() },
    marker: vi.fn(),
  },
}));
vi.mock('leaflet/dist/leaflet.css', () => ({}));

import LocationAutocompletePicker from './LocationAutocompletePicker';

const tText = (en: string, bm: string) => en || bm;

describe('LocationAutocompletePicker map container sizing', () => {
  it('separates expandable height wrapper from the static Leaflet mount element', () => {
    const html = renderToStaticMarkup(
      React.createElement(LocationAutocompletePicker, {
        value: 'Menara PjH, Putrajaya',
        coordinates: { lat: 2.921, lng: 101.685 },
        onChange: () => {},
        onDetectLocation: async () => undefined,
        isDetectingLocation: false,
        tText,
      })
    );

    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('h-44 sm:h-52');
    expect(html).toContain('<div class="w-full h-full relative z-0"></div>');
    expect(html).not.toContain('transition-all duration-200 relative z-0');
  });

  it('never assigns dynamic state-dependent className to mapElementRef', () => {
    const source = readFileSync(
      resolve(import.meta.dirname, './LocationAutocompletePicker.tsx'),
      'utf8'
    );

    const mountMatch = source.match(/<div\s+ref=\{mapElementRef\}\s+className="([^"]+)"/);
    expect(mountMatch).not.toBeNull();
    expect(mountMatch?.[1]).toBe('w-full h-full relative z-0');
    expect(source).toContain('transition-[height]');
    expect(source).toContain('onTransitionEnd');
  });
});
