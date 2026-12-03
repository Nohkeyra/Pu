/** Probe readiness without exposing credentials, topology or internal exceptions. */
export async function checkReadiness(probe: () => Promise<unknown>, timeoutMs = 2000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([probe(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Readiness timeout')), timeoutMs);
    })]);
    return true;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface CachedReadinessOptions {
  ttlMs?: number;
  failureTtlMs?: number;
  timeoutMs?: number;
}

/** Coalesce concurrent readiness checks and cache recent results to avoid probing Firestore on every request. */
export function createCachedReadinessCheck(
  probe: () => Promise<unknown>,
  options: CachedReadinessOptions = {},
): (() => Promise<boolean>) & { reset: () => void } {
  const ttlMs = Math.max(0, options.ttlMs ?? 15_000);
  const failureTtlMs = Math.max(0, options.failureTtlMs ?? 5_000);
  const timeoutMs = options.timeoutMs ?? 2000;

  let cachedValue: boolean | null = null;
  let expiresAt = 0;
  let inFlight: Promise<boolean> | null = null;

  const check = async (): Promise<boolean> => {
    const now = Date.now();
    if (cachedValue !== null && now < expiresAt) {
      return cachedValue;
    }
    if (inFlight) {
      return inFlight;
    }

    inFlight = checkReadiness(probe, timeoutMs)
      .then((ready) => {
        cachedValue = ready;
        expiresAt = Date.now() + (ready ? ttlMs : failureTtlMs);
        return ready;
      })
      .finally(() => {
        inFlight = null;
      });

    return inFlight;
  };

  check.reset = () => {
    cachedValue = null;
    expiresAt = 0;
    inFlight = null;
  };

  return check;
}
