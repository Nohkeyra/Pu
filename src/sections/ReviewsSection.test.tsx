import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@/context/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));

import ReviewsSection from './ReviewsSection';
import { GOOGLE_REVIEWS_URL, REVIEWS } from '@/constants/googleReviews';

// Owner decision L5: 3–4 verbatim Google reviews about food, service and value.
describe('Google review excerpts', () => {
  it('keeps three or four reviews and none about parking, tickets or settling a bill', () => {
    expect(REVIEWS.length).toBeGreaterThanOrEqual(3);
    expect(REVIEWS.length).toBeLessThanOrEqual(4);
    for (const review of REVIEWS) {
      expect(review.text).not.toMatch(/parking|ticket|payment/i);
    }
  });

  it('quotes each kept review exactly as stored, emoji included', () => {
    expect(REVIEWS.map((review) => review.text)).toContain(
      'I happend to see this restaurant on google map and decided to try, The Food was SO GOOD and even the drink. The price is really cheap def recommended 👌👌',
    );
  });

  it('labels the section as Google excerpts and links to every review on Google Maps', () => {
    const html = renderToStaticMarkup(React.createElement(ReviewsSection));
    expect(GOOGLE_REVIEWS_URL).toBe('https://maps.app.goo.gl/F1aswiA657kzhf298');
    expect(html).toContain(`href="${GOOGLE_REVIEWS_URL}"`);
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('review_excerpts');
    expect(html.match(/<article/g)).toHaveLength(REVIEWS.length);
  });

  it('marks translated reviews as translated by Google and the rest as saved excerpts', () => {
    const html = renderToStaticMarkup(React.createElement(ReviewsSection));
    const translated = REVIEWS.filter((review) => review.translated).length;
    expect(html.split('review_translated_by_google').length - 1).toBe(translated);
    expect(html.split('review_saved_excerpt').length - 1).toBe(REVIEWS.length - translated);
  });
});
