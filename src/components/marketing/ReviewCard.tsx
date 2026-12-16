import { Star } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

interface ReviewCardProps {
  text: string;
  name: string;
  rating: number;
  tag?: string;
  source?: string;
  translated?: boolean;
}

/** Saved review excerpt card (AIDesigner reference). The rating is the one
 *  recorded with the excerpt; the footer states it is a saved excerpt, or that
 *  Google translated it. */
export default function ReviewCard({ text, name, rating, tag, source = 'Google Maps', translated = false }: ReviewCardProps) {
  const { t } = useLanguage();
  return (
    <article className="landing-card landing-review-card">
      <div className="landing-review-top">
        <span className="landing-review-stars" role="img" aria-label={t('review_rating_label').replace('{n}', String(rating))}>
          {Array.from({ length: 5 }).map((_, i) => (
            <Star key={i} size={14} aria-hidden="true" fill={i < rating ? 'currentColor' : 'none'} className={i < rating ? undefined : 'is-empty'} />
          ))}
        </span>
        <span className="landing-review-source">{source}</span>
      </div>
      <blockquote className="landing-review-text">“{text}”</blockquote>
      <footer className="landing-review-author">
        <span className="landing-review-avatar" aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
        <span>
          <strong>{name}</strong>
          <small>{tag ? `${tag} | ` : ''}{t(translated ? 'review_translated_by_google' : 'review_saved_excerpt')}</small>
        </span>
      </footer>
    </article>
  );
}
