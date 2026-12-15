import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import ReviewCard from '@/components/marketing/ReviewCard';
import { useLanguage } from '@/context/LanguageContext';

const REVIEWS = [
  {
    text: "The food is delicious..the fried bananas and banana pancakes are also delicious..the pancakes have less flour & the bananas taste sweet..the food is just like our parents cooked..the prices are reasonable..just parking is a little difficult..just parking on the side of the road..you're out of luck if you get a ticket..hehe..",
    name: 'Miss Sya',
    rating: 5,
    tag: 'Dine-in • Lunch',
    source: 'Google Maps'
  },
  {
    text: "Had a wonderful lunch at Restoran Wawasan Pak Usop! The chicken and catfish were absolutely delicious, and they even treated me to a fresh jackfruit dessert. What impressed me the most was their kindness. When I had a problem with my payment, they simply told me, \"It's okay, just enjoy your meal.\"",
    name: 'hugh ahn',
    rating: 5,
    tag: 'Dine-in • Lunch',
    source: 'Google Maps'
  },
  {
    text: "We came here for breakfast on a friday to try out the mee rebus, but did know that mee rebus is only served on Thursdays. So we had the Soto and nasi lemak, instead... Anyway, it has a great view of Putrajaya Lake.",
    name: 'Rahmah Ramli',
    rating: 4,
    tag: 'Dine-in • Breakfast',
    source: 'Google Maps'
  },
  {
    text: "I happend to see this restaurant on google map and decided to try, The Food was SO GOOD and even the drink. The price is really cheap def recommended 👌👌",
    name: 'Buachompoo Rerksuitthirat',
    rating: 5,
    tag: 'Dine-in • Lunch',
    source: 'Google Maps'
  },
  {
    text: "I ordered Soto Ayam, topped with delicious deep-fried potato dumplings, for RM8.50. It was filled with lots of toppings, including potatoes and kamaboko fish cakes. It's closed on the weekend, so I was glad I went during the only time I could.",
    name: '大渕真志',
    rating: 5,
    tag: 'Dine-in • Soto Ayam',
    source: 'Google Maps'
  },
  {
    text: "Soto Ayam was delicious. The price is really good for the area where is located.",
    name: 'Carol Pitta',
    rating: 5,
    tag: 'Dine-in • Soto Ayam',
    source: 'Google Maps'
  },
  {
    text: "Best to eat here, the food is delicious. Pak Usop is friendly and accommodating. Cheap price is worth it. Can repeat",
    name: 'Sarina Yusuf',
    rating: 5,
    tag: 'Dine-in • Breakfast',
    source: 'Google Maps'
  },
];

/** Reviews (AIDesigner reference): header with a count pill and arrows,
 *  then a horizontal scroll-snap row of saved excerpts. No live rating feed. */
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
            <p className="landing-reviews-note">{t('reviews_disclaimer')}</p>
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
