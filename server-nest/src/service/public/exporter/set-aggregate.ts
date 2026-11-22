import { HttpStatus } from '@nestjs/common';
import type { PublicAggregateDeltaDTO, PublicAggregateWindowDTO, PublicAggregateWindowRequestDTO } from './exporter.public.dto';
import { XormonException } from '../../../exception/xormon.exception';

// set rollup, two-window delta, and calendar bounds; windows are epoch seconds, presets read via Intl (no dayjs tz plugin)

export type SetAggregateKind = 'sum' | 'avg' | 'max' | 'min';

export const SET_AGGREGATE_KINDS: SetAggregateKind[] = ['sum', 'avg', 'max', 'min'];

export const WINDOW_PRESETS = ['this_week', 'previous_week', 'this_month', 'previous_month', 'today', 'yesterday'] as const;

export type WindowPreset = typeof WINDOW_PRESETS[number];

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

/** Rollup over rows that have a value. No data → null, not 0. */
export function aggregateSet(values: (number | null | undefined)[], kind: SetAggregateKind): number | null {
  const numbers = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (numbers.length === 0) {
    return null;
  }
  switch (kind) {
    case 'sum':
      return numbers.reduce((left, right) => left + right, 0);
    case 'avg':
      return numbers.reduce((left, right) => left + right, 0) / numbers.length;
    case 'max':
      return numbers.reduce((left, right) => (right > left ? right : left));
    case 'min':
      return numbers.reduce((left, right) => (right < left ? right : left));
    default:
      throw new XormonException(`set_aggregate '${kind}' is not sum / avg / max / min`, HttpStatus.BAD_REQUEST);
  }
}

/** absolute = v2 - v1; percent = absolute / |v1| * 100 (null when v1 is 0 or a window is missing). */
export function delta(first: number | null | undefined, second: number | null | undefined): PublicAggregateDeltaDTO | null {
  if (typeof first !== 'number' || !Number.isFinite(first) || typeof second !== 'number' || !Number.isFinite(second)) {
    return null;
  }
  const absolute = second - first;
  return { absolute, percent: first === 0 ? null : (absolute / Math.abs(first)) * 100 };
}

/** Rejects a tz string Intl does not know. */
export function assertTimeZone(tz: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    throw new XormonException(`tz '${tz}' is not an IANA time zone`, HttpStatus.BAD_REQUEST);
  }
}

/** Bounds of one window in epoch seconds. `now` is milliseconds and must be the same for both windows of a pair. */
export function windowBounds(window: PublicAggregateWindowRequestDTO, now: number, tz = 'UTC'): PublicAggregateWindowDTO {
  if (!window || typeof window !== 'object') {
    throw new XormonException('each window is {preset} | {last_days} | {previous_days} | {start, end}', HttpStatus.BAD_REQUEST);
  }

  if (window.preset) {
    assertTimeZone(tz);
    return { label: window.preset, ...presetBounds(window.preset, now, tz) };
  }

  if (window.last_days != null) {
    assertPositiveDays(window.last_days, 'last_days');
    return { label: `last_${window.last_days}_days`, start: seconds(now - window.last_days * DAY_MS), end: seconds(now) };
  }

  if (window.previous_days != null) {
    assertPositiveDays(window.previous_days, 'previous_days');
    return {
      label: `previous_${window.previous_days}_days`,
      start: seconds(now - 2 * window.previous_days * DAY_MS),
      end: seconds(now - window.previous_days * DAY_MS),
    };
  }

  if (window.start != null && window.end != null) {
    if (!(window.end > window.start)) {
      throw new XormonException('a window needs end > start (epoch seconds)', HttpStatus.BAD_REQUEST);
    }
    return { label: 'custom', start: Math.floor(window.start), end: Math.floor(window.end) };
  }

  throw new XormonException(
    `a window is one of {preset: ${WINDOW_PRESETS.join('|')}}, {last_days}, {previous_days} or {start, end}`,
    HttpStatus.BAD_REQUEST,
  );
}

/** Compared windows must not overlap. */
export function assertWindowPair(windows: PublicAggregateWindowDTO[]): void {
  if (windows.length !== 2) {
    throw new XormonException('windows compares exactly two periods', HttpStatus.BAD_REQUEST);
  }
  const [first, second] = windows;
  if (first.end > second.start && second.end > first.start) {
    throw new XormonException(
      `the two windows overlap ('${first.label}' ${first.start}..${first.end} and '${second.label}' `
      + `${second.start}..${second.end}); compared periods are disjoint (decision 115)`,
      HttpStatus.BAD_REQUEST,
    );
  }
}

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function presetBounds(preset: WindowPreset, now: number, tz: string): { start: number; end: number } {
  switch (preset) {
    case 'today':
      return bounds(midnight(tz, now, 0), midnight(tz, now, 1));
    case 'yesterday':
      return bounds(midnight(tz, now, -1), midnight(tz, now, 0));
    case 'this_week':
      return bounds(weekStart(tz, now, 0), weekStart(tz, now, 1));
    case 'previous_week':
      return bounds(weekStart(tz, now, -1), weekStart(tz, now, 0));
    case 'this_month':
      return bounds(monthStart(tz, now, 0), monthStart(tz, now, 1));
    case 'previous_month':
      return bounds(monthStart(tz, now, -1), monthStart(tz, now, 0));
    default:
      throw new XormonException(
        `window preset '${preset}' is not one of ${WINDOW_PRESETS.join(', ')}`,
        HttpStatus.BAD_REQUEST,
      );
  }
}

/** Midnight in `tz` of the calendar day `shift` days from the day `instant` falls on. */
function midnight(tz: string, instant: number, shift: number): number {
  const wall = wallClockOf(tz, instant);
  const day = new Date(Date.UTC(wall.year, wall.month - 1, wall.day + shift));
  return instantOf(tz, { year: day.getUTCFullYear(), month: day.getUTCMonth() + 1, day: day.getUTCDate(), hour: 0, minute: 0, second: 0 });
}

/** ISO week: Monday 00:00 in `tz` of the week `shift` weeks from the week `instant` falls in. */
function weekStart(tz: string, instant: number, shift: number): number {
  const wall = wallClockOf(tz, instant);
  const weekday = new Date(Date.UTC(wall.year, wall.month - 1, wall.day)).getUTCDay(); // 0 = Sunday
  const sinceMonday = (weekday + 6) % 7;
  return midnight(tz, instant, shift * 7 - sinceMonday);
}

/** Day 1, 00:00 in `tz` of the month `shift` months from the month `instant` falls in. */
function monthStart(tz: string, instant: number, shift: number): number {
  const wall = wallClockOf(tz, instant);
  const first = new Date(Date.UTC(wall.year, wall.month - 1 + shift, 1));
  return instantOf(tz, { year: first.getUTCFullYear(), month: first.getUTCMonth() + 1, day: 1, hour: 0, minute: 0, second: 0 });
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterOf(tz: string): Intl.DateTimeFormat {
  let formatter = formatters.get(tz);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(tz, formatter);
  }
  return formatter;
}

/** What a clock in `tz` reads at that instant. */
function wallClockOf(tz: string, instant: number): WallClock {
  const parts = formatterOf(tz).formatToParts(new Date(instant));
  const field = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: field('year'),
    month: field('month'),
    day: field('day'),
    hour: field('hour') % 24,
    minute: field('minute'),
    second: field('second'),
  };
}

/** Minutes `tz` is ahead of UTC at that instant (the only thing Intl is asked for). */
function offsetMinutes(tz: string, instant: number): number {
  const wall = wallClockOf(tz, instant);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  return Math.round((asUtc - instant) / MINUTE_MS);
}

// instant for this wall time in `tz`; offset is read twice (guess, then corrected) so DST boundaries land right
function instantOf(tz: string, wall: WallClock): number {
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  const guess = asUtc - offsetMinutes(tz, asUtc) * MINUTE_MS;
  return asUtc - offsetMinutes(tz, guess) * MINUTE_MS;
}

function bounds(start: number, end: number): { start: number; end: number } {
  return { start: seconds(start), end: seconds(end) };
}

function seconds(milliseconds: number): number {
  return Math.floor(milliseconds / 1000);
}

function assertPositiveDays(days: number, field: string): void {
  if (!Number.isInteger(days) || days < 1) {
    throw new XormonException(`${field} is a whole number of days, 1 or more`, HttpStatus.BAD_REQUEST);
  }
}
