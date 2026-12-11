import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { brandLogoSrc } from '@/lib/brandLogo';

export interface WawasanLoaderProps {
  size?: number;
  className?: string;
}

function readLightTheme(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('light');
}

export default function WawasanLoader({ size = 64, className }: WawasanLoaderProps) {
  const [isLight, setIsLight] = useState(readLightTheme);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsLight(readLightTheme());
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    sync();
    return () => observer.disconnect();
  }, []);

  return (
    <img
      src={brandLogoSrc(size >= 96 ? 'full' : 'mark', isLight ? 'light' : 'dark')}
      alt="Loading"
      draggable={false}
      className={cn('object-contain pointer-events-none select-none', className)}
      style={{ width: size, height: size * (915 / 1088), background: 'transparent' }}
    />
  );
}
