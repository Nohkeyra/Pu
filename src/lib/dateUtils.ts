/**
 * Date Formatting Utilities
 *
 * On screen: "14 Jan 27", and "14 Jan 27 · 12:30 PM" with a time (formatDay, formatMoment,
 * formatEventDay, formatEventTime). One form in every screen of the app (owner, 2026-12-25).
 * DD/MM/YYYY (formatDateDisplay) stays for documents and exports only.
 * Internal Storage & Querying: YYYY-MM-DD (e.g. 2026-01-05).
 */

/** Formats supported legacy date inputs as DD/MM/YYYY. */
export function formatDateDisplay(val: unknown, fallback = '-'): string {
  const d = toJSDate(val);
  if (!d) return fallback;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${d.getFullYear()}`;
}

const DAYS = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  bm: ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'],
};
const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  bm: ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'],
};

/** "14 Jan 27", "14 Januari 2027" to be read aloud, and "Khamis" for an ISO calendar day. Phones do not all know Malay names, so they are written here. */
export function formatEventDay(isoDay: string, language: 'en' | 'bm'): { short: string; full: string; weekday: string } {
  const [year, month, day] = isoDay.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const name = MONTHS[language][month - 1];
  return {
    short: `${String(day).padStart(2, '0')} ${name.slice(0, 3)} ${String(year).slice(-2)}`,
    full: `${day} ${name} ${year}`,
    weekday: DAYS[language][weekday],
  };
}

/** "12:30 PM" for a stored "12:30". Any other text, such as "9:15 AM", stays as it was written. */
export function formatEventTime(time: string | undefined): string {
  const text = (time ?? '').trim();
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (!match) return text;
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** "14 Jan 27" for any stored date. */
export function formatDay(val: unknown, language: string, fallback = '-'): string {
  const isDayOnly = typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
  const date = toJSDate(val);
  if (!date) return fallback;
  const iso = isDayOnly
    ? (val as string).trim()
    : [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  return formatEventDay(iso, language === 'bm' ? 'bm' : 'en').short;
}

/** "27 Dis 26 · 11:00 AM", in Malaysian time, for the moment something happened. */
export function formatMoment(val: unknown, language: string, fallback = '-'): string {
  const date = toJSDate(val);
  if (!date) return fallback;
  const malaysia = new Date(date.getTime() + 8 * 3_600_000).toISOString();
  return `${formatEventDay(malaysia.slice(0, 10), language === 'bm' ? 'bm' : 'en').short} · ${formatEventTime(malaysia.slice(11, 16))}`;
}

/** The event itself: its day, and its time when one is stored. */
export function formatEvent(day: unknown, time: string | undefined, language: string, fallback = '-'): string {
  return [formatDay(day, language, fallback), formatEventTime(time)].filter(Boolean).join(' · ');
}

/**
 * Converts supported legacy timestamp representations to a valid Date.
 * Invalid/missing values return null; callers must not assume input validity.
 */
export function toJSDate(val: unknown): Date | null {
  if (val == null) return null;

  if (val instanceof Date) {
    return Number.isFinite(val.getTime()) ? val : null;
  }

  if (typeof val === 'object') {
    const candidate = val as {
      toDate?: () => unknown;
      seconds?: unknown;
      _seconds?: unknown;
      nanoseconds?: unknown;
      _nanoseconds?: unknown;
    };

    let toDateMethod: unknown;
    try {
      toDateMethod = candidate.toDate;
    } catch {
      toDateMethod = undefined;
    }

    if (typeof toDateMethod === 'function') {
      try {
        const converted = toDateMethod.call(val);
        if (converted instanceof Date && Number.isFinite(converted.getTime())) return converted;
      } catch {
        // Continue to the supported seconds-based representations.
      }
    }

    let seconds: number | null;
    try {
      seconds = typeof candidate.seconds === 'number'
        ? candidate.seconds
        : typeof candidate._seconds === 'number'
          ? candidate._seconds
          : null;
    } catch {
      return null;
    }

    if (seconds !== null && Number.isFinite(seconds)) {
      const d = new Date(seconds * 1000);
      return Number.isFinite(d.getTime()) ? d : null;
    }
    return null;
  }

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;

    // JavaScript normalizes impossible ISO calendar dates such as 2026-02-31.
    // Validate the calendar portion before allowing Date.parse to interpret it.
    const isoCalendarMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ].*)?$/.exec(trimmed);
    if (isoCalendarMatch) {
      const year = Number(isoCalendarMatch[1]);
      const month = Number(isoCalendarMatch[2]);
      const day = Number(isoCalendarMatch[3]);
      const calendarDate = new Date(0);
      calendarDate.setUTCFullYear(year, month - 1, day);
      if (
        month < 1 || month > 12 || day < 1 ||
        calendarDate.getUTCFullYear() !== year ||
        calendarDate.getUTCMonth() !== month - 1 ||
        calendarDate.getUTCDate() !== day
      ) return null;
    }

    // Parse the app's DD/MM/YYYY and DD-MM-YYYY display formats strictly.
    const match = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(trimmed);
    if (match) {
      const day = Number(match[1]);
      const month = Number(match[2]);
      const year = Number(match[3]);
      const parsed = new Date(year, month - 1, day);
      if (
        month >= 1 && month <= 12 && day >= 1 &&
        parsed.getFullYear() === year &&
        parsed.getMonth() === month - 1 &&
        parsed.getDate() === day
      ) return parsed;
      return null;
    }

    const d = new Date(trimmed);
    return Number.isFinite(d.getTime()) ? d : null;
  }

  if (typeof val === 'number' && Number.isFinite(val)) {
    // Preserve the existing convention: values above 10^11 are milliseconds,
    // smaller values are Unix seconds.
    const ms = val > 100000000000 ? val : val * 1000;
    const d = new Date(ms);
    return Number.isFinite(d.getTime()) ? d : null;
  }

  return null;
}

/**
 * Normalizes supported timestamp inputs to Unix seconds.
 * Invalid/missing/unexpected values map to 0 (the documented oldest-sort fallback).
 */
export function normalizeTimestamp(val: unknown): number {
  const d = toJSDate(val);
  if (!d) return 0;
  const timestamp = Math.floor(d.getTime() / 1000);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

/** Returns a validated calendar date as YYYY-MM-DD, preserving date-only ISO input. */
export function toISODateString(val: unknown): string | null {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    const isoDateMatch = /^(\d{4}-\d{2}-\d{2})(?:$|[Tt ])/.exec(trimmed);
    if (isoDateMatch) return toJSDate(trimmed) ? isoDateMatch[1] : null;
  }
  const date = toJSDate(val);
  if (!date) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Event form values are Malaysian wall-clock time, independent of device/server TZ. */
export function toMalaysiaDateTime(date: unknown, time: unknown): string | null {
  const day = toISODateString(date);
  const match = typeof time === 'string' ? /^(\d{1,2}):([0-5]\d)(?::00)?$/.exec(time.trim()) : null;
  if (!day || !match || Number(match[1]) > 23) return null;
  return `${day}T${match[1].padStart(2, '0')}:${match[2]}:00+08:00`;
}

/**
 * Compares timestamp values without letting invalid/missing dates distort order.
 * Invalid values sort last in either direction; valid timestamps remain chronological.
 */
export function compareTimestampValues(
  a: unknown,
  b: unknown,
  direction: 'asc' | 'desc' = 'desc',
): number {
  const dateA = toJSDate(a);
  const dateB = toJSDate(b);
  if (!dateA && !dateB) return 0;
  if (!dateA) return 1;
  if (!dateB) return -1;

  const difference = dateA.getTime() - dateB.getTime();
  return direction === 'asc' ? difference : -difference;
}

/** Formats date and time as "DD/MM/YYYY @ 12:00 PM" or "DD/MM/YYYY". */
export function formatDateTimeDisplay(val: unknown, timeStr?: string, fallback = '-'): string {
  const formattedDate = formatDateDisplay(val, fallback);
  if (formattedDate === fallback) return fallback;

  if (timeStr && timeStr.trim()) return `${formattedDate} @ ${timeStr.trim()}`;

  const d = typeof val === 'string' && val.includes('T') ? toJSDate(val) : null;
  if (d) {
    const hours = d.getHours();
    const mins = String(d.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const formattedHour = hours % 12 === 0 ? 12 : hours % 12;
    return `${formattedDate} @ ${formattedHour}:${mins} ${ampm}`;
  }
  return formattedDate;
}


/** New customer bookings: quantity 30+ requires 12 hours' advance notice. */
export const ADVANCE_BOOKING_QUANTITY = 30;
export const ADVANCE_BOOKING_HOURS = 12;

export function getBookingNoticeHours(quantity: number): number {
  return quantity >= ADVANCE_BOOKING_QUANTITY ? ADVANCE_BOOKING_HOURS : 0;
}

/** Malaysian date/time of the earliest selectable minute. */
export function getEarliestBookingSlot(quantity: number, now = Date.now()): { date: string; time: string } {
  const minute = 60_000;
  const earliest = Math.ceil((now + getBookingNoticeHours(quantity) * 60 * minute) / minute) * minute;
  const local = new Date(earliest + 8 * 60 * minute).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

export function getBookingNoticeError(
  date: unknown, time: unknown, quantity: number, now = Date.now(),
): 'invalid' | 'past' | 'notice' | null {
  const event = toMalaysiaDateTime(date, time);
  if (!event) return 'invalid';
  const eventMs = Date.parse(event);
  if (!Number.isFinite(eventMs)) return 'invalid';
  if (eventMs < now) return 'past';
  return eventMs - now < getBookingNoticeHours(quantity) * 3_600_000 ? 'notice' : null;
}
