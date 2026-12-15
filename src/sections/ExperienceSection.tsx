import React from 'react';
import { CookingPot, Heart, Sparkles, Wallet } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const PRINCIPLES = [
  { id: 'clean', icon: Sparkles, title: 'principle_clean_title', description: 'principle_clean_desc' },
  { id: 'service', icon: Heart, title: 'principle_service_title', description: 'principle_service_desc' },
  { id: 'taste', icon: CookingPot, title: 'principle_taste_title', description: 'principle_taste_desc' },
  { id: 'price', icon: Wallet, title: 'principle_price_title', description: 'principle_price_desc' },
] as const;

/** More Than a Meal (AIDesigner reference): centred header and four cards. */
const ExperienceSection = React.memo(() => {
  const { t } = useLanguage();

  return (
    <section id="experience" tabIndex={-1} className="landing-experience">
      <div className="content-container">
        <header className="landing-section-heading is-centered">
          <div>
            <p className="landing-eyebrow">{t('experience_title')}</p>
            <h2 className="landing-section-title">{t('more_than_meal')}</h2>
            <p className="landing-section-lede">{t('experience_p1')}</p>
          </div>
        </header>
        <ul className="landing-experience-grid">
          {PRINCIPLES.map(({ id, icon: Icon, title, description }) => (
            <li key={id} className="landing-card landing-experience-card">
              <span className="landing-icon-circle" aria-hidden="true">
                <Icon size={20} />
              </span>
              <h3>{t(title)}</h3>
              <p>{t(description)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
});

export default ExperienceSection;
