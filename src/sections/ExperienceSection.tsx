import React, { useId } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { motion } from 'motion/react';
import BatikParallaxContainer from '@/components/brand/BatikParallaxContainer';

type IconProps = {
  className?: string;
};

const CleanlinessIcon: React.FC<IconProps> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"
      stroke="var(--principle-icon-sparkle)"
    />
    <path d="M20 3v4" stroke="var(--principle-icon-sparkle-twinkle)" />
    <path d="M22 5h-4" stroke="var(--principle-icon-sparkle-twinkle)" />
    <path d="M4 17v2" stroke="var(--principle-icon-sparkle-twinkle)" />
    <path d="M5 18H3" stroke="var(--principle-icon-sparkle-twinkle)" />
  </svg>
);

const ServiceIcon: React.FC<IconProps> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"
      stroke="var(--principle-icon-heart)"
    />
  </svg>
);

const TasteIcon: React.FC<IconProps> = ({ className }) => {
  const gradientId = useId();
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="12" y1="3" x2="12" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--principle-icon-flame-tip)" />
          <stop offset="100%" stopColor="var(--principle-icon-flame-base)" />
        </linearGradient>
      </defs>
      <path
        d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"
        stroke={`url(#${gradientId})`}
      />
    </svg>
  );
};

const AffordableIcon: React.FC<IconProps> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M11 14h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 16"
      stroke="var(--principle-icon-hand)"
    />
    <path
      d="m7 20 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"
      stroke="var(--principle-icon-hand)"
    />
    <path d="m2 15 6 6" stroke="var(--principle-icon-hand)" />
    <path
      d="M19.5 8.5c.7-.7 1.5-1.6 1.5-2.7A2.73 2.73 0 0 0 16 4a2.78 2.78 0 0 0-5 1.8c0 1.2.8 2 1.5 2.8L16 12Z"
      stroke="var(--principle-icon-heart)"
    />
  </svg>
);

const PRINCIPLES = [
  {
    icon: CleanlinessIcon,
    name: 'Cleanliness',
    malayName: 'Kebersihan',
    descriptionEn: 'Impeccable standards in every corner. A spotless environment for your dining comfort.',
    descriptionBm: 'Standard tanpa cela di setiap sudut. Persekitaran yang bersih untuk keselesaan menjamu selera anda.',
  },
  {
    icon: ServiceIcon,
    name: 'Excellent Service',
    malayName: 'Servis Terbaik',
    descriptionEn: 'Warm, attentive hospitality that makes every guest feel like family.',
    descriptionBm: 'Layanan yang mesra dan penuh perhatian yang membuatkan setiap tetamu merasa seperti keluarga.',
  },
  {
    icon: TasteIcon,
    name: 'Lasting Taste',
    malayName: 'Rasa Kekal',
    descriptionEn: 'Recipes perfected over decades, delivering unforgettable flavors in every bite.',
    descriptionBm: 'Resipi yang disempurnakan berdekad-dekad lamanya, memberikan rasa yang tidak dapat dilupakan.',
  },
  {
    icon: AffordableIcon,
    name: 'Affordable Prices',
    malayName: 'Harga Berpatutan',
    descriptionEn: 'Exceptional quality at prices that welcome everyone — from ministers to families.',
    descriptionBm: 'Kualiti luar biasa pada harga yang mengalu-alukan semua orang — dari menteri hingga keluarga.',
  },
];

const ExperienceSection = React.memo(() => {
  const { language, t } = useLanguage();

  const headerVariants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: 0.12,
      },
    },
  };

  const headerItemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] },
    },
  };

  const gridVariants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: 0.12,
      },
    },
  };

  const cardVariants = {
    hidden: { opacity: 0, y: 30 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.8, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] },
    },
  };

  return (
    <section id="experience" tabIndex={-1} className="section-padding bg-cream dark:bg-background relative overflow-hidden">
      <div className="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      {/* Subtle parallax batik motif creating depth as user scrolls through dining heritage pillars */}
      <BatikParallaxContainer
        className="pointer-events-none absolute inset-0 z-0"
        opacity={0.05}
        speed={0.14}
      />
      <div className="content-container relative z-10">
        
        <motion.div 
          variants={headerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="text-center mb-20"
        >
          <motion.div variants={headerItemVariants} className="flex justify-center mb-4">
            <div className="section-subtitle-artistic">
              {t('experience_title')}
            </div>
          </motion.div>
          <motion.h2 variants={headerItemVariants} className="section-title-artistic">
            {t('more_than_meal')}
          </motion.h2>
          <motion.p variants={headerItemVariants} className="font-body text-lg text-deep-forest/70 leading-relaxed max-w-[600px] mx-auto font-light">
            {t('experience_p1')}
          </motion.p>
        </motion.div>

        <motion.div 
          variants={gridVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6"
        >
          {PRINCIPLES.map((p) => {
            const Icon = p.icon;
            return (
              <motion.div 
                key={p.name} 
                variants={cardVariants}
                className="principle-card group bg-white/95 dark:bg-card/40 backdrop-blur-md rounded-3xl p-8 border border-amber-500/20 dark:border-white/[0.06] hover:border-amber-500/50 shadow-[0_10px_30px_-5px_rgba(246,153,19,0.10)] hover:shadow-[0_22px_45px_-8px_rgba(233,98,18,0.20)] hover:-translate-y-1.5 transition-all duration-500"
              >
                <div className="w-14 h-14 rounded-2xl bg-amber-500/10 dark:bg-white/5 border border-amber-500/25 dark:border-white/10 flex items-center justify-center mb-6 shadow-sm transition-all duration-500">
                  <Icon className="w-6 h-6 transition-colors" />
                </div>
                <h3 className="font-display font-bold text-xl text-deep-forest dark:text-white mb-1">
                  {language === 'bm' ? p.malayName : p.name}
                </h3>
                <p className="text-sm font-body font-normal text-deep-forest/80 dark:text-stone-300 leading-relaxed mt-4">
                  {language === 'bm' ? p.descriptionBm : p.descriptionEn}
                </p>
              </motion.div>
            );
          })}
        </motion.div>
      </div>
    </section>
  );
});

export default ExperienceSection;
