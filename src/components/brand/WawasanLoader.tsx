import { useEffect, useState } from 'react';
import { cn, getAssetUrl } from '@/lib/utils';
import { neonLogoSrc } from '@/lib/brandLogo';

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
      src={isLight ? getAssetUrl('/wawasan_logo_pack_light.svg') : neonLogoSrc(size >= 96 ? 'full' : 'mark')}
      alt="Loading"
      draggable={false}
      className={cn('object-contain pointer-events-none select-none', className)}
      style={{ width: size, height: size * (isLight ? 600 / 1000 : 915 / 1088), background: 'transparent' }}
    />
  );
}
