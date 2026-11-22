import { UNIT_PREFIX } from '@const/pageResponse.constants';
import { SHORTCUT, UNIT } from '@const/subsystemMetricsResponse.constants';
import { IMetric } from '@dto/architecture.dto';
import { describe, expect, it } from 'vitest';
import { UnitHelper } from './UnitHelper';

const BYTES = SHORTCUT[UNIT.bytes];
const BYTES_PER_SECOND = SHORTCUT[UNIT.bytes_per_second];
const PERCENT = SHORTCUT[UNIT.percent];
const MEGA_BYTES_PER_SECOND = UNIT_PREFIX.mega + BYTES_PER_SECOND;

describe('UnitHelper.formatUnitColHeader', () => {
  it('appends the unit in brackets', () => {
    expect(UnitHelper.formatUnitColHeader('Read', MEGA_BYTES_PER_SECOND)).toBe(`Read [${MEGA_BYTES_PER_SECOND}]`);
  });

  it('skips the separator after a trailing newline', () => {
    expect(UnitHelper.formatUnitColHeader('Read\n', MEGA_BYTES_PER_SECOND)).toBe(`Read\n[${MEGA_BYTES_PER_SECOND}]`);
  });

  it('returns the bare name without a unit or when the name is the unit', () => {
    expect(UnitHelper.formatUnitColHeader('Read', undefined)).toBe('Read');
    expect(UnitHelper.formatUnitColHeader(PERCENT, PERCENT)).toBe(PERCENT);
  });
});

describe('UnitHelper prefix and shortcut', () => {
  it('prefers the metric default prefix', () => {
    expect(UnitHelper.getMetricPrefix({ defaultPrefix: UNIT_PREFIX.giga, shortcut: BYTES, unit: UNIT.bytes })).toBe(UNIT_PREFIX.giga);
  });

  it('derives the prefix from the unit when no default is set', () => {
    expect(UnitHelper.getMetricPrefix({ shortcut: BYTES_PER_SECOND, unit: UNIT.bytes_per_second })).toBe(UNIT_PREFIX.mega);
    expect(UnitHelper.getMetricPrefix({ shortcut: PERCENT, unit: UNIT.percent })).toBeNull();
    expect(UnitHelper.getMetricPrefix(undefined)).toBeUndefined();
  });

  it('joins prefix and shortcut, tolerating missing parts', () => {
    expect(UnitHelper.getMetricShortcut({ defaultPrefix: UNIT_PREFIX.gibi, shortcut: BYTES, unit: UNIT.bytes })).toBe(UNIT_PREFIX.gibi + BYTES);
    expect(UnitHelper.getMetricShortcut({ shortcut: PERCENT, unit: UNIT.percent })).toBe(PERCENT);
    expect(UnitHelper.getMetricShortcut(undefined)).toBe('');
  });
});

describe('UnitHelper option builders', () => {
  const metric = { metric: 'read', label: 'Read', shortcut: BYTES_PER_SECOND, unit: UNIT.bytes_per_second } as IMetric;

  it('metric2option carries value, labels, unit info and the source metric', () => {
    const opt = UnitHelper.metric2option(metric);
    expect(opt).toMatchObject({ value: 'read', label: 'Read', text: 'Read', detail: MEGA_BYTES_PER_SECOND, shortcut: MEGA_BYTES_PER_SECOND, prefix: UNIT_PREFIX.mega, unit: UNIT.bytes_per_second });
    expect(opt.base).toBe(metric);
  });

  it('metric2detailOption keeps the metric and adds the sized shortcut', () => {
    const opt = UnitHelper.metric2detailOption(metric);
    expect(opt).toEqual({ ...metric, detail: MEGA_BYTES_PER_SECOND });
  });
});
