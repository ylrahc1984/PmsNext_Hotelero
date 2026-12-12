import { addCivilDays, displayDate } from './attendance-date';

export type AttendancePeriodMode = 'week' | 'half-month' | 'month';
export interface AttendancePeriod {
  start: string;
  end: string;
  dates: string[];
  label: string;
}

export function attendancePeriod(reference: string, mode: AttendancePeriodMode): AttendancePeriod {
  const [year, month, day] = reference.split('-').map(Number);
  const yearLabel = String(year).padStart(4, '0');
  const first = `${yearLabel}-${String(month).padStart(2, '0')}-01`;
  const monthEnd = new Date(0);
  monthEnd.setUTCFullYear(year, month, 0);
  const lastDay = monthEnd.getUTCDate();
  let start: string;
  let end: string;
  if (mode === 'week') {
    const calendar = new Date(0);
    calendar.setUTCFullYear(year, month - 1, day);
    const weekday = calendar.getUTCDay();
    start = addCivilDays(reference, -((weekday + 6) % 7));
    end = addCivilDays(start, 6);
  } else if (mode === 'half-month') {
    start = day <= 15 ? first : `${yearLabel}-${String(month).padStart(2, '0')}-16`;
    end = day <= 15 ? `${yearLabel}-${String(month).padStart(2, '0')}-15` : `${yearLabel}-${String(month).padStart(2, '0')}-${lastDay}`;
  } else {
    start = first;
    end = `${yearLabel}-${String(month).padStart(2, '0')}-${lastDay}`;
  }
  const dates: string[] = [];
  for (let current = start; current <= end; current = addCivilDays(current, 1)) dates.push(current);
  const label =
    mode === 'week'
      ? `${displayDate(start)} – ${displayDate(end)}`
      : mode === 'half-month'
        ? `${day <= 15 ? '1.ª' : '2.ª'} quincena · ${String(month).padStart(2, '0')}/${year}`
        : `${String(month).padStart(2, '0')}/${year}`;
  return { start, end, dates, label };
}

export function moveAttendancePeriod(reference: string, mode: AttendancePeriodMode, direction: -1 | 1): string {
  const period = attendancePeriod(reference, mode);
  if (mode === 'week') return addCivilDays(reference, 7 * direction);
  if (mode === 'half-month') return direction > 0 ? addCivilDays(period.end, 1) : addCivilDays(period.start, -1);
  const [year, month] = reference.split('-').map(Number);
  const next = new Date(0);
  next.setUTCFullYear(year, month - 1 + direction, 1);
  return `${String(next.getUTCFullYear()).padStart(4, '0')}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

export function periodIntersects(period: AttendancePeriod, start: string, end: string): boolean {
  return period.end >= start && period.start <= end;
}
