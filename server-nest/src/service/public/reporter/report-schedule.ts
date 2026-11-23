import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';

// Schedule step is always 1 (tasks-server/reporter.task.ts ignores interval/rrule); keep this in sync with the XBot agent schedule words if that changes.

export const SCHEDULE_WORDS = [
  'none',
  'once',
  'minutely',
  'hourly',
  'daily',
  'weekly',
  'monthly',
  'yearly',
] as const;

export type ScheduleWord = (typeof SCHEDULE_WORDS)[number];

const UNIT_FREQ = new Map<string, ScheduleWord>([
  ['minute', 'minutely'],
  ['minutes', 'minutely'],
  ['hour', 'hourly'],
  ['hours', 'hourly'],
  ['day', 'daily'],
  ['days', 'daily'],
  ['week', 'weekly'],
  ['weeks', 'weekly'],
  ['month', 'monthly'],
  ['months', 'monthly'],
  ['year', 'yearly'],
  ['years', 'yearly'],
]);

const CADENCE_UNITS = ['minutes', 'hours', 'days', 'weeks', 'months', 'years'];

export const ACCEPTED_CADENCE = `every <N> ${CADENCE_UNITS.join('|')}`;

export type ScheduleQuery =
  | { kind: 'word'; word: ScheduleWord }
  | { kind: 'cadence'; freq: ScheduleWord; interval: number };

// as stored; rrule/interval may be present but the scheduler reads neither
export type ReportRecurrence = {
  freq?: string;
  rrule?: string;
  interval?: number;
} | null;

export type ReportCadence = { freq: ScheduleWord; interval: number };

export const ACCEPTED_SCHEDULE_FORMS = `${SCHEDULE_WORDS.join(', ')}, or '${ACCEPTED_CADENCE}'`;

function isWord(value: string): value is ScheduleWord {
  return (SCHEDULE_WORDS as readonly string[]).includes(value);
}

function isWholeNumber(text: string): boolean {
  return text.length > 0 && [...text].every((char) => char >= '0' && char <= '9');
}

// step is always 1; missing or unrecognized freq falls back to 'none'
export function cadenceOf(recurrence: ReportRecurrence): ReportCadence {
  const freq = recurrence && typeof recurrence.freq === 'string' ? recurrence.freq.toLowerCase() : '';
  return { freq: isWord(freq) ? freq : 'none', interval: 1 };
}

export function scheduleWordOf(recurrence: ReportRecurrence): string {
  return cadenceOf(recurrence).freq;
}

function cadenceOfQuery(asked: string): ScheduleQuery | null {
  const words = asked.split(' ');
  if (words.length !== 3 || words[0] !== 'every' || !isWholeNumber(words[1])) {
    return null;
  }
  const freq = UNIT_FREQ.get(words[2]);
  const interval = Number(words[1]);
  return freq && interval >= 1 ? { kind: 'cadence', freq, interval } : null;
}

/** `carried` schedules go into the 400 so the caller sees what exists. */
export function parseScheduleQuery(raw: string, carried: string[] = []): ScheduleQuery {
  const asked = typeof raw === 'string' ? raw.trim().toLowerCase().replace(/\s+/g, ' ') : '';

  if (isWord(asked)) {
    return { kind: 'word', word: asked };
  }

  const cadence = cadenceOfQuery(asked);
  if (cadence) {
    return cadence;
  }

  const seen = Array.from(new Set(carried)).sort();
  const message =
    `Unknown schedule '${raw}'. Accepted: ${ACCEPTED_SCHEDULE_FORMS}. ` +
    `Schedules the visible reports carry: ${seen.length ? seen.join(', ') : 'none'}`;
  throw new XormonException(message, HttpStatus.BAD_REQUEST, message, {
    accepted_words: SCHEDULE_WORDS,
    accepted_cadence: ACCEPTED_CADENCE,
    carried: seen,
  });
}

// interval is always 1 in practice, so 'every 2 weeks' matches nothing while 'every 1 week' matches the weekly ones
export function matchesSchedule(recurrence: ReportRecurrence, query: ScheduleQuery): boolean {
  const cadence = cadenceOf(recurrence);
  const asked: ReportCadence = query.kind === 'word' ? { freq: query.word, interval: 1 } : query;
  return cadence.freq === asked.freq && cadence.interval === asked.interval;
}

// step is always 1, so the word alone describes the cadence
export function carriedSchedules(recurrences: ReportRecurrence[]): string[] {
  return Array.from(new Set(recurrences.map((recurrence) => cadenceOf(recurrence).freq))).sort();
}
