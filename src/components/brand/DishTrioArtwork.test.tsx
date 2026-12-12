import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DishTrioArtwork } from './DishTrioArtwork';

describe('DishTrioArtwork', () => {
  // Regression: the hero hardcoded cutout paths; a renamed menu cutout would leave an empty plate.
  it('renders three menu cutouts that exist in public/', () => {
    const html = renderToStaticMarkup(React.createElement(DishTrioArtwork));
    const sources = [...html.matchAll(/src="([^"]+)"/g)].map((match) => match[1]);
    expect(sources).toHaveLength(3);
    for (const src of sources) expect(existsSync(resolve('public', `.${src}`))).toBe(true);
  });
});
