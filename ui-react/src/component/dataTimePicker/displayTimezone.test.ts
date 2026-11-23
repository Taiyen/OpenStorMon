import { DateUtil } from '@dto/util/DateUtil';
import dayjs from 'dayjs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const DISPLAY_TZ = 'America/Santiago';
const BROWSER_TZ = 'Europe/Prague';
const FULL = 'YYYY-MM-DD HH:mm Z';
const DIGITS = DateUtil.DATETIME_FORMAT;

/** An instant that reads 14:00 in Prague (+02) and 09:00 in Santiago (-03) */
const INSTANT = '2026-09-14T12:00:00Z';

beforeAll(() => {
  // The fixtures rely on the two zones disagreeing, so neither may come from the host machine.
  vi.stubEnv('TZ', BROWSER_TZ);
  DateUtil.setOffset(DISPLAY_TZ);
});

afterAll(() => vi.unstubAllEnvs());

describe('picker display timezone', () => {

  it('sanity: the two zones really disagree for the fixture', () => {
    expect(dayjs(INSTANT).format(FULL)).toBe('2026-09-14 14:00 +02:00');
    expect(dayjs(INSTANT).tz(DISPLAY_TZ).format(FULL)).toBe('2026-09-14 09:00 -03:00');
    expect(process.env.TZ).toBe(BROWSER_TZ);
  });

  describe('toDisplayTz — values handed to the picker', () => {

    it('keeps the instant and re-renders it in the display timezone', () => {
      const real = dayjs(INSTANT);
      const shown = DateUtil.toDisplayTz(real);

      expect(shown.valueOf()).toBe(real.valueOf());
      expect(shown.format(DIGITS)).toBe('2026-09-14 09:00');
    });

    it('passes null and undefined through', () => {
      expect(DateUtil.toDisplayTz(null)).toBeNull();
      expect(DateUtil.toDisplayTz(undefined)).toBeUndefined();
    });
  });

  describe('fromDisplayTz — values read back out of the picker', () => {

    it('is a no-op for calendar and preset values, which already carry the display zone', () => {
      const picked = dayjs(INSTANT).tz();

      expect(DateUtil.fromDisplayTz(picked).valueOf()).toBe(picked.valueOf());
    });

    it('re-reads hand-typed input, which the picker parses in the browser zone', () => {
      const typed = dayjs('2026-09-14 09:00', DIGITS);
      expect(typed.format(FULL)).toBe('2026-09-14 09:00 +02:00');

      const corrected = DateUtil.fromDisplayTz(typed);
      expect(corrected.format(FULL)).toBe('2026-09-14 09:00 -03:00');
      expect(corrected.format(DIGITS)).toBe('2026-09-14 09:00');
    });

    it('makes typing a date agree with clicking it — no mixed-mode range', () => {
      const clicked = dayjs(INSTANT).tz();
      const typed = dayjs(clicked.format(DIGITS), DIGITS);

      expect(DateUtil.fromDisplayTz(typed).valueOf()).toBe(DateUtil.fromDisplayTz(clicked).valueOf());
    });

    it('passes null and undefined through', () => {
      expect(DateUtil.fromDisplayTz(null)).toBeNull();
      expect(DateUtil.fromDisplayTz(undefined)).toBeUndefined();
    });
  });

  describe('now — the basis for the range presets', () => {

    it('reads as the display timezone', () => {
      expect(DateUtil.now().utcOffset()).toBe(dayjs().tz(DISPLAY_TZ).utcOffset());
    });

    it('brackets the present, so "Last Hour" never asks for a future window', () => {
      const real = Date.now();
      const base = DateUtil.now(); // one reading, else the span depends on call timing
      const start = base.subtract(1, 'hour').valueOf();
      const end = base.valueOf();

      expect(start).toBeLessThan(real);
      expect(end).toBeLessThanOrEqual(real + 1000);
      expect(end - start).toBe(60 * 60 * 1000);
    });

    it('takes day bounds in the display timezone, not the browser one', () => {
      // 02:30 UTC is still the previous day in Santiago but already the new day in Prague.
      const lateNight = dayjs('2026-09-14T02:30:00Z');

      expect(lateNight.startOf('day').format(DIGITS)).toBe('2026-09-14 00:00');
      expect(DateUtil.toDisplayTz(lateNight).startOf('day').format(DIGITS)).toBe('2026-09-13 00:00');
    });
  });

  describe('DST', () => {

    it('resolves the offset per date rather than from a single snapshot', () => {
      // Santiago is -03 in March and -04 in June; a fixed offset cannot serve both.
      const march = DateUtil.fromDisplayTz(dayjs('2026-03-01 12:00', DIGITS));
      const june = DateUtil.fromDisplayTz(dayjs('2026-06-01 12:00', DIGITS));

      expect(march.format(FULL)).toBe('2026-03-01 12:00 -03:00');
      expect(june.format(FULL)).toBe('2026-06-01 12:00 -04:00');
    });
  });
});
