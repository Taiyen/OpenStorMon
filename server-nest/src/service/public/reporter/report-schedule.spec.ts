import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import {
  cadenceOf,
  carriedSchedules,
  matchesSchedule,
  parseScheduleQuery,
  scheduleWordOf,
} from './report-schedule';

function statusOf(call: () => unknown): number {
  try {
    call();
  } catch (error) {
    expect(error).toBeInstanceOf(XormonException);
    return (error as XormonException).getStatus();
  }
  throw new Error('expected a XormonException');
}

type Refused = { message: string; data: { accepted_cadence: string; carried: string[] } };

function refusalOf(call: () => unknown): Refused {
  try {
    call();
  } catch (error) {
    expect(error).toBeInstanceOf(XormonException);
    return (error as XormonException).getResponse() as Refused;
  }
  throw new Error('expected a XormonException');
}

const DAILY = { freq: 'daily', hour: [1], rrule: 'every day at 1', tzid: 'Europe/Prague' };
const EVERY_FIVE_MINUTES = { freq: 'minutely', rrule: 'FREQ=MINUTELY;INTERVAL=5', tzid: 'Europe/Prague' };

// the scheduler builds its rule from freq + by-fields + tzid only, never `interval` or `rrule` text — so every report actually runs with step 1
describe('report schedule vocabulary', () => {
  it('a stored step is not run by the scheduler, so it is not read: daily every 2 days still runs every day', () => {
    const everyTwoDaysByRule = { freq: 'daily', rrule: 'FREQ=DAILY;INTERVAL=2', tzid: 'Europe/Prague' };
    const everyTwoWeeks = { freq: 'weekly', interval: 2 };

    expect(cadenceOf(everyTwoDaysByRule)).toEqual({ freq: 'daily', interval: 1 });
    expect(cadenceOf(everyTwoWeeks)).toEqual({ freq: 'weekly', interval: 1 });
    expect(matchesSchedule(everyTwoDaysByRule, parseScheduleQuery('daily'))).toBe(true);
    expect(matchesSchedule(everyTwoWeeks, parseScheduleQuery('weekly'))).toBe(true);
    expect(matchesSchedule(everyTwoDaysByRule, parseScheduleQuery('every 2 days'))).toBe(false);
  });

  it('the frequency is the freq field; a FREQ written in rrule is not what the scheduler runs', () => {
    expect(cadenceOf({ freq: 'daily', rrule: 'FREQ=WEEKLY' })).toEqual({ freq: 'daily', interval: 1 });
    // no freq means the scheduler builds no rule, so the report never runs, whatever rrule says
    expect(cadenceOf({ rrule: 'FREQ=DAILY;INTERVAL=1' })).toEqual({ freq: 'none', interval: 1 });
    expect(scheduleWordOf(DAILY)).toBe('daily');
    expect(scheduleWordOf(null)).toBe('none');
    expect(cadenceOf(null)).toEqual({ freq: 'none', interval: 1 });
  });

  it('five minutes in rrule is a report the scheduler runs every minute, so minutely finds it and every 5 minutes does not', () => {
    // deliberate: this row used to mean every 5 minutes, but the scheduler never read that step
    expect(cadenceOf(EVERY_FIVE_MINUTES)).toEqual({ freq: 'minutely', interval: 1 });
    expect(matchesSchedule(EVERY_FIVE_MINUTES, parseScheduleQuery('minutely'))).toBe(true);
    expect(matchesSchedule(EVERY_FIVE_MINUTES, parseScheduleQuery('every 1 minute'))).toBe(true);
    expect(matchesSchedule(EVERY_FIVE_MINUTES, parseScheduleQuery('every 5 minutes'))).toBe(false);
  });

  it('the cadence form takes weeks, months and years besides minutes, hours and days', () => {
    expect(parseScheduleQuery('every 2 weeks')).toEqual({ kind: 'cadence', freq: 'weekly', interval: 2 });
    expect(parseScheduleQuery('every 1 month')).toEqual({ kind: 'cadence', freq: 'monthly', interval: 1 });
    expect(parseScheduleQuery('every 3 years')).toEqual({ kind: 'cadence', freq: 'yearly', interval: 3 });
    expect(parseScheduleQuery('every 1 week')).toEqual({ kind: 'cadence', freq: 'weekly', interval: 1 });
  });

  it('a cadence longer than one step finds nothing, since the scheduler runs every report with a step of one', () => {
    const weekly = { freq: 'weekly' };

    expect(matchesSchedule(weekly, parseScheduleQuery('every 2 weeks'))).toBe(false);
    expect(matchesSchedule(weekly, parseScheduleQuery('every 1 week'))).toBe(true);
    expect(matchesSchedule(weekly, parseScheduleQuery('weekly'))).toBe(true);
    expect(matchesSchedule({ freq: 'monthly' }, parseScheduleQuery('every 3 months'))).toBe(false);
  });

  it('the word form matches the daily report and the cadence form needs the same unit', () => {
    expect(matchesSchedule(DAILY, parseScheduleQuery('daily'))).toBe(true);
    expect(matchesSchedule(DAILY, parseScheduleQuery('every 1 day'))).toBe(true);
    expect(matchesSchedule(DAILY, parseScheduleQuery('every 5 minutes'))).toBe(false);
    expect(matchesSchedule(DAILY, parseScheduleQuery('every 24 hours'))).toBe(false);
    expect(matchesSchedule(DAILY, parseScheduleQuery('every 1 week'))).toBe(false);
    expect(matchesSchedule(null, parseScheduleQuery('none'))).toBe(true);
  });

  it('a report that stores no interval runs every single unit, the way the scheduler and the report form treat it', () => {
    const storedByTheForm = { freq: 'daily', hour: [14], rrule: 'every day at 14', tzid: 'Etc/UTC' };

    expect(cadenceOf(storedByTheForm)).toEqual({ freq: 'daily', interval: 1 });
    expect(matchesSchedule(storedByTheForm, parseScheduleQuery('daily'))).toBe(true);
    expect(matchesSchedule(storedByTheForm, parseScheduleQuery('every 1 day'))).toBe(true);
    expect(matchesSchedule(storedByTheForm, parseScheduleQuery('every 2 days'))).toBe(false);
  });

  it('a schedule that does not repeat has no step, so none and once still find their reports', () => {
    const unknownRuleWithStep = { rrule: 'FREQ=SECONDLY;INTERVAL=3' };
    const onceWithStep = { freq: 'once', interval: 4 };

    expect(cadenceOf(unknownRuleWithStep)).toEqual({ freq: 'none', interval: 1 });
    expect(cadenceOf(onceWithStep)).toEqual({ freq: 'once', interval: 1 });
    expect(matchesSchedule(unknownRuleWithStep, parseScheduleQuery('none'))).toBe(true);
    expect(matchesSchedule(onceWithStep, parseScheduleQuery('once'))).toBe(true);
    expect(carriedSchedules([unknownRuleWithStep, onceWithStep])).toEqual(['none', 'once']);
  });

  it('the cadence form is read whatever the spacing and the case', () => {
    expect(parseScheduleQuery('EVERY  5   Minutes')).toEqual({ kind: 'cadence', freq: 'minutely', interval: 5 });
    expect(parseScheduleQuery('every 2 hours')).toEqual({ kind: 'cadence', freq: 'hourly', interval: 2 });
    expect(parseScheduleQuery(' Every 2 WEEKS ')).toEqual({ kind: 'cadence', freq: 'weekly', interval: 2 });
    expect(parseScheduleQuery('Daily')).toEqual({ kind: 'word', word: 'daily' });
  });

  it('anything else is 400 naming the accepted forms and the schedules the visible reports carry', () => {
    expect(statusOf(() => parseScheduleQuery('banana', ['daily']))).toBe(HttpStatus.BAD_REQUEST);
    expect(statusOf(() => parseScheduleQuery('every 0 minutes', ['daily']))).toBe(HttpStatus.BAD_REQUEST);
    expect(statusOf(() => parseScheduleQuery('every -2 days', ['daily']))).toBe(HttpStatus.BAD_REQUEST);
    expect(statusOf(() => parseScheduleQuery('every 2.5 days', ['daily']))).toBe(HttpStatus.BAD_REQUEST);
    expect(statusOf(() => parseScheduleQuery('every days', ['daily']))).toBe(HttpStatus.BAD_REQUEST);
    expect(statusOf(() => parseScheduleQuery('every 2 days please', ['daily']))).toBe(HttpStatus.BAD_REQUEST);
    // the unit is looked up in the unit table only, never in what every object carries
    expect(statusOf(() => parseScheduleQuery('every 2 constructor', ['daily']))).toBe(HttpStatus.BAD_REQUEST);
    expect(statusOf(() => parseScheduleQuery('every 2 __proto__', ['daily']))).toBe(HttpStatus.BAD_REQUEST);

    const banana = refusalOf(() => parseScheduleQuery('banana', ['daily', 'none']));
    expect(banana.message).toContain('every <N> minutes|hours|days|weeks|months|years');
    expect(banana.message).toContain('daily, none');
    expect(banana.data.carried).toEqual(['daily', 'none']);

    const fortnights = refusalOf(() => parseScheduleQuery('every 2 fortnights', ['weekly', 'daily', 'weekly']));
    expect(fortnights.data.accepted_cadence).toBe('every <N> minutes|hours|days|weeks|months|years');
    expect(fortnights.data.carried).toEqual(['daily', 'weekly']);
  });

  it('the schedules a set of reports carries are printed the way a caller would type them, with the step the scheduler runs', () => {
    expect(carriedSchedules([DAILY, EVERY_FIVE_MINUTES, null])).toEqual(['daily', 'minutely', 'none']);
    expect(carriedSchedules([{ freq: 'daily', rrule: 'FREQ=DAILY;INTERVAL=2' }, { freq: 'monthly' }])).toEqual(['daily', 'monthly']);
    expect(carriedSchedules([DAILY, { freq: 'daily', interval: 2 }])).toEqual(['daily']);
  });

  it('every schedule the 400 lists finds the reports it was listed for, and only those', () => {
    const everyTwoDays = { freq: 'daily', interval: 2 };
    const reports = [DAILY, everyTwoDays, EVERY_FIVE_MINUTES, { freq: 'yearly', month: [1] }, null];

    for (const listed of carriedSchedules(reports)) {
      const found = reports.filter((recurrence) => matchesSchedule(recurrence, parseScheduleQuery(listed)));
      expect(found).toEqual(reports.filter((recurrence) => carriedSchedules([recurrence])[0] === listed));
    }
  });
});
