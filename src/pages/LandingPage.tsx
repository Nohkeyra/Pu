import { useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { Capacitor } from '@capacitor/core';
import { useNavigate } from 'react-router-dom';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '@/firebaseConfig';
import { useLanguage } from '@/context/LanguageContext';
import { useScrolledMark, useSectionReveal } from '@/hooks/ui/useLandingMotion';
import { CustomerPageHeader } from '@/components/layout/CustomerPageHeader';
import { LandingSectionNav } from '@/components/layout/LandingSectionNav';
import Footer from '@/components/layout/Footer';
import HeroSection from '@/sections/HeroSection';
import StorySection from '@/sections/StorySection';
import DishAssemblySection from '@/sections/DishAssemblySection';
import MenuSection from '@/sections/MenuSection';
import ExperienceSection from '@/sections/ExperienceSection';
import ReviewsSection from '@/sections/ReviewsSection';
import VisitSection from '@/sections/VisitSection';
import './landing-page.css';
import './heritage-hero.css';

export default function LandingPage() {
  const isNative = Capacitor.isNativePlatform();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const page = useRef<HTMLDivElement>(null);
  useSectionReveal(page);
  useScrolledMark(page);
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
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
      <div ref={page} className="landing-page">
        {/* Web only: the APK keeps the bottom tab bar as its only primary navigation, so the
            app header, the section links and the footer never render there. One header serves
            every web page (owner decision K1); the hero keeps the page's visible h1. */}
        {!isNative && (
          <>
            <CustomerPageHeader
              actions={[
                { label: t('customer_start_booking'), onSelect: () => navigate('/order') },
                user
                  ? { label: t('customer_account_details'), onSelect: () => navigate('/profile?tab=profile') }
                  : { label: t('customer_guest_sign_in'), onSelect: () => navigate('/login') },
              ]}
            />
            <LandingSectionNav />
          </>
        )}
        <main id="main-content" tabIndex={-1}>
          <HeroSection />
          {/* Web only: people open the APK to order, not to read the landing. */}
          {!isNative && <DishAssemblySection />}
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
