import express from 'express';
import { verifyAdminToken } from './adminAuth.js';
import { requirePaymentWebhookSecret } from './routes/paymentAdviceRoutes.js';

/** Largest JSON body any caller may send before it has proven who it is. */
export const DEFAULT_JSON_LIMIT = '1mb';

/**
 * Request body parsers. A large body is read only after the caller is checked,
 * so nobody can make the server buffer megabytes without signing in (audit M11).
 * body-parser skips a body that an earlier parser already read, so the route
 * specific parsers below win over the default.
 */
export function mountBodyParsers(app: express.Express): void {
  // PETRONAS collector previews carry up to 20 MB of base64 PDF attachments:
  // check the admin session first, then read the body.
  app.post('/api/admin/invoice-email-preview', verifyAdminToken, express.json({ limit: '30mb' }));
  // A dish picture, already made smaller by the app: the admin first, then the body.
  app.post('/api/admin/menu/pictures', verifyAdminToken, express.json({ limit: '12mb' }));
  // Forwarded payment advice emails can carry long HTML: check the webhook secret first.
  app.post('/api/payments/inbound-advice', requirePaymentWebhookSecret, express.json({ limit: '5mb' }));
  // Booking metadata carries text and meal selections only.
  app.post('/api/orders', express.json({ limit: '128kb' }));
  // A self-test report is a short list of results.
  app.post('/api/diagnostics/reports', express.json({ limit: '16kb' }));
  app.use(express.json({ limit: DEFAULT_JSON_LIMIT }));
  // OAuth token requests from MCP clients use application/x-www-form-urlencoded.
  app.use(express.urlencoded({ extended: false, limit: '50kb' }));
}
