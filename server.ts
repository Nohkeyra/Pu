import express from 'express';
import { createServer as createHttpServer } from 'node:http';
import cors from 'cors';
import compression from 'compression';
import dotenv from 'dotenv';
import path from 'path';
import helmet from 'helmet';
import fs from 'fs';
import { randomUUID } from 'crypto';
import rateLimit from 'express-rate-limit';
import { FirestoreDistributedStore, markTrustedWebProxy, rateLimitKeyGenerator } from './server/distributedRateLimit.js';
import { accountOrIpRateLimitKey } from './server/accountRateLimitKey.js';
import { platformOptimizerMiddleware } from './server/platformDetector.js';
import { createCachedReadinessCheck } from './server/services/readiness.js';
import { getFirestore, reconcileAdminClaims } from './server/firebaseAdmin.js';

import authRoutes from './server/routes/authRoutes.js';
import emailCodeRoutes from './server/routes/emailCodeRoutes.js';
import financeEmailRoutes, { startFinanceReminderWorker } from './server/routes/financeEmailRoutes.js';
import { mountBodyParsers } from './server/bodyParsers.js';
import orderRoutes from './server/routes/orderRoutes.js';
import inboxRoutes from './server/routes/inboxRoutes.js';
import orderMessageRoutes from './server/routes/orderMessageRoutes.js';
import menuRoutes from './server/routes/menuRoutes.js';
import menuPictureRoutes from './server/routes/menuPictureRoutes.js';
import { removeRetiredMenuItems } from './server/services/retiredMenuItems.js';
import { updateKuihPieces } from './server/services/kuihPieces.js';
import updateRoutes from './server/routes/updateRoutes.js';
import invoiceRoutes from './server/routes/invoiceRoutes.js';
import diagnosticRoutes from './server/routes/diagnosticRoutes.js';
import widgetRoutes from './server/routes/widgetRoutes.js';
import imageRoutes, { antiHotlinkGuard } from './server/routes/imageRoutes.js';
import locationRoutes from './server/routes/locationRoutes.js';
import paymentAdviceRoutes from './server/routes/paymentAdviceRoutes.js';
import { mountWawasanMcp } from './server/mcp/index.js';
import { telemetry } from './server/telemetry.js';

import { startOtwWorker } from './server/services/otwOrders.js';
import { startBookingOutboxWorker } from './server/services/bookingOutbox.js';
import { startOwnerExceptionWorker } from './server/services/ownerExceptionAlerts.js';
import { startHealthWatch } from './server/services/healthWatch.js';
import { invoiceQueue } from './server/services/invoiceQueue.js';
import { mountAssetLinks } from './server/assetLinks.js';
import { firebaseAuthDomains, helmetContentSecurityPolicy, PERMISSIONS_POLICY, REFERRER_POLICY } from './server/contentSecurityPolicy.js';
import { usesLocalFirebaseEmulators } from './server/config.js';

dotenv.config();

// Centralized telemetry initialization for unhandled rejections and exceptions
telemetry.initProcessHandlers();

const ALLOWED_ORIGINS = [
  'https://restoran-wawasan-bio.onrender.com',
  'https://wawasanhub.vercel.app',
  'https://restoran-wawasan.web.app',
  'https://restoran-wawasan.firebaseapp.com',
  'http://localhost:3000',
  'http://localhost:5173',
  'capacitor://localhost',
  'http://localhost',
  'https://localhost',
  ...(process.env.ADDITIONAL_ALLOWED_ORIGINS
    ? process.env.ADDITIONAL_ALLOWED_ORIGINS.split(',').map(s => s.trim()).filter(Boolean)
    : []),
];

function isAllowedOrigin(origin: string): boolean {
  if (!origin) return true;
  if (ALLOWED_ORIGINS.includes(origin)) return true;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  const hostname = parsed.hostname.toLowerCase();

  // SECURITY FIX: Removed broad .google.com / .web.app / .firebaseapp.com wildcards
  // that allowed any subdomain (including attacker-owned ones) to bypass CORS.
  const ALLOWED_HOSTS = new Set([
    'aistudio.google.com',
    'ai.studio',
  ]);

  if (ALLOWED_HOSTS.has(hostname)) return true;

  // Any-port localhost is a development convenience only. In production a page served from
  // a visitor's own machine must not pass CORS; the exact origins the APK and local
  // tooling need are already listed in ALLOWED_ORIGINS above.
  if (process.env.NODE_ENV !== 'production' && (hostname === 'localhost' || hostname === '127.0.0.1')) {
    return true;
  }

  // S-6 fix: *.onrender.com and *.run.app wildcards removed — any attacker-controlled
  // subdomain on those shared platforms would otherwise satisfy the CORS check.
  // Only the specific production hostname is trusted.
  if (hostname === 'restoran-wawasan-bio.onrender.com') return true;

  if (hostname.endsWith('.aistudio.google.com')) return true;

  return false;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
    const requestId = (req.headers['x-request-id'] as string) || randomUUID();
    (req as any).requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
  });

  app.use(compression() as any);
  // Render, Cloud Run (K_SERVICE), and AI Studio preview (APPLET_ID) sit behind
  // a managed ingress proxy. Direct and self-hosted listeners ignore forwarded
  // addresses unless TRUSTED_PROXY_ADDRESSES names their trusted proxy peers.
  const trustedProxyAddresses = process.env.TRUSTED_PROXY_ADDRESSES?.split(',').map(address => address.trim()).filter(Boolean);
  const isManagedProxyHost =
    process.env.RENDER === 'true' ||
    Boolean(process.env.K_SERVICE) ||
    Boolean(process.env.APPLET_ID);
  app.set(
    'trust proxy',
    trustedProxyAddresses?.length ? trustedProxyAddresses : isManagedProxyHost ? 1 : false
  );
  // Requests through the Vercel web rewrite carry WEB_PROXY_SECRET; only those
  // may name the visitor's address one hop further back.
  app.use(markTrustedWebProxy);

  app.use(platformOptimizerMiddleware);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      // Production: no inline script, no eval (server/contentSecurityPolicy.ts).
      contentSecurityPolicy: helmetContentSecurityPolicy({
        production: process.env.NODE_ENV === 'production',
        authDomains: firebaseAuthDomains(process.env),
        aiStudioPreview: Boolean(process.env.APPLET_ID),
        localFirebaseEmulators: usesLocalFirebaseEmulators,
      }),
      referrerPolicy: { policy: REFERRER_POLICY },
      xFrameOptions: false,
    })
  );
  app.use((_req: express.Request, res: express.Response, next: express.NextFunction) => {
    res.setHeader('Permissions-Policy', PERMISSIONS_POLICY);
    next();
  });

  app.use(
    cors({
      origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
        if (!origin || isAllowedOrigin(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );

  const apiLimiter = rateLimit({
    windowMs: 60_000,
    max: 120,
    keyGenerator: accountOrIpRateLimitKey,
  });
  app.use('/api/', apiLimiter);


  mountBodyParsers(app);

  const mcpLimiter = rateLimit({
    windowMs: 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: rateLimitKeyGenerator,
  });
  app.use(['/mcp', '/oauth'], mcpLimiter);
  mountWawasanMcp(app);

  // Anti-hotlink protection for static images
  app.use(antiHotlinkGuard);

  // Liveness for hosting probes; do not cause restarts during Firestore outages.
  app.get(['/health', '/healthz'], (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ status: 'ok' });
  });
  const readinessLimiter = rateLimit({
    windowMs: 60_000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: rateLimitKeyGenerator,
    message: {
      status: 'unavailable',
      database: { status: 'disconnected' },
      error: 'Too many readiness checks. Please try again later.',
    },
  });
  const checkFirestoreReadiness = createCachedReadinessCheck(
    () => getFirestore().collection('meta').limit(1).get(),
  );

  // Readiness for clients and operators: verify the actual backing store with caching and per-IP throttling.
  app.get(['/readyz', '/api/health'], readinessLimiter, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ready = await checkFirestoreReadiness();
    return res.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'unavailable',
      database: { status: ready ? 'connected' : 'disconnected' },
    });
  });

  mountAssetLinks(app);

  app.get('/', (_req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      const distPath = fs.existsSync(path.join(process.cwd(), 'dist', 'client'))
        ? path.join(process.cwd(), 'dist', 'client')
        : path.join(process.cwd(), 'dist');
      const indexPath = fs.existsSync(path.join(distPath, 'index.html'))
        ? path.join(distPath, 'index.html')
        : path.join(process.cwd(), 'dist', 'index.html');

      if (fs.existsSync(indexPath)) {
        return res.sendFile(indexPath);
      }
    }

    next();
  });

  // Route handlers (exact paths mapped inside routers)
  app.use('/api', authRoutes);
  app.use('/api', emailCodeRoutes);
  app.use('/api', financeEmailRoutes);
  app.use('/api', orderRoutes);
  app.use('/api', inboxRoutes);
  app.use('/api', orderMessageRoutes);
  app.use('/api', menuRoutes);
  app.use('/api', menuPictureRoutes);
  app.use('/api', updateRoutes);
  app.use('/api', invoiceRoutes);
  app.use('/api', diagnosticRoutes);
  app.use('/api', widgetRoutes);
  app.use('/api', imageRoutes);
  app.use('/api', locationRoutes);
  app.use('/api', paymentAdviceRoutes);

  app.use('/api', (req: express.Request, res: express.Response) => {
    const requestId = (req as any).requestId || req.headers['x-request-id'];
    return res.status(404).json({
      success: false,
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
      requestId
    });
  });

  const server = createHttpServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        // Share the HTTP port so preview proxies do not need a second WS port.
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const clientSubDir = path.join(process.cwd(), 'dist', 'client');
    const distPath = fs.existsSync(path.join(clientSubDir, 'index.html'))
      ? clientSubDir
      : path.join(process.cwd(), 'dist');

    app.use(express.static(distPath, {
      maxAge: '1y',
      immutable: true,
      setHeaders: (res: any, filePath: string) => {
        if (filePath.endsWith('.html') || ['sw.js', 'manifest.webmanifest', 'theme-boot.js'].includes(path.basename(filePath))) {
          res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        }
      }
    }));
    app.get('/{*splat}', (req: any, res: any) => {
      if (req.path.startsWith('/api')) {
        return res.status(404).json({ error: 'API endpoint not found' });
      }
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      const indexPath = fs.existsSync(path.join(distPath, 'index.html'))
        ? path.join(distPath, 'index.html')
        : path.join(process.cwd(), 'dist', 'index.html');
      res.sendFile(indexPath);
    });
  }

  // Centralized telemetry error handler
  app.use(telemetry.expressErrorHandler());

  server.on('error', (err) => {
    telemetry.captureException(err, {
      metadata: { source: 'httpServer', port: PORT, fatal: true },
    });
    process.exit(1);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${PORT}`);
  });

  invoiceQueue.service.startBackgroundWorker();
  FirestoreDistributedStore.startPeriodicCleanup();
  // ADMIN_EMAILS is the only source of the admin role. Copy it onto the Firebase accounts
  // (and take it off removed ones) on every start; on Render an env change redeploys.
  void reconcileAdminClaims()
    .then((result) => console.log('[Admin Roles] Reconciled with ADMIN_EMAILS:', result))
    .catch((err) => telemetry.captureException(err, { metadata: { source: 'reconcileAdminClaims' } }));
  // One-time removal of menu items the owner took off; a marker stops it running again.
  void removeRetiredMenuItems(getFirestore())
    .then((removed) => { if (removed.length) console.log('[Menu] Removed retired items:', removed); })
    .catch((err) => telemetry.captureException(err, { metadata: { source: 'removeRetiredMenuItems' } }));
  // One-time: Kuih Muih Campur is RM 3.50 for 2 pieces; a marker stops it running again.
  void updateKuihPieces(getFirestore())
    .then((updated) => { if (updated.length) console.log('[Menu] Kuih priced for 2 pieces:', updated); })
    .catch((err) => telemetry.captureException(err, { metadata: { source: 'updateKuihPieces' } }));
  const stopOtwWorker = startOtwWorker();
  const stopBookingWorker = startBookingOutboxWorker();
  const stopOwnerAlerts = startOwnerExceptionWorker();
  // Only the real server looks at itself; a preview or a test would alert about its own gaps.
  const stopHealthWatch = process.env.RENDER === 'true' ? startHealthWatch() : () => {};
  const stopFinanceReminders = startFinanceReminderWorker();
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    stopOtwWorker();
    stopBookingWorker();
    stopOwnerAlerts();
    stopHealthWatch();
    stopFinanceReminders();
    invoiceQueue.service.stopBackgroundWorker();
    FirestoreDistributedStore.stopPeriodicCleanup();
    const forceExitTimer = setTimeout(() => process.exit(0), 5000);
    forceExitTimer.unref?.();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  telemetry.captureException(err, {
    metadata: { source: 'startServer', fatal: true },
  });
  process.exit(1);
});
