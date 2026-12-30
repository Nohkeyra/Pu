import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import LocationAutocompletePicker from './LocationAutocompletePicker';

const render = (coordinates?: { lat: number; lng: number }) => renderToStaticMarkup(
  React.createElement(LocationAutocompletePicker, {
    value: 'Menara PjH, Putrajaya',
    coordinates,
    onChange: () => {},
    onDetectLocation: async () => undefined,
    isDetectingLocation: false,
    tText: (en: string) => en,
  }),
);

describe('LocationAutocompletePicker', () => {
  it('offers the map as one button that opens a full screen', () => {
    const html = render();
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('Choose on the map');
    expect(html).not.toContain('h-32');
  });

  it('shows where the pin is once one is set', () => {
    const html = render({ lat: 2.921, lng: 101.685 });
    expect(html).toContain('Pinned. Change on the map');
    expect(html).toContain('h-32');
  });
});
