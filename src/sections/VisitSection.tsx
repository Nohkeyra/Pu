import React from 'react';
import { ArrowUpRight, Clock, Mail, MapPin, Phone } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import ResponsiveImage from '@/components/ui/ResponsiveImage';
import { RESTORAN_CONTACT } from '@/constants/contact';
import { MAPS_DIRECTIONS_URL, MAPS_EMBED_URL } from '@/constants/maps';

/** Visit Us (AIDesigner reference): an info card with directions beside the
 *  exterior photo and the live Google map. Photo captions sit below the photo. */
const VisitSection = React.memo(() => {
  const { t } = useLanguage();

  return (
    <section id="visit" tabIndex={-1} className="landing-visit">
      <div className="content-container">
        <header className="landing-section-heading">
          <div>
            <p className="landing-eyebrow">{t('visit_eyebrow')}</p>
            <h2 className="landing-section-title">{t('visit_title')}</h2>
            <p className="landing-section-lede">{t('visit_lede')}</p>
          </div>
        </header>

        <div className="landing-visit-grid">
          <div className="landing-card landing-visit-info">
            <dl>
              <div>
                <dt className="landing-eyebrow landing-eyebrow-icon"><MapPin size={14} aria-hidden="true" />{t('visit_location')}</dt>
                <dd>
                  <a className="landing-visit-link" href={MAPS_DIRECTIONS_URL} target="_blank" rel="noreferrer">{RESTORAN_CONTACT.address}</a>
                </dd>
              </div>
              <div>
                <dt className="landing-eyebrow landing-eyebrow-icon"><Phone size={14} aria-hidden="true" />{t('visit_contact')}</dt>
                <dd>
                  <a className="landing-visit-link" href={`tel:+${RESTORAN_CONTACT.phoneRaw}`}>{t('visit_call_only')}: {RESTORAN_CONTACT.phone}</a><br />
                  <a className="landing-visit-link" href={`https://wa.me/${RESTORAN_CONTACT.whatsappRaw}`} target="_blank" rel="noreferrer">WhatsApp: {RESTORAN_CONTACT.whatsapp}</a>
                </dd>
              </div>
              <div>
                <dt className="landing-eyebrow landing-eyebrow-icon"><Clock size={14} aria-hidden="true" />{t('visit_hours')}</dt>
                <dd>
                  {t('visit_weekdays')}: {RESTORAN_CONTACT.operatingHours.weekdays}<br />
                  {t('visit_weekend')}: {t('visit_weekend_closed')}
                </dd>
              </div>
              <div>
                <dt className="landing-eyebrow landing-eyebrow-icon"><Mail size={14} aria-hidden="true" />{t('visit_email')}</dt>
                <dd>
                  <a className="landing-visit-link" href={`mailto:${RESTORAN_CONTACT.email}`}>{RESTORAN_CONTACT.email}</a>
                </dd>
              </div>
            </dl>
            <a href={MAPS_DIRECTIONS_URL} target="_blank" rel="noreferrer" className="landing-button-gold">
              {t('visit_directions')}
              <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          </div>

          <div className="landing-visit-media">
            <figure className="landing-card landing-visit-photo">
              <div className="landing-visit-photo-frame">
                <ResponsiveImage
                  src="/assets/venue/restoran-exterior.jpg"
                  alt={t('visit_photo_alt')}
                  aspectRatio="16/9"
                  width={800}
                  height={450}
                  objectFit="cover"
                  containerClassName="w-full h-full"
                />
              </div>
              <figcaption className="font-artistic">{t('visit_photo_caption')}</figcaption>
            </figure>
            <div className="landing-card landing-visit-map">
              <iframe
                src={MAPS_EMBED_URL}
                width="100%"
                height="100%"
                style={{ border: 0 }}
                allowFullScreen={false}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                title={t('visit_map_title')}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});

export default VisitSection;
