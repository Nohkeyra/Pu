import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router-dom';
import { ArrowRight, UtensilsCrossed } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { Batik3DMotion } from '@/components/brand/Batik3DMotion';
import { getAssetUrl } from '@/lib/utils';

/** Static full-bleed batik with one-time editorial content reveal. */
const HeroSection = React.memo(() => {
  const { t, language } = useLanguage();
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
            src={getAssetUrl('/assets/heritage/batik_vector_pattern.jpg')}
            alt=""
            imgClassName="heritage-hero-batik-image"
          />
        </div>
        <div className="heritage-hero-dissolve" />
      </div>

      <motion.div
        className="content-container heritage-hero-content"
        initial={false}
      >
        <p className="heritage-hero-eyebrow">{language === 'bm' ? 'KATERING · PAK USOP' : 'CATERING · PAK USOP'}</p>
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
          <a href="#menu" className="heritage-hero-action heritage-hero-action-primary">
            <UtensilsCrossed size={21} aria-hidden="true" />
            <span>{t('explore_menu_btn')}</span>
            <ArrowRight size={19} aria-hidden="true" />
          </a>
          <Link to="/order" className="heritage-hero-action heritage-hero-action-secondary">
            <span>{t('order_catering_btn')}</span>
          </Link>
        </div>
        <a href="#menu" className="heritage-hero-scroll-hint">
          <span aria-hidden="true" className="heritage-hero-scroll-line" />
          <span>{t('scroll_explore')}</span>
        </a>
      </motion.div>
    </section>
  );
});

export default HeroSection;
