import React from 'react';
import { getAssetUrl, HERITAGE_BATIK_PATTERN_URL } from '@/lib/utils';

interface Batik3DMotionProps {
  className?: string;
  imgClassName?: string;
  maxRotation?: number;
  opacity?: number;
  mode?: 'img' | 'background';
  overlayClassName?: string;
  maskImage?: string;
  mixBlendMode?: string;
  backgroundSize?: string;
  backgroundRepeat?: string;
  style?: React.CSSProperties;
  alt?: string;
  src?: string;
  /** 'sync' paints the pattern with the page, for a pattern that was decoded beforehand. */
  decoding?: 'async' | 'sync';
}

export const Batik3DMotion: React.FC<Batik3DMotionProps> = ({
  className = '',
  imgClassName = '',
  opacity,
  mode = 'img',
  overlayClassName = '',
  maskImage,
  mixBlendMode,
  backgroundSize = '240px auto',
  backgroundRepeat = 'repeat',
  style = {},
  alt = 'Batik Pattern Background',
  src,
  decoding = 'async',
}) => {
  const batikUrl = src || getAssetUrl('/assets/heritage/batik_pattern_hd.jpg');

  return (
    <div
      className={`absolute inset-0 overflow-hidden pointer-events-none z-0 ${className}`}
    >
      {mode === 'img' ? (
        <img
          src={batikUrl}
          alt={alt}
          decoding={decoding}
          style={{
            maskImage,
            WebkitMaskImage: maskImage,
            opacity,
            ...style,
          }}
          className={`absolute inset-0 h-full w-full object-cover object-center ${imgClassName}`}
          referrerPolicy="no-referrer"
          onError={(e) => {
            // Fallback to batik_vector_pattern.jpg if primary asset path is unavailable
            const target = e.currentTarget;
            if (!target.src.includes('batik_vector_pattern.jpg')) {
              target.src = HERITAGE_BATIK_PATTERN_URL;
            }
          }}
        />
      ) : (
        <div
          style={{
            backgroundImage: `url(${batikUrl})`,
            backgroundSize,
            backgroundRepeat,
            backgroundPosition: 'center',
            mixBlendMode: mixBlendMode as React.CSSProperties['mixBlendMode'],
            maskImage,
            WebkitMaskImage: maskImage,
            opacity,
            ...style,
          }}
          className={`absolute inset-0 h-full w-full ${imgClassName}`}
        />
      )}
      {overlayClassName && <div className={overlayClassName} />}
    </div>
  );
};
