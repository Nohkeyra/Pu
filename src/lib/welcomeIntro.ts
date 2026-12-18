import { NEON_FLOW_POWER_ON_MS } from './neonFlow';

/** If the sign artwork or the tubes are slow, the words still come in by then. */
export const WELCOME_INTRO_FALLBACK_MS = 4000;
/** The lettering lights 378 ms into the ignition; the words start with it. */
const LETTERING_LIGHTS_MS = 380;

/**
 * When the words start: as the sign's lettering lights, which in dark mode is
 * after the neon flow has run its full length along the tubes.
 */
export function welcomeIntroDelay(theme: string, flowOn: boolean): number {
  if (theme !== 'dark') return 0;
  return (flowOn ? NEON_FLOW_POWER_ON_MS : 0) + LETTERING_LIGHTS_MS;
}

interface IntroGate {
  signReady: boolean;
  isLoading: boolean;
  theme: string;
  reducedMotion: boolean;
  flowPathsLoaded: boolean;
  fallback: boolean;
}

/**
 * The words' timing is fixed once, when this turns true. In dark mode it
 * waits for the traced tubes, so the words always follow the neon flow and
 * never start ahead of it.
 */
export function welcomeIntroReady(gate: IntroGate): boolean {
  if (gate.fallback) return true;
  if (!gate.signReady || gate.isLoading) return false;
  if (gate.theme === 'dark' && !gate.reducedMotion) return gate.flowPathsLoaded;
  return true;
}
