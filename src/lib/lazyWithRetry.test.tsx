import { Suspense } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { lazyWithRetry, rememberLoadedModule } from './lazyWithRetry';

const render = (chunk: string) => {
  const Page = lazyWithRetry(() => Promise.resolve({ default: () => <p>page</p> }), chunk);
  return renderToStaticMarkup(<Suspense fallback={<p>loader</p>}><Page /></Suspense>);
};

describe('a lazy page', () => {
  it('shows the loader while its module is still to come', () => {
    expect(render('NotYetLoaded')).toContain('loader');
  });

  it('is in the first render when its module was loaded beforehand', () => {
    rememberLoadedModule('AlreadyLoaded', { default: () => <p>page</p> });
    expect(render('AlreadyLoaded')).not.toContain('loader');
    expect(render('AlreadyLoaded')).toContain('page');
  });
});
