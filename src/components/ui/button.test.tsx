import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from './button';

describe('Button', () => {
  it('styles a link without crashing', () => {
    const markup = renderToStaticMarkup(<Button asChild><a href="tel:+60100000000">Telefon</a></Button>);
    expect(markup).toMatch(/^<a [^>]*href="tel:\+60100000000"[^>]*>Telefon<\/a>$/);
    expect(markup).not.toContain(' disabled=');
  });

  it('shows a spinner and blocks presses while loading', () => {
    const markup = renderToStaticMarkup(<Button isLoading>Simpan</Button>);
    expect(markup).toContain('animate-spin');
    expect(markup).toContain('disabled=""');
  });
});
