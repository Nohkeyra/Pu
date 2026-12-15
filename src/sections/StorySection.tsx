import React from 'react';
import { BadgeCheck, Sparkles } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import ResponsiveImage from '@/components/ui/ResponsiveImage';

/** Our Story (AIDesigner reference): portrait photo with a glass badge, the
 *  shared section header, three paragraphs and a stat strip. */
const StorySection = React.memo(() => {
  const { t } = useLanguage();

  // 4.9 is the owner-confirmed Google rating; its label carries the source and month.
  const STATS = [
    { number: '1986', label: t('established') },
    { number: '40+', label: t('years_service') },
    { number: '4.9', label: t('star_rating') },
  ];

  return (
    <section id="story" tabIndex={-1} className="landing-story">
      <div className="content-container landing-story-grid">
        <div className="landing-story-media">
          <div className="landing-story-photo">
            <ResponsiveImage
              src="/assets/venue/story-interior.jpg"
              alt={t('story_photo_alt')}
              aspectRatio="4/5"
              width={640}
              height={800}
              objectFit="cover"
              containerClassName="w-full h-full"
            />
            <div className="landing-story-badge">
              <span className="landing-story-badge-icon" aria-hidden="true">
                <BadgeCheck size={24} />
              </span>
              <span>
                <strong>{t('story_badge_title')}</strong>
                <small>{t('story_badge_sub')}</small>
              </span>
            </div>
          </div>
          <div className="landing-story-offset" aria-hidden="true" />
        </div>

        <div className="landing-story-copy">
          <p className="landing-eyebrow landing-eyebrow-icon">
            <Sparkles size={14} aria-hidden="true" />
            <span>{t('our_story')} — 1986</span>
          </p>
          <h2 className="landing-section-title">{t('story_title')}</h2>
          <div className="landing-story-body">
            <p>{t('story_p1')}</p>
            <p>{t('story_p2')}</p>
            <p>{t('story_p3')}</p>
          </div>
          <dl className="landing-stat-strip" aria-label={t('story_stats_label')}>
            {STATS.map((stat) => (
              <div key={stat.number}>
                <dt>{stat.label}</dt>
                <dd>{stat.number}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
});

export default StorySection;
