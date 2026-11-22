import { HttpStatus } from '@nestjs/common';
import type { PublicAggregateWindowRequestDTO } from './exporter.public.dto';
import type { PublicAggregateWindowDTO } from './exporter.public.dto';
import { XormonException } from '../../../exception/xormon.exception';
import { aggregateSet, assertTimeZone, assertWindowPair, delta, windowBounds } from './set-aggregate';

// fixed `now`: Saturday noon Prague time, so week boundaries land mid-week
const NOW = Date.parse('2026-09-12T10:00:00Z');
const PRAGUE = 'Europe/Prague';

function at(iso: string): number {
  return Date.parse(iso) / 1000;
}

function bounds(window: PublicAggregateWindowRequestDTO, tz = PRAGUE, now = NOW): PublicAggregateWindowDTO {
  return windowBounds(window, now, tz);
}

function statusOf(run: () => unknown): number {
  let thrown: unknown = null;
  try {
    run();
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(XormonException);
  return (thrown as XormonException).getStatus();
}

describe('set-aggregate — the arithmetic of door (g)', () => {
  describe('aggregateSet', () => {
    it('sum / avg / max / min over the rows that have a value', () => {
      expect(aggregateSet([1, 2, 3, 4], 'sum')).toBe(10);
      expect(aggregateSet([1, 2, 3, 4], 'avg')).toBe(2.5);
      expect(aggregateSet([1, 2, 3, 4], 'max')).toBe(4);
      expect(aggregateSet([1, 2, 3, 4], 'min')).toBe(1);
      expect(aggregateSet([-5, 0, 5], 'min')).toBe(-5);
    });

    it('a row without data never counts as a zero, and a set where nobody has data is null (§3)', () => {
      expect(aggregateSet([10, null, 20, undefined], 'sum')).toBe(30);
      expect(aggregateSet([10, null, 20], 'avg')).toBe(15);
      expect(aggregateSet([null, undefined], 'sum')).toBeNull();
      expect(aggregateSet([], 'sum')).toBeNull();
      expect(aggregateSet([Number.NaN, Number.POSITIVE_INFINITY], 'max')).toBeNull();
    });

    it('a real zero is a value, not a hole', () => {
      expect(aggregateSet([0, 0], 'sum')).toBe(0);
      expect(aggregateSet([0, 4], 'avg')).toBe(2);
    });
  });

  describe('delta', () => {
    it('absolute = v2 - v1, percent = absolute / |v1| * 100', () => {
      expect(delta(100, 130)).toEqual({ absolute: 30, percent: 30 });
      expect(delta(200, 150)).toEqual({ absolute: -50, percent: -25 });
      expect(delta(-40, -10)).toEqual({ absolute: 30, percent: 75 });
    });

    it('v1 = 0 has no percentage, and a missing window has no change at all', () => {
      expect(delta(0, 12)).toEqual({ absolute: 12, percent: null });
      expect(delta(0, 0)).toEqual({ absolute: 0, percent: null });
      expect(delta(null, 12)).toBeNull();
      expect(delta(12, null)).toBeNull();
      expect(delta(undefined, undefined)).toBeNull();
    });
  });

  describe('windowBounds — the §9.2 cases with a fixed now', () => {
    it('this_week / previous_week are calendar ISO weeks, Monday 00:00 in the zone', () => {
      expect(bounds({ preset: 'this_week' })).toEqual({
        label: 'this_week',
        start: at('2026-09-07T00:00:00+02:00'),
        end: at('2026-09-14T00:00:00+02:00'),
      });
      expect(bounds({ preset: 'previous_week' })).toEqual({
        label: 'previous_week',
        start: at('2026-08-31T00:00:00+02:00'),
        end: at('2026-09-07T00:00:00+02:00'),
      });
    });

    it('this_month / previous_month start on day 1, today / yesterday at 00:00', () => {
      expect(bounds({ preset: 'this_month' })).toEqual({
        label: 'this_month',
        start: at('2026-09-01T00:00:00+02:00'),
        end: at('2026-10-01T00:00:00+02:00'),
      });
      expect(bounds({ preset: 'previous_month' })).toEqual({
        label: 'previous_month',
        start: at('2026-08-01T00:00:00+02:00'),
        end: at('2026-09-01T00:00:00+02:00'),
      });
      expect(bounds({ preset: 'today' })).toEqual({
        label: 'today',
        start: at('2026-09-12T00:00:00+02:00'),
        end: at('2026-09-13T00:00:00+02:00'),
      });
      expect(bounds({ preset: 'yesterday' })).toEqual({
        label: 'yesterday',
        start: at('2026-09-11T00:00:00+02:00'),
        end: at('2026-09-12T00:00:00+02:00'),
      });
    });

    it('the default zone is UTC, and the zone really moves the boundary', () => {
      expect(windowBounds({ preset: 'this_week' }, NOW)).toEqual({
        label: 'this_week',
        start: at('2026-09-07T00:00:00Z'),
        end: at('2026-09-14T00:00:00Z'),
      });
      expect(bounds({ preset: 'today' }, 'Pacific/Auckland')).toEqual({
        label: 'today',
        start: at('2026-09-12T00:00:00+12:00'),
        end: at('2026-09-13T00:00:00+12:00'),
      });
      // Prague is 2 h ahead of UTC on that date: the same preset is two different instants.
      expect(bounds({ preset: 'today' }).start).not.toBe(windowBounds({ preset: 'today' }, NOW).start);
    });

    it('a week that contains a DST change is still a calendar week, one hour longer', () => {
      // Prague leaves summer time on 2026-10-25; the week 19.-26. 10. therefore lasts 7 days + 1 hour.
      const october = Date.parse('2026-10-28T10:00:00Z');
      expect(bounds({ preset: 'previous_week' }, PRAGUE, october)).toEqual({
        label: 'previous_week',
        start: at('2026-10-19T00:00:00+02:00'),
        end: at('2026-10-26T00:00:00+01:00'),
      });
      const week = bounds({ preset: 'previous_week' }, PRAGUE, october);
      expect(week.end - week.start).toBe(7 * 86400 + 3600);
    });

    it('rolling pairs: last_days N ends at now, previous_days N is the N days before it', () => {
      expect(bounds({ last_days: 7 })).toEqual({
        label: 'last_7_days',
        start: Math.floor((NOW - 7 * 86_400_000) / 1000),
        end: Math.floor(NOW / 1000),
      });
      expect(bounds({ previous_days: 7 })).toEqual({
        label: 'previous_7_days',
        start: Math.floor((NOW - 14 * 86_400_000) / 1000),
        end: Math.floor((NOW - 7 * 86_400_000) / 1000),
      });
      // the pair meets exactly once and never overlaps
      expect(bounds({ previous_days: 7 }).end).toBe(bounds({ last_days: 7 }).start);
    });

    it('explicit bounds are taken as epoch seconds, and end must be after start', () => {
      expect(bounds({ start: 1_757_000_000, end: 1_757_600_000 })).toEqual({ label: 'custom', start: 1_757_000_000, end: 1_757_600_000 });
      expect(statusOf(() => bounds({ start: 1_757_600_000, end: 1_757_000_000 }))).toBe(HttpStatus.BAD_REQUEST);
    });

    it('400 for an unknown preset, a zone Intl does not know, and a window that says nothing', () => {
      expect(statusOf(() => bounds({ preset: 'fortnight' } as never))).toBe(HttpStatus.BAD_REQUEST);
      expect(statusOf(() => bounds({ preset: 'this_week' }, 'Middle/Earth'))).toBe(HttpStatus.BAD_REQUEST);
      expect(statusOf(() => bounds({} as never))).toBe(HttpStatus.BAD_REQUEST);
      expect(statusOf(() => bounds({ last_days: 0 }))).toBe(HttpStatus.BAD_REQUEST);
      expect(statusOf(() => assertTimeZone('Europe/Pragu'))).toBe(HttpStatus.BAD_REQUEST);
    });
  });

  describe('assertWindowPair — decision 115: the compared periods are disjoint', () => {
    it('the calendar pairs and the rolling pair pass', () => {
      expect(() => assertWindowPair([bounds({ preset: 'this_week' }), bounds({ preset: 'previous_week' })])).not.toThrow();
      expect(() => assertWindowPair([bounds({ preset: 'previous_month' }), bounds({ preset: 'this_month' })])).not.toThrow();
      expect(() => assertWindowPair([bounds({ last_days: 7 }), bounds({ previous_days: 7 })])).not.toThrow();
    });

    it('two periods that share time are a 400, not an answer', () => {
      expect(statusOf(() => assertWindowPair([bounds({ preset: 'this_week' }), bounds({ last_days: 7 })]))).toBe(HttpStatus.BAD_REQUEST);
      expect(statusOf(() => assertWindowPair([bounds({ preset: 'this_month' }), bounds({ preset: 'today' })]))).toBe(HttpStatus.BAD_REQUEST);
      expect(statusOf(() => assertWindowPair([bounds({ preset: 'this_week' })]))).toBe(HttpStatus.BAD_REQUEST);
    });
  });
});
