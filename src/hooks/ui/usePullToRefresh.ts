import { useState, useEffect, useCallback, useRef } from 'react';
import { triggerSelectionTick } from '@/lib/haptics';

interface UsePullToRefreshProps {
  onRefresh: () => Promise<void>;
  threshold?: number;
  enabled?: boolean;
  /** Maximum clientY allowed to initiate pull-to-refresh. Defaults to full viewport (Infinity). */
  maxHeaderTouchY?: number;
}

export type PullRefreshHandler = () => Promise<void>;

const MIN_REFRESH_VISUAL_MS = 250;
const MAX_REFRESH_WAIT_MS = 10_000;
const TOUCH_SLOP_PX = 6;

const activeRefreshHandlers = new Set<PullRefreshHandler>();
const registryListeners = new Set<() => void>();

function notifyRegistryListeners() {
  registryListeners.forEach((listener) => listener());
}

/**
 * Registers a live-data refresh handler for the currently mounted screen.
 * Only screens that register a handler enable the global pull-to-refresh gesture.
 */
export function useRegisterPullToRefresh(onRefresh: PullRefreshHandler, enabled = true) {
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (!enabled) return;
    const handler: PullRefreshHandler = () => onRefreshRef.current();
    activeRefreshHandlers.add(handler);
    notifyRegistryListeners();
    return () => {
      activeRefreshHandlers.delete(handler);
      notifyRegistryListeners();
    };
  }, [enabled]);
}

export function useHasPullToRefreshHandler(): boolean {
  const [hasHandler, setHasHandler] = useState(() => activeRefreshHandlers.size > 0);

  useEffect(() => {
    const sync = () => setHasHandler(activeRefreshHandlers.size > 0);
    sync();
    registryListeners.add(sync);
    return () => {
      registryListeners.delete(sync);
    };
  }, []);

  return hasHandler;
}

export async function triggerRegisteredPullToRefresh(): Promise<void> {
  const handlers = Array.from(activeRefreshHandlers);
  if (handlers.length === 0) return;

  const minVisualDelay = new Promise<void>((resolve) => {
    setTimeout(resolve, MIN_REFRESH_VISUAL_MS);
  });
  const refreshPromise = Promise.allSettled(handlers.map((fn) => fn()));
  const timeoutGuard = new Promise<void>((resolve) => {
    setTimeout(resolve, MAX_REFRESH_WAIT_MS);
  });

  await Promise.all([
    Promise.race([refreshPromise, timeoutGuard]),
    minVisualDelay,
  ]);
}

function getDocumentScrollTop(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  return window.scrollY || document.documentElement.scrollTop || document.body?.scrollTop || 0;
}

function hasOpenModalOverlay(): boolean {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return false;
  return Boolean(
    document.querySelector('[role="dialog"][data-state="open"], [aria-modal="true"]')
  );
}

export function canStartPullFromTarget(target: EventTarget | null): boolean {
  if (hasOpenModalOverlay()) return false;
  if (typeof document === 'undefined') return true;

  let node = target as HTMLElement | null;
  while (node && node !== document.body && node !== document.documentElement) {
    const tag = node.tagName;
    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      node.getAttribute?.('contenteditable') === 'true' ||
      node.getAttribute?.('role') === 'dialog' ||
      node.getAttribute?.('aria-modal') === 'true' ||
      node.hasAttribute?.('data-pull-refresh-ignore') ||
      node.classList?.contains('leaflet-container')
    ) {
      return false;
    }
    if ((node.scrollTop ?? 0) > 2) {
      return false;
    }
    node = node.parentElement;
  }

  return true;
}

export function usePullToRefresh({
  onRefresh,
  threshold = 80,
  maxHeaderTouchY = Number.POSITIVE_INFINITY,
  enabled = true,
}: UsePullToRefreshProps) {
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const gestureLockRef = useRef<'vertical' | 'horizontal' | null>(null);
  const crossedThresholdRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const isRefreshingRef = useRef(false);
  const isMountedRef = useRef(true);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    isRefreshingRef.current = isRefreshing;
  }, [isRefreshing]);

  const updatePullDistance = useCallback((val: number) => {
    pullDistanceRef.current = val;
    if (isMountedRef.current) setPullDistance(val);
  }, []);

  const disarmGesture = useCallback(() => {
    startYRef.current = null;
    startXRef.current = null;
    gestureLockRef.current = null;
    crossedThresholdRef.current = false;
    if (!isRefreshingRef.current) {
      updatePullDistance(0);
    }
  }, [updatePullDistance]);

  const handleTouchStart = useCallback((e: TouchEvent) => {
    if (isRefreshingRef.current || e.touches.length !== 1) {
      startYRef.current = null;
      startXRef.current = null;
      return;
    }

    if (getDocumentScrollTop() > 2) {
      startYRef.current = null;
      startXRef.current = null;
      return;
    }

    const touch = e.touches[0];
    if (!touch || touch.clientY > maxHeaderTouchY) {
      startYRef.current = null;
      startXRef.current = null;
      return;
    }

    if (!canStartPullFromTarget(e.target)) {
      startYRef.current = null;
      startXRef.current = null;
      return;
    }

    startYRef.current = touch.clientY;
    startXRef.current = touch.clientX;
    gestureLockRef.current = null;
    crossedThresholdRef.current = false;
  }, [maxHeaderTouchY]);

  const handleTouchMove = useCallback((e: TouchEvent) => {
    if (startYRef.current === null || startXRef.current === null || isRefreshingRef.current) return;

    if (e.touches.length !== 1 || getDocumentScrollTop() > 2) {
      disarmGesture();
      return;
    }

    const touch = e.touches[0];
    const dy = touch.clientY - startYRef.current;
    const dx = touch.clientX - startXRef.current;

    if (gestureLockRef.current === null) {
      if (Math.abs(dx) < TOUCH_SLOP_PX && Math.abs(dy) < TOUCH_SLOP_PX) {
        return;
      }
      if (Math.abs(dx) > Math.abs(dy) || dy <= 0) {
        disarmGesture();
        return;
      }
      gestureLockRef.current = 'vertical';
    }

    if (dy <= 0) {
      disarmGesture();
      return;
    }

    const dampedDiff = Math.min(Math.pow(dy, 0.8), threshold * 1.6);
    updatePullDistance(dampedDiff);

    if (dampedDiff > threshold && !crossedThresholdRef.current) {
      crossedThresholdRef.current = true;
      void triggerSelectionTick();
    } else if (dampedDiff <= threshold && crossedThresholdRef.current) {
      crossedThresholdRef.current = false;
    }

    if (dampedDiff > 5 && e.cancelable) {
      e.preventDefault();
    }
  }, [disarmGesture, threshold, updatePullDistance]);

  const handleTouchEnd = useCallback(async () => {
    if (startYRef.current === null) return;

    const currentPull = pullDistanceRef.current;
    startYRef.current = null;
    startXRef.current = null;
    gestureLockRef.current = null;
    crossedThresholdRef.current = false;

    if (currentPull > threshold && !isRefreshingRef.current) {
      isRefreshingRef.current = true;
      if (isMountedRef.current) setIsRefreshing(true);
      updatePullDistance(threshold);
      try {
        await onRefreshRef.current();
      } catch (err) {
        console.warn('[PullToRefresh] Refresh handler failed:', err);
      } finally {
        isRefreshingRef.current = false;
        if (isMountedRef.current) {
          setIsRefreshing(false);
          updatePullDistance(0);
        }
      }
    } else {
      updatePullDistance(0);
    }
  }, [threshold, updatePullDistance]);

  const handleTouchCancel = useCallback(() => {
    disarmGesture();
  }, [disarmGesture]);

  useEffect(() => {
    if (!enabled) {
      disarmGesture();
      return;
    }
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchCancel, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, [enabled, disarmGesture, handleTouchStart, handleTouchMove, handleTouchEnd, handleTouchCancel]);

  return { pullDistance, isRefreshing };
}
