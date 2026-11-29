import React from 'react';
import { cn, getAssetUrl } from '@/lib/utils';

export interface BatikParallaxContainerProps {
  className?: string;
  patternClassName?: string;
  patternUrl?: string;
  speed?: number; // relative parallax speed/intensity (default 0.16)
  offsetRange?: [number, number]; // explicit pixel range [min, max]
  opacity?: number;
  direction?: 'vertical' | 'subtle-drift';
  backgroundSize?: string;
  children?: React.ReactNode;
  ariaHidden?: boolean;
  style?: React.CSSProperties;
}

/** Static heritage pattern; legacy props remain compatible during migration. */
export const BatikParallaxContainer: React.FC<BatikParallaxContainerProps> = ({
  className,
  patternClassName,
  patternUrl,
  opacity = 0.05,
  backgroundSize = '160px auto',
  children,
  ariaHidden = true,
  style,
}) => {
  const resolvedPattern = patternUrl || getAssetUrl('/assets/heritage/batik_pattern_hd.jpg');

  return (
    <div
      className={cn('batik-container overflow-hidden', className)}
      aria-hidden={ariaHidden}
      style={style}
      data-testid="batik-parallax-container"
    >
      <div
        style={{
          backgroundImage: `url(${resolvedPattern})`,
          backgroundSize,
          backgroundRepeat: 'repeat',
          backgroundPosition: 'center',
          opacity,
        }}
        className={cn(
          'batik-parallax-layer pointer-events-none absolute inset-0',
          patternClassName
        )}
        data-testid="batik-parallax-layer"
      />
      {children ? <div className="relative z-10 w-full h-full">{children}</div> : null}
    </div>
  );
};

export default BatikParallaxContainer;
