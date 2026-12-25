import { describe, expect, it } from 'vitest';
import { getValidOrderStep, validateOrderContactDetails, type OrderContactFields } from './orderContactValidation';

const english = (en: string) => en;
const valid: OrderContactFields = {
  eventType: 'lain', guests: 29, companyName: '', customCompany: '', name: 'Amin',
  contact: '0123456789', email: 'amin@example.com',
  date: '2099-12-14', time: '12:00', location: 'Presint 2, Putrajaya', delivery: 'delivery',
};

describe('Order contact validation used by both Next buttons', () => {
  it('accepts a valid private booking', () => {
    expect(validateOrderContactDetails(valid, english)).toEqual({});
  });
  it('rejects short and empty phone numbers', () => {
    expect(validateOrderContactDetails({ ...valid, contact: '12345' }, english).contact).toBeTruthy();
    expect(validateOrderContactDetails({ ...valid, contact: '' }, english).contact).toBeTruthy();
  });
  it('rejects malformed and empty email', () => {
    expect(validateOrderContactDetails({ ...valid, email: 'not-an-email' }, english).email).toBeTruthy();
    expect(validateOrderContactDetails({ ...valid, email: '' }, english).email).toBeTruthy();
    // The finance email is optional, checked for company orders only.
    const office = { ...valid, eventType: 'pejabat' as const, companyName: 'Agensi A' };
    expect(validateOrderContactDetails({ ...office, financeEmail: '' }, english)).toEqual({});
    expect(validateOrderContactDetails({ ...office, financeEmail: 'finance@example.com' }, english)).toEqual({});
    expect(validateOrderContactDetails({ ...office, financeEmail: 'a@b.com, c@d.com' }, english).financeEmail).toBeTruthy();
    expect(validateOrderContactDetails({ ...valid, financeEmail: 'leftover' }, english)).toEqual({});
  });
  it('does not ask customers to type their email twice', () => {
    expect(Object.keys(validateOrderContactDetails(valid, english))).toEqual([]);
  });
  it('requires a company for corporate orders', () => {
    expect(validateOrderContactDetails({ ...valid, eventType: 'pejabat' }, english).companyName).toBeTruthy();
  });
  it('requires a custom company when other is selected', () => {
    expect(validateOrderContactDetails({ ...valid, eventType: 'pejabat', companyName: 'other' }, english).customCompany).toBeTruthy();
  });
  it('requires name, date, time and location', () => {
    const errors = validateOrderContactDetails({ ...valid, name: '', date: '', time: '', location: '' }, english);
    expect(errors.name && errors.date && errors.time && errors.location).toBeTruthy();
  });
  it('asks for an address only when the food is delivered', () => {
    expect(validateOrderContactDetails({ ...valid, location: '', delivery: 'pickup' }, english)).toEqual({});
    expect(validateOrderContactDetails({ ...valid, location: '', delivery: 'delivery' }, english).location).toBeTruthy();
    expect(validateOrderContactDetails({ ...valid, location: '', delivery: '' }, english).location).toBeTruthy();
  });
  it('accepts a valid corporate booking with an entered name', () => {
    expect(validateOrderContactDetails({ ...valid, eventType: 'pejabat', companyName: 'other', customCompany: 'Jabatan A' }, english)).toEqual({});
  });
});

describe('Restored order progress', () => {
  const state = { ...valid, mealTypes: ['tengahari'], guests: 50 };
  it('returns a partially saved review to contact details', () => {
    expect(getValidOrderStep(4, { ...state, name: '', contact: '', email: '' })).toBe(3);
  });
  it('keeps complete reviews and earlier menu progress', () => {
    expect(getValidOrderStep(4, state)).toBe(4);
    expect(getValidOrderStep(2, { ...state, name: '' })).toBe(2);
  });
  it('returns incomplete event details to the first step', () => {
    expect(getValidOrderStep(3, { ...state, eventType: '' })).toBe(1);
    expect(getValidOrderStep(4, { ...state, mealTypes: [] })).toBe(1);
    expect(getValidOrderStep(4, { ...state, guests: 0 })).toBe(1);
  });
  it('rechecks corporate details and bounds invalid stored progress', () => {
    expect(getValidOrderStep(4, { ...state, eventType: 'pejabat' })).toBe(3);
    expect(getValidOrderStep(Number.NaN, state)).toBe(1);
    expect(getValidOrderStep(99, state)).toBe(4);
  });
});

describe('Quantity-based booking notice', () => {
  const now = Date.parse('2026-11-24T21:00:00+08:00');
  const booking = { ...valid, date: '2026-11-25', time: '08:59' };
  it('accepts 29 packs but rejects 30 before the 12-hour cutoff', () => {
    expect(validateOrderContactDetails({ ...booking, guests: 29 }, english, now)).toEqual({});
    expect(validateOrderContactDetails({ ...booking, guests: 30 }, english, now).time).toBeTruthy();
  });
  it('accepts exactly 12 hours and rejects past events', () => {
    expect(validateOrderContactDetails({ ...booking, guests: 30, time: '09:00' }, english, now)).toEqual({});
    expect(validateOrderContactDetails({ ...booking, date: '2026-11-24', time: '20:59', guests: 1 }, english, now).time).toBeTruthy();
  });
});

describe('Weekend and holiday order minimum', () => {
  const now = Date.parse('2026-11-24T10:00:00+08:00');
  const order = { ...valid, time: '12:00', date: '2026-11-28' };
  it('requires 60 pax on weekends and holidays', () => {
    expect(validateOrderContactDetails({ ...order, guests: 59 }, english, now).date).toBeTruthy();
    expect(validateOrderContactDetails({ ...order, guests: 60 }, english, now)).toEqual({});
    expect(validateOrderContactDetails({ ...order, date: '2026-12-25', guests: 59 }, english, now).date).toBeTruthy();
  });
  it('returns undersized buffet drafts to the first step', () => {
    expect(getValidOrderStep(4, { ...valid, guests: 19, preparationType: 'buffet', mealTypes: ['tengahari'] })).toBe(1);
  });
});
