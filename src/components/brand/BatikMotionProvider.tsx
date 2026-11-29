import type { ReactNode } from 'react';
import { useMotionValue } from 'motion/react';
import { BatikMotionContext } from '@/context/batikMotionContext';

/** Compatibility provider: static batik no longer subscribes to device sensors. */
export function BatikMotionProvider({ children }: { children: ReactNode }) {
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  return <BatikMotionContext.Provider value={{ rawX, rawY }}>{children}</BatikMotionContext.Provider>;
}
