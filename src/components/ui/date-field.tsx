import type { ComponentProps } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { formatDay, formatEventTime } from '@/lib/dateUtils';
import { cn } from '@/lib/utils';
import './date-field.css';

interface DateFieldProps extends Omit<ComponentProps<'input'>, 'type' | 'value'> {
  type: 'date' | 'time';
  /** "2027-01-14" or "12:30", as the browser stores it. */
  value: string;
}

/**
 * The phone's own date or time picker, read the way the rest of the app writes dates: "14 Jan 27"
 * and "12:30 PM". Without it the box follows the phone's region, so one booking showed 01/14/2027
 * in the form and 14 Jan 27 on its card. With a mouse and keyboard the browser's own parts show
 * while the box is in use, because they are typed into one by one.
 */
export function DateField({ type, value, className, ...props }: DateFieldProps) {
  const { t, language } = useLanguage();
  const text = type === 'date' ? formatDay(value, language, '') : formatEventTime(value);
  return (
    <span className="date-field">
      <input type={type} value={value} className={cn('date-field-input', className)} {...props} />
      <span className="date-field-text" data-empty={!text || undefined} aria-hidden="true">
        {text || t(type === 'date' ? 'field_pick_date' : 'field_pick_time')}
      </span>
    </span>
  );
}
