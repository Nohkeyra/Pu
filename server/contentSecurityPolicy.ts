import type { IncomingMessage } from 'node:http';

/** Origins the web app may show in an iframe. Keep this list short: frame-src
 *  falls back to default-src 'self' when absent, which blocks the Visit map. */
export const FRAME_SOURCES = ["'self'", 'https://www.google.com'] as const;

const AI_STUDIO_FRAME_ANCESTORS =
  "'self' https://aistudio.google.com https://*.aistudio.google.com https://ai.studio https://*.ai.studio https://*.googleusercontent.com https://*.scf.usercontent.goog";

export const contentSecurityPolicyDirectives = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'https://apis.google.com'],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
  imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
  connectSrc: ["'self'", 'https:', 'wss:', 'ws:'],
  frameSrc: [...FRAME_SOURCES],
  objectSrc: ["'none'"],
  frameAncestors: [
    (req: IncomingMessage) =>
      (req as IncomingMessage & { detectedPlatform?: string }).detectedPlatform === 'google_ai_studio_preview'
        ? AI_STUDIO_FRAME_ANCESTORS
        : "'self'",
  ],
  upgradeInsecureRequests: [],
};
