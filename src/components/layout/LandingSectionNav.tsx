import { useEffect, useRef } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useCurrentSection } from '@/hooks/ui/useLandingMotion';

const SECTIONS = ['menu', 'story', 'experience', 'reviews', 'visit'] as const;

/**
 * In-page links to the landing's own sections (owner decision K1, 2026-12-15). The primary
 * navigation lives in the shared app header; this row only moves within the page.
 */
export function LandingSectionNav() {
  const { t } = useLanguage();
  const current = useCurrentSection(SECTIONS);
  const list = useRef<HTMLUListElement>(null);

  // On a narrow screen the row scrolls sideways: keep the current link in it. The row is scrolled
  // itself, never the page.
  useEffect(() => {
    const row = list.current;
    const link = row?.querySelector<HTMLElement>('[aria-current]');
    if (!row || !link || row.scrollWidth <= row.clientWidth) return;
    row.scrollTo({ left: link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2 });
  }, [current]);

  return (
    <nav aria-label={t('landing_sections_label')} className="landing-section-nav">
      <ul ref={list} className="landing-section-nav-list">
        {SECTIONS.map(id => (
          <li key={id}>
            <a href={`#${id}`} className="landing-section-nav-link" aria-current={current === id ? 'true' : undefined}>{t(id)}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
