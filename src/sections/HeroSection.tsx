import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Star } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { Batik3DMotion } from '@/components/brand/Batik3DMotion';
import { HERITAGE_BATIK_PATTERN_URL } from '@/lib/utils';

const QUICK_LINKS = [
  { id: 'menu', href: '#menu', title: 'landing_quick_menu_title', description: 'landing_quick_menu_desc' },
  { id: 'order', href: '/order', title: 'landing_quick_order_title', description: 'landing_quick_order_desc' },
  { id: 'visit', href: '#visit', title: 'landing_quick_visit_title', description: 'landing_quick_visit_desc' },
] as const;

/** Centred hero from the AIDesigner reference: eyebrow pill, Uncial wordmark,
 *  two actions and three numbered quick-link cards over static batik. */
const HeroSection = React.memo(() => {
  const { t } = useLanguage();
  const reduceMotion = useReducedMotion();
  return (
    <section
      className="landing-hero heritage-hero"
      aria-labelledby="landing-brand-title"
    >
      <div className="heritage-hero-scene" aria-hidden="true">
        <div className="heritage-hero-artwork">
          <Batik3DMotion
            mode="img"
            src={HERITAGE_BATIK_PATTERN_URL}
            alt=""
            imgClassName="heritage-hero-batik-image"
          />
        </div>
        <div className="heritage-hero-glow" />
        <div className="heritage-hero-dissolve" />
      </div>

      <motion.div
        className="content-container heritage-hero-content"
        initial={false}
      >
        <p className="heritage-hero-eyebrow">
          <Star size={14} fill="currentColor" aria-hidden="true" />
          <span>{t('hero_eyebrow')}</span>
        </p>
        <motion.h1
          initial={reduceMotion ? false : { clipPath: 'inset(0 0 100% 0)', opacity: 0 }}
          animate={{ clipPath: 'inset(0 0 0% 0)', opacity: 1 }}
          transition={{ duration: reduceMotion ? 0 : 0.4, ease: 'easeOut' }}
          id="landing-brand-title"
          className="font-artistic heritage-hero-title"
        >
          {t('hero_title') || 'Restoran Wawasan'}
        </motion.h1>
        <motion.p className="heritage-hero-description" initial={reduceMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduceMotion ? 0 : 0.22 }}>
          {t('hero_description')}
        </motion.p>
        <div className="heritage-hero-actions">
          {/* Ordering is the business action, so it is the one filled button (UI review 2026-12-18, item 3). */}
          <Link to="/order" className="heritage-hero-action heritage-hero-action-primary">
            <span>{t('order_catering_btn')}</span>
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <a href="#menu" className="heritage-hero-action heritage-hero-action-secondary">
            <span>{t('explore_menu_btn')}</span>
          </a>
        </div>
      </motion.div>

      <nav className="content-container landing-quick-links" aria-label={t('landing_quick_label')}>
        {QUICK_LINKS.map(({ id, href, title, description }, index) => {
          const content = (
            <>
              <span className="landing-quick-link-top">
                <span className="landing-quick-link-number">0{index + 1}</span>
                <ArrowUpRight className="landing-quick-link-arrow" size={18} aria-hidden="true" />
              </span>
              <span className="landing-quick-link-copy">
                <strong>{t(title)}</strong>
                <span>{t(description)}</span>
              </span>
            </>
          );
          return href.startsWith('#') ? (
            <a className="landing-quick-link" href={href} key={id}>{content}</a>
          ) : (
            <Link className="landing-quick-link" to={href} key={id}>{content}</Link>
          );
        })}
      </nav>

      <a href="#menu" className="heritage-hero-scroll-hint">
        <span>{t('scroll_explore')}</span>
        <span aria-hidden="true" className="heritage-hero-scroll-line" />
      </a>
    </section>
  );
});

export default HeroSection;
