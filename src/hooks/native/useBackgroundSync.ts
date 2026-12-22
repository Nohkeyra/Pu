import { useEffect } from 'react';
import { networkStatusStore } from '@/lib/networkStatusStore';
import { processBackgroundSyncQueue } from '@/lib/indexedDbStorage';
// Shared across StrictMode replays and component remounts.
let syncInFlight: Promise<unknown> | null = null;

export function useBackgroundSync() {
  useEffect(() => {
    let isActive = true;

    // Capacitor and browser can both emit 'online' for one reconnect.
    // The single-flight gate prevents concurrent POSTs for the same queue item.
    const runSync = async () => {
      if (!isActive || syncInFlight || networkStatusStore.getSnapshot() !== true) return;
      const flight = processBackgroundSyncQueue(async (item) => {
          if (!isActive) return 'skip';
          // No feature queues work for background replay today (the old contact
          // inquiry upload had no server route, audit L20). Offline orders still
          // require explicit customer review and confirmation, so leave items be.
          void item;
          return 'unsupported';
      });
      syncInFlight = flight;
      try {
        await flight;
      } finally {
        if (syncInFlight === flight) syncInFlight = null;
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') void runSync();
    };
    document.addEventListener('visibilitychange', onVisible);
    const unsubscribe = networkStatusStore.subscribe(() => {
      if (networkStatusStore.getSnapshot() === true) void runSync();
    });

    // A replay may mount while the previous effect is closing its database.
    // Re-evaluate once that flight finishes instead of waiting for another reconnect.
    const previousFlight = syncInFlight;
    if (previousFlight) void previousFlight.then(runSync, runSync);
    else void runSync();

    return () => {
      isActive = false;
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
}
