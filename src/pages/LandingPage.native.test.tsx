import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const native = vi.hoisted(() => ({ value: false }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }));
vi.mock('@/components/layout/CustomerPageHeader', () => ({ CustomerPageHeader: () => React.createElement('header', { id: 'web-nav' }) }));
vi.mock('@/components/layout/LandingSectionNav', () => ({ LandingSectionNav: () => React.createElement('nav', { id: 'section-nav' }) }));
vi.mock('@/firebaseConfig', () => ({ auth: { currentUser: null } }));
vi.mock('firebase/auth', () => ({ onAuthStateChanged: () => () => {} }));
vi.mock('@/context/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('@/components/layout/Footer', () => ({ default: () => React.createElement('footer', { id: 'web-footer' }) }));
for (const name of ['HeroSection', 'DishAssemblySection', 'StorySection', 'MenuSection', 'ExperienceSection', 'ReviewsSection', 'VisitSection']) {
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
    expect(html).toContain('id="section-nav"');
    expect(html).toContain('id="web-footer"');
    expect(html).toContain('data-name="DishAssemblySection"');
  });

  // The APK keeps the bottom tab bar as its only primary navigation.
  it('renders neither the top navigation nor the footer in the APK', async () => {
    native.value = true;
    const html = await render();
    expect(html).not.toContain('id="web-nav"');
    expect(html).not.toContain('id="section-nav"');
    expect(html).not.toContain('id="web-footer"');
    expect(html).not.toContain('data-name="DishAssemblySection"');
    expect(html).toContain('data-name="HeroSection"');
  });
});
