/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'true' only in a build Vercel made (vite.config.ts). */
  readonly VITE_BUILT_ON_VERCEL?: string;
}

declare module 'leaflet';

declare module 'semver' {
  const semver: any;
  export default semver;
  export * from 'semver';
}

declare module 'vitest' {
  export const describe: (name: string, fn: () => void) => void;
  export const it: (name: string, fn: () => void | Promise<void>) => void;
  export const test: (name: string, fn: () => void | Promise<void>) => void;
  export const expect: (actual: any) => any;
  export const vi: any;
  export const beforeEach: (fn: () => void | Promise<void>) => void;
  export const afterEach: (fn: () => void | Promise<void>) => void;
  export const beforeAll: (fn: () => void | Promise<void>) => void;
  export const afterAll: (fn: () => void | Promise<void>) => void;
}
