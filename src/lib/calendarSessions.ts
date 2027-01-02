export interface SessionTotal { count: number; pax: number }
export interface DailySessions { breakfast: SessionTotal; lunch: SessionTotal; hi_tea: SessionTotal }

const all = (day?: DailySessions) => (day ? [day.breakfast, day.lunch, day.hi_tea] : []);

/**
 * What the calendar may say about one day. Only the restaurant sees how many guests are booked,
 * added up from the orders its own account reads; a customer sees booked or free.
 */
export function dayBooking({ isAdmin, answer, own, orders }: {
  isAdmin: boolean;
  /** The public answer of the server. */
  answer?: DailySessions;
  /** Added up from the orders this account may read. */
  own?: DailySessions;
  /** How many of those orders fall on the day. */
  orders: number;
}): { isBooked: boolean; pax: number } {
  return {
    isBooked: orders > 0 || [...all(answer), ...all(own)].some(({ count }) => count > 0),
    pax: isAdmin ? all(own).reduce((sum, { pax }) => sum + pax, 0) : 0,
  };
}
