import type { CSSProperties } from 'react';
import { NEON_FLOW_TRANSFORM, neonCore, type NeonFlowPath } from '@/lib/neonFlow';

/** Light running along each tube of the welcome sign, drawn over the 960×960 plate. Mount it to play it. */
export default function NeonFlow({ paths }: { paths: NeonFlowPath[] }) {
  const layer = (key: string, width: number, colour: (p: NeonFlowPath) => string, extra?: Record<string, string | number>) => (
    <g key={key} strokeWidth={width} {...extra}>
      {paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          stroke={colour(p)}
          pathLength={1}
          style={{ '--flow-delay': `${p.delay}ms`, '--flow-duration': `${p.duration}ms` } as CSSProperties}
        />
      ))}
    </g>
  );
  return (
    <svg className="native-welcome__flow" viewBox="0 0 960 960" aria-hidden="true" focusable="false">
      <defs>
        <filter id="native-welcome-flow-glow" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      <g transform={NEON_FLOW_TRANSFORM} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {layer('glow', 13, p => p.color, { filter: 'url(#native-welcome-flow-glow)', opacity: 0.9 })}
        {layer('tube', 6, p => p.color)}
        {layer('core', 2.4, p => neonCore(p.color))}
      </g>
    </svg>
  );
}
