import { useLanguage } from '@/context/LanguageContext';

const SECTIONS = ['menu', 'story', 'experience', 'reviews', 'visit'] as const;

/**
 * In-page links to the landing's own sections (owner decision K1, 2026-12-15). The primary
 * navigation lives in the shared app header; this row only moves within the page.
 */
export function LandingSectionNav() {
  const { t } = useLanguage();
  return (
    <nav aria-label={t('landing_sections_label')} className="landing-section-nav">
      <ul className="landing-section-nav-list">
        {SECTIONS.map(id => (
          <li key={id}>
            <a href={`#${id}`} className="landing-section-nav-link">{t(id)}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
