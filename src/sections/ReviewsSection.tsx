import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import ReviewCard from '@/components/marketing/ReviewCard';
import { useLanguage } from '@/context/LanguageContext';
import { GOOGLE_REVIEWS_URL, REVIEWS } from '@/constants/googleReviews';

/** Reviews (AIDesigner reference): header with a count pill and arrows,
 *  then a horizontal scroll-snap row of saved Google excerpts and a link to
 *  every review on Google Maps. No live rating feed. */
const ReviewsSection = React.memo(() => {
  const { t } = useLanguage();
  const trackRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  const updateEdges = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const max = track.scrollWidth - track.clientWidth;
    setEdges({ start: track.scrollLeft <= 4, end: track.scrollLeft >= max - 4 });
  }, []);

  useEffect(() => {
    updateEdges();
    window.addEventListener('resize', updateEdges);
    return () => window.removeEventListener('resize', updateEdges);
  }, [updateEdges]);

  const scrollByCard = (direction: 1 | -1) => {
    const track = trackRef.current;
    const card = track?.querySelector<HTMLElement>('.landing-review-card');
    if (!track || !card) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollBy({ left: direction * (card.offsetWidth + 24), behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <section id="reviews" tabIndex={-1} className="landing-reviews">
      <div className="content-container">
        <header className="landing-section-heading">
          <div>
            <p className="landing-eyebrow">{t('reviews')}</p>
            <h2 className="landing-section-title">{t('what_they_say')}</h2>
            <p className="landing-reviews-note">
              {t('reviews_disclaimer')}{' '}
              <a className="landing-reviews-link" href={GOOGLE_REVIEWS_URL} target="_blank" rel="noopener noreferrer">
                {t('reviews_read_all_on_google')}
              </a>
            </p>
          </div>
          <div className="landing-reviews-controls">
            <span className="landing-pill">
              <strong>{REVIEWS.length}</strong> {t('review_excerpts')}
            </span>
            <button type="button" className="landing-round-button" onClick={() => scrollByCard(-1)} disabled={edges.start} aria-label={t('reviews_prev')}>
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <button type="button" className="landing-round-button" onClick={() => scrollByCard(1)} disabled={edges.end} aria-label={t('reviews_next')}>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        </header>
        <div ref={trackRef} className="landing-reviews-track" onScroll={updateEdges}>
          {REVIEWS.map((review) => (
            <ReviewCard key={review.name} {...review} />
          ))}
        </div>
      </div>
    </section>
  );
});

export default ReviewsSection;
