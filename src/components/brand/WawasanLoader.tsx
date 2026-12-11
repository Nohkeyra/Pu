import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import BrandLogo from '@/components/brand/BrandLogo';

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
    <span
      className={cn('inline-flex pointer-events-none select-none', className)}
      style={{ width: size, height: size * (isLight ? 600 / 1000 : 995 / 1168), background: 'transparent' }}
    >
      <BrandLogo variant={size >= 96 ? 'full' : 'mark'} lightSrc="/wawasan_logo_pack_light.svg" alt="Loading" className="h-full w-full" />
    </span>
  );
}
