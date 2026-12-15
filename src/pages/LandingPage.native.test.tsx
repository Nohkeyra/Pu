import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const native = vi.hoisted(() => ({ value: false }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }));
vi.mock('@/components/layout/Header', () => ({ default: () => React.createElement('header', { id: 'web-nav' }) }));
vi.mock('@/components/layout/Footer', () => ({ default: () => React.createElement('footer', { id: 'web-footer' }) }));
for (const name of ['HeroSection', 'StorySection', 'MenuSection', 'ExperienceSection', 'ReviewsSection', 'VisitSection']) {
  vi.doMock(`@/sections/${name}`, () => ({ default: () => React.createElement('section', { 'data-name': name }) }));
}
vi.mock('./landing-page.css', () => ({}));
vi.mock('./heritage-hero.css', () => ({}));

async function render() {
  const { default: LandingPage } = await import('./LandingPage');
  return renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(LandingPage)));
}

describe('landing navigation by platform', () => {
  beforeEach(() => vi.resetModules());

  it('shows the web top navigation and footer on the web', async () => {
    native.value = false;
    const html = await render();
    expect(html).toContain('id="web-nav"');
    expect(html).toContain('id="web-footer"');
  });

  // The APK keeps the bottom tab bar as its only primary navigation.
  it('renders neither the top navigation nor the footer in the APK', async () => {
    native.value = true;
    const html = await render();
    expect(html).not.toContain('id="web-nav"');
    expect(html).not.toContain('id="web-footer"');
    expect(html).toContain('data-name="HeroSection"');
  });
});
