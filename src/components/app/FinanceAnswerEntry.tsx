import { Suspense } from 'react';
import { lazyWithRetry } from '@/lib/lazyWithRetry';

const FinanceAnswerPage = lazyWithRetry(() => import('@/pages/FinanceAnswerPage'), 'FinanceAnswerPage');

/** The finance office's page on its own: no splash and no app around it. */
export default function FinanceAnswerEntry() {
  return <Suspense fallback={null}><FinanceAnswerPage /></Suspense>;
}
