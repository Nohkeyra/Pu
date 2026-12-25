import { describe, expect, it } from 'vitest';
import { isValidOrderMessage, orderReply, ORDER_MESSAGE_MAX_LENGTH } from './orderMessages';

describe('order messages', () => {
  it('needs words, and not too many', () => {
    expect(isValidOrderMessage('a'.repeat(ORDER_MESSAGE_MAX_LENGTH))).toBe(true);
    for (const text of ['', ' \n', 'a'.repeat(ORDER_MESSAGE_MAX_LENGTH + 1), null, 1]) expect(isValidOrderMessage(text)).toBe(false);
  });

  it('answers to the restaurant, with the stored number only', () => {
    expect(orderReply('QT 2026-00001', 'bm')).toEqual({ phone: '60173157721', message: 'Salam, tentang tempahan QT 2026-00001: ' });
    expect(orderReply(undefined, 'en').message).toBe('Hi, about my order: ');
  });
});
