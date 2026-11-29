import { useEffect, useState } from 'react';
import { getAssetUrl, cn } from '@/lib/utils';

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
      src={getAssetUrl(isLight ? '/wawasan_logo_pack_light.svg' : '/wawasan_logo_pack.svg')}
      alt="Loading"
      draggable={false}
      className={cn('object-contain pointer-events-none select-none', className)}
      style={{ width: size, height: size * (600 / 1000), background: 'transparent' }}
    />
  );
}
