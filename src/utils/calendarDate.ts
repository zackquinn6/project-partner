import { format } from 'date-fns';

/** Parse a user-selected calendar date without shifting it across time zones. */
export function parseCalendarDate(value: string | Date): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new Error('Invalid calendar date.');
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/);
  if (!match) throw new Error(`Invalid calendar date: ${value}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    throw new Error(`Invalid calendar date: ${value}`);
  }
  return date;
}

export function calendarDateKey(value: Date): string {
  return format(value, 'yyyy-MM-dd');
}
