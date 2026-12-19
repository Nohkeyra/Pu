import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RejectionReasonNote } from './RejectionReasonNote';
import { REJECTION_REASON_CODES } from '@/lib/rejectionReasons';

// Audit M25: the widget's reject reason used to show only in the email.
describe('rejection reason in the app', () => {
  it('shows the picked reason on a rejected order, in the reader language', () => {
    expect(renderToStaticMarkup(<RejectionReasonNote order={{ status: 'rejected', rejectionReasonCode: 'full' }} language="bm" />))
      .toContain('Slot kami sudah penuh pada tarikh tersebut');
    expect(renderToStaticMarkup(<RejectionReasonNote order={{ status: 'rejected', rejectionReasonCode: 'area' }} language="en" />))
      .toContain('The location is outside our delivery area');
  });

  it('shows nothing without a known reason or for another status', () => {
    expect(renderToStaticMarkup(<RejectionReasonNote order={{ status: 'rejected' }} language="en" />)).toBe('');
    expect(renderToStaticMarkup(<RejectionReasonNote order={{ status: 'rejected', rejectionReasonCode: 'made_up' }} language="en" />)).toBe('');
    expect(renderToStaticMarkup(<RejectionReasonNote order={{ status: 'pending', rejectionReasonCode: 'full' }} language="en" />)).toBe('');
  });

  it('offers the admin panel the same reasons as the widget', () => {
    expect(REJECTION_REASON_CODES).toEqual(['full', 'date', 'pax', 'area']);
  });
});
