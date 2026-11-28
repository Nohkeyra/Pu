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
import { platformOptimizerMiddleware, detectServerPlatform } from './server/platformDetector.js';
import { getFirestore } from './server/firebaseAdmin.js';

import authRoutes from './server/routes/authRoutes.js';
import orderRoutes from './server/routes/orderRoutes.js';
import menuRoutes from './server/routes/menuRoutes.js';
import updateRoutes from './server/routes/updateRoutes.js';
import invoiceRoutes from './server/routes/invoiceRoutes.js';
import diagnosticRoutes from './server/routes/diagnosticRoutes.js';
import widgetRoutes from './server/routes/widgetRoutes.js';
import imageRoutes, { antiHotlinkGuard } from './server/routes/imageRoutes.js';
import locationRoutes from './server/routes/locationRoutes.js';
import { mountWawasanMcp } from './server/mcp/index.js';
import { telemetry } from './server/telemetry.js';

import { startOtwWorker } from './server/services/otwOrders.js';
import { startBookingOutboxWorker } from './server/services/bookingOutbox.js';
import { invoiceQueue } from './server/services/invoiceQueue.js';

dotenv.config();

// Centralized telemetry initialization for unhandled rejections and exceptions
telemetry.initProcessHandlers();

const ALLOWED_ORIGINS = [
  'https://restoran-wawasan-bio.onrender.com',
  'https://restoran-wawasan.pxxl.click',
  'https://wawasanhub.vercel.app',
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
  app.set('trust proxy', 1);

  app.use(platformOptimizerMiddleware);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'https://apis.google.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
          connectSrc: ["'self'", 'https:', 'wss:', 'ws:'],
          objectSrc: ["'none'"],
          frameAncestors: [
            (req) =>
              (req as any).detectedPlatform === 'google_ai_studio_preview'
                ? "'self' https://aistudio.google.com https://*.aistudio.google.com https://ai.studio https://*.ai.studio https://*.googleusercontent.com https://*.scf.usercontent.goog"
                : "'self'",
          ],
          upgradeInsecureRequests: [],
        },
      },
      xFrameOptions: false,
    })
  );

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

  const apiLimiter = rateLimit({ windowMs: 60_000, max: 120 });
  app.use('/api/', apiLimiter);

  const authLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use(['/api/auth', '/api/admin/login'], authLimiter);

  // Allow up to 20MB base64 PDF supporting attachments for PETRONAS collector previews.
  app.use('/api/admin/invoice-email-preview', express.json({ limit: '30mb' }));
  // SECURITY FIX: Reduced from 50mb to 5mb general limit.
  app.use(express.json({ limit: '5mb' }));
  // OAuth token requests from MCP clients use application/x-www-form-urlencoded.
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));

  const mcpLimiter = rateLimit({
    windowMs: 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use(['/mcp', '/oauth'], mcpLimiter);
  mountWawasanMcp(app);

  // Anti-hotlink protection for static images
  app.use(antiHotlinkGuard);

  const healthCheckHandler = async (req: express.Request, res: express.Response) => {
    const uptime = process.uptime();
    const timestamp = new Date().toISOString();
    const detectedPlatform = (req as any).detectedPlatform || detectServerPlatform(req);

    let dbStatus: 'connected' | 'disconnected' | 'optional' = 'optional';
    let dbError: string | undefined;
    try {
      const db = getFirestore();
      if (db) {
        await Promise.race([
          db.collection('meta').limit(1).get(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Database response timeout')), 2000))
        ]);
        dbStatus = 'connected';
      }
    } catch (err: any) {
      dbStatus = 'disconnected';
      dbError = err?.message || String(err);
    }

    function getDiskStatus() {
      try {
        if (process.platform === 'win32') {
          return { status: 'unsupported', platform: 'win32' };
        }
        const stats = fs.statfsSync('/');
        const total = Number(stats.blocks) * Number(stats.bsize);
        const free  = Number(stats.bavail)  * Number(stats.bsize);
        const used  = total - free;

        if (!Number.isFinite(total) || total <= 0) {
          return { status: 'unavailable' };
        }

        const usedPercentage = Number(((used / total) * 100).toFixed(1));

        return {
          status: usedPercentage > 98 ? 'critical' : usedPercentage > 85 ? 'warning' : 'ok',
          totalBytes: total,
          freeBytes: free,
          usedBytes: used,
          usedPercentage: usedPercentage,
          error: undefined
        };
      } catch (err) {
        return { status: 'error', error: (err as Error).message };
      }
    }
    const diskStatus = getDiskStatus();

    res.status(200).json({
      status: 'ok',
      platform: detectedPlatform,
      service: {
        name: 'restoran-wawasan-backend',
        status: 'running',
        uptime,
        timestamp
      },
      database: {
        status: dbStatus,
        ...(dbError ? { error: dbError } : {})
      },
      disk: diskStatus
    });
  };

  app.get('/health', healthCheckHandler);
  // docker-compose and nginx/nginx.conf probe /healthz; keep both paths answering.
  app.get('/healthz', healthCheckHandler);
  app.get('/api/health', healthCheckHandler);

  // Digital Asset Links for Android App Links & Deep Linking verification
  app.get(['/.well-known/assetlinks.json', '/api/.well-known/assetlinks.json'], (_req: express.Request, res: express.Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    const assetLinksPath = path.join(process.cwd(), 'public', '.well-known', 'assetlinks.json');
    if (fs.existsSync(assetLinksPath)) {
      return res.sendFile(assetLinksPath);
    }
    return res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'com.wawasanpakusop.app',
          sha256_cert_fingerprints: [
            '14:6D:E9:7C:1E:51:B2:7D:66:6A:11:DA:26:FA:F8:78:E8:B8:31:8B:25:A8:1A:EB:6E:CE:C4:4E:91:DE:30:FE',
            'E6:61:C4:6E:47:5D:80:5C:DE:FE:0C:BF:A1:75:E6:E5:5D:69:B3:26:E9:80:FF:99:99:90:7E:AA:C1:25:9A:8F',
          ],
        },
      },
    ]);
  });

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
  app.use('/api', orderRoutes);
  app.use('/api', menuRoutes);
  app.use('/api', updateRoutes);
  app.use('/api', invoiceRoutes);
  app.use('/api', diagnosticRoutes);
  app.use('/api', widgetRoutes);
  app.use('/api', imageRoutes);
  app.use('/api', locationRoutes);

  app.use('/api/*', (req: express.Request, res: express.Response) => {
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
        if (filePath.endsWith('.html') || ['sw.js', 'manifest.webmanifest'].includes(path.basename(filePath))) {
          res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        }
      }
    }));
    app.get('*', (req: any, res: any) => {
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

  const stopOtwWorker = startOtwWorker();
  const stopBookingWorker = startBookingOutboxWorker();
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    stopOtwWorker();
    stopBookingWorker();
    invoiceQueue.service.stopBackgroundWorker();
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
