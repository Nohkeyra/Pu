import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig, loadEnv, type Plugin } from "vite"

import tailwindcss from "@tailwindcss/vite"
import { contentSecurityPolicyMeta, findInlineScripts, firebaseAuthDomains, localFirebaseEmulatorBuild } from "./server/contentSecurityPolicy.ts"

/** Production builds carry the Content-Security-Policy as a <meta> right after the charset in
 *  <head>, so Vercel and the APK (which send no page header) enforce the same
 *  policy as Render. Not applied to `npm run dev`. */
function contentSecurityPolicyMetaPlugin(env: Record<string, string | undefined>): Plugin {
  return {
    name: 'wawasan-csp-meta',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inline = findInlineScripts(html);
        if (inline.length > 0) {
          throw new Error(
            `index.html has an inline script, which the Content-Security-Policy blocks. Move it into a file under public/.\n${inline.join('\n')}`
          );
        }
        // Right after <meta charset>: the charset must stay in the first 1024 bytes,
        // and the policy must come before every script and stylesheet.
        const charset = /<meta charset="UTF-8"\s*\/?>/i;
        if (!charset.test(html)) throw new Error('index.html needs <meta charset="UTF-8" /> for the CSP meta tag');
        const policy = contentSecurityPolicyMeta(firebaseAuthDomains(env), localFirebaseEmulatorBuild(env)).replace(/'/g, '&#39;');
        return html.replace(charset, (tag) => `${tag}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      },
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const isProd = mode === 'production' || process.env.NODE_ENV === 'production';
  // The same VITE_FIREBASE_* values src/firebaseConfig.ts is built with.
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };

  return {
    base: '/',
    // Vercel sets VERCEL=1 while it builds; Speed Insights only works there (src/lib/speedInsights.ts).
    define: {
      'import.meta.env.VITE_BUILT_ON_VERCEL': JSON.stringify(process.env.VERCEL === '1' ? 'true' : ''),
    },
  plugins: [
    react({
      jsxRuntime: 'automatic'
    }),
    tailwindcss(),
    contentSecurityPolicyMetaPlugin(env),
  ],
  publicDir: 'public',
  server: {
    port: 3000,
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/server/assets/invoices/**', '**/server-dist/assets/invoices/**'],
    },
    allowedHosts: ['.run.app', 'localhost', '127.0.0.1'],
    hmr: process.env.DISABLE_HMR === 'true' ? false : { overlay: false },
  },
  resolve: {
    alias: {
      "@": path.resolve("./src"),
    },
    dedupe: ["react", "react-dom", "react-router-dom", "react-router"],
  },
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-router-dom",
      "react-router",
      "@radix-ui/react-tooltip",
      "@radix-ui/react-dialog",
      "@radix-ui/react-select",
      "@radix-ui/react-switch",
      "@radix-ui/react-label",
    ],
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    copyPublicDir: true,
    chunkSizeWarningLimit: 1200,
    sourcemap: false,
    minify: 'oxc',
    cssMinify: 'esbuild',
    target: 'esnext',
    cssCodeSplit: true,
    rolldownOptions: {
      onwarn(warning, warn) {
        if (warning.code === 'EVAL' && (warning.id?.includes('node_modules') || warning.id?.includes('eruda'))) {
          return;
        }
        warn(warning);
      },
      output: {
        minify: {
          compress: {
            dropConsole: isProd,
            dropDebugger: isProd,
          },
        },
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('jspdf')) {
              return 'vendor-pdf';
            }
            if (id.includes('maplibre')) {
              return 'vendor-maps';
            }
            // Firebase fine-grained separation
            if (id.includes('firebase/firestore') || id.includes('@firebase/firestore')) {
              return 'vendor-firebase-firestore';
            }
            if (id.includes('firebase') || id.includes('@capacitor-firebase')) {
              return 'vendor-firebase-core';
            }
            // Motion engine separated from auxiliary FX
            if (id.includes('motion')) {
              return 'vendor-motion';
            }
            if (id.includes('gsap') || id.includes('canvas-confetti')) {
              return 'vendor-fx';
            }
            // Date engine separated from root primitives
            if (id.includes('date-fns')) {
              return 'vendor-dates';
            }
            if (id.includes('@radix-ui')) {
              return 'vendor-radix';
            }
            // Native platform & Capacitor bridge plugins
            if (id.includes('@capacitor') || id.includes('capacitor-plugin')) {
              return 'vendor-capacitor';
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/react-router/') ||
              id.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
          }
        },
      },
    },
  },
};
});
