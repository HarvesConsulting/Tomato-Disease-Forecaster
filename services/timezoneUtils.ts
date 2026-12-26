/**
 * Timezone and calendar-date utilities.
 *
 * All calendar arithmetic operates strictly on canonical 'YYYY-MM-DD' strings
 * and UTC epoch timestamps converted into the selected field's IANA timezone,
 * completely independent of the user's browser timezone.
 */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface FieldLocalDateTime {
  localDate: string; // 'YYYY-MM-DD'
  localHour: number; // 0..23
  localMinute: number; // 0..59
  localTimeLabel: string; // 'HH:mm'
  year: number;
  month: number;
  day: number;
}

const dtfCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = dtfCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    dtfCache.set(timeZone, formatter);
  }
  return formatter;
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone || typeof timeZone !== 'string') return false;
  try {
    getPartsFormatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

export function isValidDateString(dateStr: string): boolean {
  if (typeof dateStr !== 'string') return false;
  const match = ISO_DATE_RE.exec(dateStr.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function parseDateStringParts(dateStr: string): { year: number; month: number; day: number } {
  if (!isValidDateString(dateStr)) {
    throw new Error(`Invalid calendar date string: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function addCalendarDays(dateStr: string, days: number): string {
  const { year, month, day } = parseDateStringParts(dateStr);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  const yy = String(d.getUTCFullYear()).padStart(4, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function diffCalendarDays(laterDateStr: string, earlierDateStr: string): number {
  const a = parseDateStringParts(laterDateStr);
  const b = parseDateStringParts(earlierDateStr);
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcA - utcB) / 86_400_000);
}

export function compareDateStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function formatCalendarDateDDMMYYYY(dateStr: string): string {
  const { year, month, day } = parseDateStringParts(dateStr);
  return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${String(year).padStart(4, '0')}`;
}

export function parseDDMMYYYYToDateStr(ddmmyyyy: string): string {
  const parts = ddmmyyyy.split('.');
  if (parts.length !== 3) {
    throw new Error(`Invalid DD.MM.YYYY date string: ${ddmmyyyy}`);
  }
  const iso = `${parts[2]}-${parts[1]}-${parts[0]}`;
  if (!isValidDateString(iso)) {
    throw new Error(`Invalid DD.MM.YYYY calendar date: ${ddmmyyyy}`);
  }
  return iso;
}

export function enumerateCalendarDates(startDateStr: string, endDateStr: string): string[] {
  if (compareDateStrings(startDateStr, endDateStr) > 0) return [];
  const dates: string[] = [];
  let cursor = startDateStr;
  while (compareDateStrings(cursor, endDateStr) <= 0) {
    dates.push(cursor);
    cursor = addCalendarDays(cursor, 1);
  }
  return dates;
}

/**
 * Converts a UTC Unix timestamp (in seconds) into the field's local calendar date and hour.
 * Completely independent of the host/browser timezone.
 */
export function utcSecondsToFieldLocal(unixSeconds: number, timeZone: string): FieldLocalDateTime {
  const tz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const formatter = getPartsFormatter(tz);
  const parts = formatter.formatToParts(new Date(unixSeconds * 1000));

  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;

  for (const part of parts) {
    switch (part.type) {
      case 'year':
        year = Number(part.value);
        break;
      case 'month':
        month = Number(part.value);
        break;
      case 'day':
        day = Number(part.value);
        break;
      case 'hour':
        hour = Number(part.value);
        break;
      case 'minute':
        minute = Number(part.value);
        break;
    }
  }

  // Guard against environments that format midnight as 24
  if (hour === 24) {
    hour = 0;
  }

  const localDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const localTimeLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  return {
    localDate,
    localHour: hour,
    localMinute: minute,
    localTimeLabel,
    year,
    month,
    day,
  };
}

/**
 * Returns the field's current local calendar date ('YYYY-MM-DD').
 */
export function getTodayInTimezone(timeZone: string, nowMs: number = Date.now()): string {
  return utcSecondsToFieldLocal(Math.floor(nowMs / 1000), timeZone).localDate;
}

/**
 * Finds the UTC epoch milliseconds corresponding to local midnight (00:00) of `localDate`
 * in the specified IANA timezone. Handles standard offsets, half-hour offsets (e.g. Asia/Kolkata),
 * and DST transitions (including midnights that fall on DST shifts).
 */
export function getLocalDayStartUtcMs(localDate: string, timeZone: string): number {
  const tz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const { year, month, day } = parseDateStringParts(localDate);
  const targetAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0, 0);

  let guessUtcMs = targetAsUtc;
  for (let iter = 0; iter < 3; iter++) {
    const local = utcSecondsToFieldLocal(Math.floor(guessUtcMs / 1000), tz);
    const localAsUtc = Date.UTC(local.year, local.month - 1, local.day, local.localHour, local.localMinute, 0, 0);
    const diffMs = localAsUtc - targetAsUtc;
    if (diffMs === 0) break;
    guessUtcMs -= diffMs;
  }

  return guessUtcMs;
}

/**
 * Returns the actual duration of a local calendar day in hours in the specified timezone.
 * - Normal day: 24
 * - Spring-forward DST transition day: 23
 * - Fall-back DST transition day: 25
 * (Supports fractional DST shifts as well, e.g. 23.5 / 24.5 for Australia/Lord_Howe.)
 */
export function getExpectedHoursInLocalDay(localDate: string, timeZone: string): number {
  const tz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const nextDate = addCalendarDays(localDate, 1);
  const startMs = getLocalDayStartUtcMs(localDate, tz);
  const endMs = getLocalDayStartUtcMs(nextDate, tz);
  const diffHours = (endMs - startMs) / 3_600_000;
  // Open-Meteo provides hourly points; round to nearest integer hour (23, 24, or 25)
  const rounded = Math.round(diffHours);
  return rounded > 0 ? rounded : 24;
}

/**
 * Formats a UTC offset in seconds (e.g. 10800 or 19800 or -14400) into 'UTC+3', 'UTC+5:30', 'UTC-4'.
 */
export function formatUtcOffset(offsetSeconds: number): string {
  if (!Number.isFinite(offsetSeconds) || offsetSeconds === 0) return 'UTC+0';
  const sign = offsetSeconds > 0 ? '+' : '-';
  const absSeconds = Math.abs(offsetSeconds);
  const hours = Math.floor(absSeconds / 3600);
  const minutes = Math.floor((absSeconds % 3600) / 60);
  return minutes > 0
    ? `UTC${sign}${hours}:${String(minutes).padStart(2, '0')}`
    : `UTC${sign}${hours}`;
}

/**
 * Builds a legacy JS Date object representing the given field-local calendar date/time
 * so existing date-fns display/chart code shows the exact field-local date/hour without
 * being shifted by the browser's UTC offset.
 *
 * For daily records, defaults to 12:00 to stay clear of browser-local DST midnight edges.
 */
export function fieldLocalToLegacyDate(localDate: string, hour = 12, minute = 0): Date {
  const { year, month, day } = parseDateStringParts(localDate);
  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

/**
 * Formats an ISO UTC timestamp string in the given field timezone for UI display
 * (e.g., '26.12.2026 16:55').
 */
export function formatTimestampInTimezone(isoUtc: string, timeZone: string): string {
  const ms = Date.parse(isoUtc);
  if (!Number.isFinite(ms)) return isoUtc;
  const local = utcSecondsToFieldLocal(Math.floor(ms / 1000), timeZone);
  return `${formatCalendarDateDDMMYYYY(local.localDate)} ${local.localTimeLabel}`;
}
