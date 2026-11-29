import { useCallback, useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/firebaseConfig';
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
  const retryOrders = useCallback(() => setAttempt(previous => previous + 1), []);

  useEffect(() => {
    if (!userId) {
      setSnapshot(null);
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
    const customerOrders = import.meta.env.VITE_FIRESTORE_ORDER_VISIBILITY_READY === 'true'
      ? query(ref, owner, where('deletedByUser', '==', false))
      : query(ref, owner);
    const unsubscribe = onSnapshot(customerOrders, { includeMetadataChanges: true }, (result) => {
      if (!active) return;
      const orders: Order[] = [];
      result.forEach((document) => {
        const order = document.data() as Order;
        if (!order.deletedByUser) orders.push({ ...order, id: document.id });
      });
      if (result.metadata?.fromCache) {
        if (status === 'ready') status = 'loading';
        if (status === 'loading') waitForServer();
      } else {
        clearTimeout(confirmationTimer);
        confirmationTimer = undefined;
        status = 'ready';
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
    };
  }, [userId, attempt]);

  const current = snapshot?.userId === userId ? snapshot : null;
  return {
    orders: current?.orders ?? emptyOrders,
    isLoadingOrders: Boolean(userId && (!current || current.status === 'loading')),
    ordersError: current?.status === 'error',
    retryOrders,
  };
}
