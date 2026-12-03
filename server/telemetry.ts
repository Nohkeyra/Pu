import type { Request, Response, NextFunction } from 'express';

export interface TelemetryEvent {
  level: 'info' | 'warn' | 'error' | 'fatal';
  message: string;
  timestamp: string;
  service: string;
  environment: string;
  requestId?: string;
  path?: string;
  method?: string;
  statusCode?: number;
  error?: {
    name?: string;
    message: string;
    stack?: string;
  };
  metadata?: Record<string, any>;
}

const SENSITIVE_EMAIL_METADATA_KEYS = new Set([
  'email',
  'customeremail',
  'recipient',
  'recipientemail',
  'to',
]);

export function maskEmail(value: unknown): string {
  if (typeof value !== 'string') return '***';
  const trimmed = value.trim();
  if (!trimmed) return '***';
  const atIndex = trimmed.lastIndexOf('@');
  if (atIndex <= 0 || atIndex === trimmed.length - 1) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const maskedLocal = local.length <= 1 ? '*' : `${local[0]}***`;
  return `${maskedLocal}@${domain}`;
}

function sanitizeTelemetryMetadata(metadata?: Record<string, any>): Record<string, any> | undefined {
  if (!metadata || typeof metadata !== 'object') return metadata;
  const sanitized: Record<string, any> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (
      SENSITIVE_EMAIL_METADATA_KEYS.has(key.toLowerCase()) &&
      typeof value === 'string' &&
      value.includes('@')
    ) {
      sanitized[key] = maskEmail(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

class TelemetryService {
  private serviceName = 'restoran-wawasan-backend';
  private environment = process.env.NODE_ENV || 'development';

  public captureException(error: unknown, context: { req?: Request; metadata?: Record<string, any> } = {}): void {
    const errObj = error instanceof Error ? error : new Error(String(error));
    const requestId = context.req ? (context.req as any).requestId || context.req.headers['x-request-id'] : undefined;

    const event: TelemetryEvent = {
      level: 'error',
      message: errObj.message || 'Unknown Server Error',
      timestamp: new Date().toISOString(),
      service: this.serviceName,
      environment: this.environment,
      requestId: typeof requestId === 'string' ? requestId : undefined,
      path: (context.req?.originalUrl || context.req?.url)?.split('?', 1)[0],
      method: context.req?.method,
      error: {
        name: errObj.name,
        message: errObj.message,
        stack: errObj.stack,
      },
      metadata: sanitizeTelemetryMetadata(context.metadata),
    };

    // Output structured JSON log for centralized collectors (Render / CloudWatch / Datadog / Stackdriver)
    console.error('[TELEMETRY_ERROR] %s', JSON.stringify(event));
  }

  public captureBreadcrumb(message: string, metadata?: Record<string, any>): void {
    const event: TelemetryEvent = {
      level: 'info',
      message,
      timestamp: new Date().toISOString(),
      service: this.serviceName,
      environment: this.environment,
      metadata: sanitizeTelemetryMetadata(metadata),
    };
    console.log('[TELEMETRY_LOG] %s', JSON.stringify(event));
  }

  public initProcessHandlers(): void {
    process.on('unhandledRejection', (reason) => {
      this.captureException(reason, {
        metadata: { source: 'unhandledRejection' },
      });
    });

    process.on('uncaughtException', (err) => {
      this.captureException(err, {
        metadata: { source: 'uncaughtException', fatal: true },
      });
      // Allow logs to flush before exiting if critical
      setTimeout(() => process.exit(1), 1000);
    });
  }

  public expressErrorHandler() {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    return (err: any, req: Request, res: Response, _next: NextFunction) => {
      const requestId = (req as any).requestId || req.headers['x-request-id'];
      const statusCode = typeof err?.status === 'number' && err.status >= 400 ? err.status : 500;

      // JSON parser errors can quote the rejected body, so drop their original
      // message and stack before either logging or responding.
      const safeError = err?.type === 'entity.parse.failed' ? new Error('Malformed JSON request.') : err;
      this.captureException(safeError, { req });

      return res.status(statusCode).json({
        success: false,
        // 5xx messages can carry Firestore paths / SMTP / config detail: keep them server-side.
        error: statusCode >= 500 ? 'Internal Server Error' : (safeError?.message || 'Bad Request'),
        requestId,
      });
    };
  }
}

export const telemetry = new TelemetryService();
