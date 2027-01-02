import { useCallback, useEffect, useRef, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/firebaseConfig';
import { isHiddenFromCustomer } from '@/lib/orderRemoval';
import { sortOrdersByCreatedAt } from '@/lib/orderTimestamp';
import type { Order } from '@/types';

interface CustomerOrdersSnapshot {
  userId: string;
  orders: Order[];
  status: 'loading' | 'ready' | 'error';
}

const emptyOrders: Order[] = [];
const SERVER_CONFIRMATION_TIMEOUT_MS = 8_000;

export function useCustomerOrders(userId: string | undefined) {
  const [snapshot, setSnapshot] = useState<CustomerOrdersSnapshot | null>(null);
  const [attempt, setAttempt] = useState(0);
  const attemptRef = useRef(0);
  const pendingResolversRef = useRef<{ targetAttempt: number; resolve: () => void }[]>([]);

  const resolveUpToAttempt = useCallback((completedAttempt: number) => {
    const remaining: { targetAttempt: number; resolve: () => void }[] = [];
    for (const entry of pendingResolversRef.current) {
      if (entry.targetAttempt <= completedAttempt) {
        entry.resolve();
      } else {
        remaining.push(entry);
      }
    }
    pendingResolversRef.current = remaining;
  }, []);

  const retryOrders = useCallback((): Promise<void> => {
    if (!userId) return Promise.resolve();
    const nextAttempt = attemptRef.current + 1;
    attemptRef.current = nextAttempt;
    setAttempt(nextAttempt);
    return new Promise<void>((resolve) => {
      pendingResolversRef.current.push({ targetAttempt: nextAttempt, resolve });
    });
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setSnapshot(null);
      resolveUpToAttempt(Number.MAX_SAFE_INTEGER);
      return;
    }
    let active = true;
    let status: CustomerOrdersSnapshot['status'] = 'loading';
    let confirmationTimer: ReturnType<typeof setTimeout> | undefined;
    const markUnavailable = () => {
      clearTimeout(confirmationTimer);
      status = 'error';
      setSnapshot(previous => ({
        userId,
        orders: previous?.userId === userId ? previous.orders : emptyOrders,
        status: 'error',
      }));
      resolveUpToAttempt(attempt);
    };
    const waitForServer = () => {
      if (!navigator.onLine) markUnavailable();
      else confirmationTimer ??= setTimeout(markUnavailable, SERVER_CONFIRMATION_TIMEOUT_MS);
    };
    const onOffline = () => {
      if (status === 'loading') markUnavailable();
    };

    setSnapshot(previous => ({
      userId,
      orders: previous?.userId === userId ? previous.orders : emptyOrders,
      status: 'loading',
    }));
    waitForServer();
    window.addEventListener('offline', onOffline);
    const ref = collection(db, 'orders');
    const owner = where('userId', '==', userId);
    // Hidden orders are read too: one whose invoice is still unpaid has to show again.
    const customerOrders = query(ref, owner);
    const unsubscribe = onSnapshot(customerOrders, { includeMetadataChanges: true }, (result) => {
      if (!active) return;
      const orders: Order[] = [];
      result.forEach((document) => {
        const order = document.data() as Order;
        if (!isHiddenFromCustomer(order)) orders.push({ ...order, id: document.id });
      });
      if (result.metadata?.fromCache) {
        if (status === 'ready') status = 'loading';
        if (status === 'loading') waitForServer();
      } else {
        clearTimeout(confirmationTimer);
        confirmationTimer = undefined;
        status = 'ready';
        resolveUpToAttempt(attempt);
      }
      setSnapshot({ userId, orders: sortOrdersByCreatedAt(orders), status });
    }, (error) => {
      if (!active) return;
      console.error('Error fetching customer orders:', error);
      markUnavailable();
    });
    return () => {
      active = false;
      clearTimeout(confirmationTimer);
      window.removeEventListener('offline', onOffline);
      unsubscribe();
      resolveUpToAttempt(attempt);
    };
  }, [userId, attempt, resolveUpToAttempt]);

  const current = snapshot?.userId === userId ? snapshot : null;
  return {
    orders: current?.orders ?? emptyOrders,
    isLoadingOrders: Boolean(userId && (!current || current.status === 'loading')),
    ordersError: current?.status === 'error',
    retryOrders,
  };
}
