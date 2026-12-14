/** Civil dates and device times remain local strings; no timezone conversion is performed. */
export function parseDeviceTimestamp(value: string): { timestamp: string; date: string; time: string; seconds: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
  const [year, month, day, hour, minute, second] = [yearText, monthText, dayText, hourText, minuteText, secondText].map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return null;
  return {
    timestamp: value.trim(),
    date: `${yearText}-${monthText}-${dayText}`,
    time: `${hourText}:${minuteText}:${secondText}`,
    seconds: hour * 3600 + minute * 60 + second
  };
}

export function addCivilDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const value = new Date(0);
  value.setUTCFullYear(year, month - 1, day + days);
  return `${String(value.getUTCFullYear()).padStart(4, '0')}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

export function civilDaysBetween(start: string, end: string): number {
  const ordinal = (date: string): number => {
    const [year, month, day] = date.split('-').map(Number);
    const value = new Date(0);
    value.setUTCFullYear(year, month - 1, day);
    return value.getTime() / 86400000;
  };
  return ordinal(end) - ordinal(start);
}

export function durationLabel(seconds: number | null): string {
  if (seconds === null) return '—';
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}`;
}

export function durationLabelExact(seconds: number | null): string {
  if (seconds === null) return '—';
  return `${durationLabel(seconds)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function displayDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}
