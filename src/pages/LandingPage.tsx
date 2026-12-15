import { useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { Capacitor } from '@capacitor/core';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import HeroSection from '@/sections/HeroSection';
import StorySection from '@/sections/StorySection';
import MenuSection from '@/sections/MenuSection';
import ExperienceSection from '@/sections/ExperienceSection';
import ReviewsSection from '@/sections/ReviewsSection';
import VisitSection from '@/sections/VisitSection';
import './landing-page.css';
import './heritage-hero.css';

export default function LandingPage() {
  const isNative = Capacitor.isNativePlatform();
  useEffect(() => {
    const previous = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches
      ? 'auto'
      : 'smooth';
    return () => {
      document.documentElement.style.scrollBehavior = previous;
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="landing-page">
        {/* Web only: the APK keeps the bottom tab bar as its only primary
            navigation, so the landing top navigation and footer never render there. */}
        {!isNative && <Header variant="default" />}
        <main id="main-content" tabIndex={-1}>
          <HeroSection />
          <MenuSection />
          <div className="landing-heritage-rule batik-container" aria-hidden="true" />
          <StorySection />
          <ExperienceSection />
          <ReviewsSection />
          <VisitSection />
        </main>
        {!isNative && <Footer />}
      </div>
    </MotionConfig>
  );
}
