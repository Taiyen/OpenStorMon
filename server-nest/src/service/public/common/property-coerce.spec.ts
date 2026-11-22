import {
  coerceProperty,
  matchesCondition,
  parseQuantity,
  parseUnitToken,
  PropertyCoerceError,
  PropertyCondition,
  PropertyDefinition,
} from '../../../common/util/PropertyCoerce';

// Lives here and not beside PropertyCoerce.ts: `common/` is shared with the UI build, which must not see jest specs.

/** Dictionary rows as Virtualization.ts (vmware/esxi) and Lan.ts define them. */
const CORES: PropertyDefinition = { label: 'Cores' };
const MEMORY: PropertyDefinition = { label: 'Memory', unit: 'bytes', defaultPrefix: 'Gi', decimal: 0 };
const UPTIME: PropertyDefinition = { label: 'Uptime', unit: 'days', decimal: 0 };
const START_TIME: PropertyDefinition = { label: 'Start Time', type: 'timestamp', unit: 'timestamp' };
const RAW_MEMORY = '549648439705.6'; // bytes, real telemetry precision

function condition(partial: Partial<PropertyCondition> & { op: PropertyCondition['op']; value: string | number }): PropertyCondition {
  return { key: 'p', ...partial };
}

function coerceError(fn: () => unknown): PropertyCoerceError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(PropertyCoerceError);
    return error as PropertyCoerceError;
  }
  throw new Error('expected a PropertyCoerceError');
}

function reasonOf(error: PropertyCoerceError): { property: string; reason: string } {
  return { property: error.property, reason: error.reason };
}

describe('parseQuantity / parseUnitToken', () => {
  it('reads bare numbers, SI suffixes with and without a space, and leaves unknown text alone', () => {
    expect(parseQuantity('32')).toEqual({ number: 32, prefix: null, core: null, unit: null });
    expect(parseQuantity('512MB')).toEqual({ number: 512, prefix: 'M', core: 'B', unit: 'bytes' });
    expect(parseQuantity('10.50 GB')).toEqual({ number: 10.5, prefix: 'G', core: 'B', unit: 'bytes' });
    expect(parseQuantity('2 GiB')).toEqual({ number: 2, prefix: 'Gi', core: 'B', unit: 'bytes' });
    expect(parseQuantity('99 days')).toEqual({ number: 99, prefix: null, core: 'days', unit: 'days' });
    expect(parseQuantity('N/A')).toBeNull();
    expect(parseQuantity('VMware ESXi 7.0.0 build-15843807')).toBeNull();
  });

  it('unit tokens: GB and GiB are prefix G on bytes; MHz is M on hertz; vCPU is a known core without prefix', () => {
    expect(parseUnitToken('GB')).toEqual({ prefix: 'G', core: 'B', unit: 'bytes' });
    expect(parseUnitToken('GiB')).toEqual({ prefix: 'Gi', core: 'B', unit: 'bytes' });
    expect(parseUnitToken('MHz')).toEqual({ prefix: 'M', core: 'Hz', unit: 'hertz' });
    expect(parseUnitToken('%')).toEqual({ prefix: null, core: '%', unit: 'percent' });
    expect(parseUnitToken('vCPU')).toEqual({ prefix: null, core: 'vCPU', unit: 'vcpu' });
    expect(parseUnitToken('cores')).toEqual({ prefix: null, core: 'cores', unit: null });
    expect(parseUnitToken('')).toBeNull();
  });
});

describe('coerceProperty', () => {
  it('silent dictionary + numeric raw: number inferred as the UI does, unit null (canonical hw_numCpuCores)', () => {
    expect(coerceProperty('hw_numCpuCores', CORES, '32')).toEqual({ raw: '32', value: 32, unit: null, type: 'number', label: 'Cores' });
  });

  it('dictionary unit bytes: value stays in the base, display uses defaultPrefix with the UI header string', () => {
    const typed = coerceProperty('host_memorySize_gb', MEMORY, RAW_MEMORY);
    expect(typed).toEqual({
      raw: RAW_MEMORY,
      value: 549648439705.6,
      unit: 'bytes',
      type: 'number',
      label: 'Memory',
      display: { value: 512, unit: 'GiB' },
    });
  });

  it('silent dictionary + SI suffix: base from the recognised core (bytes → 1024)', () => {
    expect(coerceProperty('min_wal_size', undefined, '512MB')).toEqual({ raw: '512MB', value: 536870912, unit: 'bytes', type: 'number', label: 'min_wal_size' });
  });

  it('silent dictionary + text: string, value = raw; a date-looking raw is not guessed as a date', () => {
    expect(coerceProperty('sw_fullName', { label: 'Version' }, 'VMware ESXi 7.0.0 build-15843807').type).toBe('string');
    const cert = coerceProperty('cert_next_expiry', { label: 'Next Cert Expiry' }, '2027-08-03 13:10:12');
    expect(cert.type).toBe('string');
    expect(cert.value).toBe('2027-08-03 13:10:12');
  });

  it('timestamp dictionary type: epoch seconds and date strings become ISO 8601', () => {
    expect(coerceProperty('start_time', START_TIME, '1700000000').value).toBe('2023-11-14T22:13:20.000Z');
    expect(coerceProperty('start_time', START_TIME, '2022-08-26T13:02:05.000Z').value).toBe('2022-08-26T13:02:05.000Z');
    expect(coerceProperty('start_time', START_TIME, 'never').value).toBe('never');
  });

  it('days dictionary unit: number in days, display uses the known decimal count (NG shortcut Day)', () => {
    expect(coerceProperty('esxi_uptime_days', UPTIME, '99')).toEqual({
      raw: '99', value: 99, unit: 'days', type: 'number', label: 'Uptime', display: { value: 99, unit: 'Day' },
    });
  });

  it('percent and IOPS: no prefix, dictionary decimals 0 — display rounds like the graph', () => {
    expect(coerceProperty('cpu', { label: 'CPU', unit: 'percent', decimal: 0 }, '99.7')).toEqual({
      raw: '99.7', value: 99.7, unit: 'percent', type: 'number', label: 'CPU', display: { value: 100, unit: '%' },
    });
    expect(coerceProperty('write_iops', { label: 'Write', unit: 'io_per_second', defaultPrecision: 0 }, '0.002979')).toEqual({
      raw: '0.002979', value: 0.002979, unit: 'io_per_second', type: 'number', label: 'Write', display: { value: 0, unit: 'IOPS' },
    });
  });

  it('silent dictionary + bare number: no display (do not invent decimals)', () => {
    expect(coerceProperty('hw_numCpuCores', CORES, '32').display).toBeUndefined();
  });
});

describe('matchesCondition — step 1, dictionary unit', () => {
  it('filter with GB or GiB is converted to bytes with base 1024 (Q17)', () => {
    expect(matchesCondition(MEMORY, RAW_MEMORY, condition({ op: 'gt', value: 256, unit: 'GB' }))).toBe(true);
    expect(matchesCondition(MEMORY, RAW_MEMORY, condition({ op: 'gt', value: 256, unit: 'GiB' }))).toBe(true);
    expect(matchesCondition(MEMORY, RAW_MEMORY, condition({ op: 'gt', value: 600, unit: 'GB' }))).toBe(false);
    expect(matchesCondition(MEMORY, RAW_MEMORY, condition({ op: 'lt', value: 1, unit: 'TB' }))).toBe(true);
  });

  it('bare filter value on a unit property is taken in the base unit; any word that is not the dictionary unit is 400 (N1: lowercase gb)', () => {
    expect(matchesCondition(MEMORY, RAW_MEMORY, condition({ op: 'gt', value: 549648439705 }))).toBe(true);
    expect(matchesCondition(UPTIME, '99', condition({ op: 'gt', value: 30 }))).toBe(true);
    expect(matchesCondition(UPTIME, '99', condition({ op: 'gt', value: 30, unit: 'days' }))).toBe(true);
    expect(reasonOf(coerceError(() => matchesCondition(MEMORY, RAW_MEMORY, condition({ key: 'host_memorySize_gb', op: 'gt', value: 256, unit: 'gb' })))))
      .toEqual({ property: 'host_memorySize_gb', reason: "unit 'gb' does not match dictionary unit 'bytes'" });
    expect(reasonOf(coerceError(() => matchesCondition({ label: 'Cores', unit: 'cpu_core' }, '32', condition({ key: 'cores', op: 'gt', value: 8, unit: 'cores' })))).reason)
      .toBe("unit 'cores' does not match dictionary unit 'cpu_core'");
    expect(reasonOf(coerceError(() => matchesCondition(UPTIME, '99', condition({ key: 'esxi_uptime_days', op: 'gt', value: 30, unit: 'hours' })))).reason)
      .toBe("unit 'hours' does not match dictionary unit 'days'");
  });

  it('a unit that is not the dictionary unit is 400 with property and reason', () => {
    const error = coerceError(() => matchesCondition(MEMORY, RAW_MEMORY, condition({ key: 'host_memorySize_gb', op: 'gt', value: 1, unit: 'MHz' })));
    expect(reasonOf(error)).toEqual({ property: 'host_memorySize_gb', reason: "unit 'MHz' does not match dictionary unit 'bytes'" });
  });

  it('a raw that is not numeric under a unit property just does not match an ordering filter', () => {
    expect(matchesCondition(MEMORY, 'N/A', condition({ op: 'gt', value: 1, unit: 'GB' }))).toBe(false);
  });
});

describe('matchesCondition — dictionary silent', () => {
  it('step 3: bare numbers on both sides compare numerically (Q16); a count word on the filter is not a unit', () => {
    expect(matchesCondition(CORES, '32', condition({ op: 'gt', value: 8 }))).toBe(true);
    expect(matchesCondition(CORES, '4', condition({ op: 'gt', value: 8 }))).toBe(false);
    expect(matchesCondition(undefined, '4', condition({ op: 'gt', value: 2, unit: 'vCPU' }))).toBe(true);
    expect(matchesCondition(undefined, '4', condition({ op: 'gt', value: 2, unit: 'cores' }))).toBe(true);
    expect(matchesCondition(undefined, '4', condition({ op: 'eq', value: '4' }))).toBe(true);
  });

  it('step 2: SI prefix on both sides → common base from the recognised core; a prefix-less same core on one side is fine', () => {
    expect(matchesCondition(undefined, '512MB', condition({ op: 'lt', value: 1, unit: 'GB' }))).toBe(true);
    expect(matchesCondition(undefined, '512MB', condition({ op: 'gt', value: 600, unit: 'B' }))).toBe(true);
    expect(matchesCondition(undefined, '99 days', condition({ op: 'gt', value: 30, unit: 'days' }))).toBe(true);
    expect(matchesCondition(undefined, '99 days', condition({ op: 'gt', value: 30 }))).toBe(true);
    expect(matchesCondition(undefined, '10.50 GB', condition({ op: 'gt', value: 10000, unit: 'MB' }))).toBe(true);
    expect(matchesCondition(undefined, '10.50 GB', condition({ op: 'gt', value: 11, unit: 'GB' }))).toBe(false);
  });

  it('step 4: a recognised unit on exactly one side is 400', () => {
    const rawBare = coerceError(() => matchesCondition(undefined, '4', condition({ key: 'vCPU', op: 'gt', value: 2, unit: 'GB' })));
    expect(reasonOf(rawBare).property).toBe('vCPU');
    const filterBare = coerceError(() => matchesCondition(undefined, '512MB', condition({ key: 'min_wal_size', op: 'gt', value: 600 })));
    expect(reasonOf(filterBare).reason).toContain('carries a unit but the filter does not');
    const cores = coerceError(() => matchesCondition(undefined, '512MB', condition({ key: 'min_wal_size', op: 'gt', value: 1, unit: 'GHz' })));
    expect(reasonOf(cores).reason).toContain("does not match the value unit 'B'");
    const hours = coerceError(() => matchesCondition(undefined, '99 days', condition({ key: 'uptime', op: 'gt', value: 30, unit: 'hours' })));
    expect(reasonOf(hours).reason).toContain("does not match the value unit 'days'");
  });

  it('strings: contains is a case-insensitive substring, eq/ne exact, ordering never matches, N/A never matches', () => {
    expect(matchesCondition(undefined, 'Debian 11 x64', condition({ op: 'contains', value: 'debian 11' }))).toBe(true);
    expect(matchesCondition(undefined, 'Ubuntu 22.04', condition({ op: 'contains', value: 'Debian 11' }))).toBe(false);
    expect(matchesCondition(undefined, 'unused', condition({ op: 'eq', value: 'unused' }))).toBe(true);
    expect(matchesCondition(undefined, 'unused', condition({ op: 'ne', value: 'unused' }))).toBe(false);
    expect(matchesCondition(undefined, 'unused', condition({ op: 'gt', value: 'a' }))).toBe(false);
    expect(matchesCondition(undefined, 'N/A', condition({ op: 'gt', value: 1 }))).toBe(false);
    expect(matchesCondition(undefined, null, condition({ op: 'eq', value: 'x' }))).toBe(false);
  });
});

describe('matchesCondition — timestamps (Q18)', () => {
  const inTenDays = new Date(Date.now() + 10 * 86_400_000).toISOString();

  it('window unit days / hours compares the distance from now', () => {
    expect(matchesCondition(START_TIME, inTenDays, condition({ op: 'lt', value: 30, unit: 'days' }))).toBe(true);
    expect(matchesCondition(START_TIME, inTenDays, condition({ op: 'lt', value: 5, unit: 'days' }))).toBe(false);
    expect(matchesCondition(START_TIME, inTenDays, condition({ op: 'gt', value: 200, unit: 'hours' }))).toBe(true);
  });

  it('an ISO date compares absolutely; a bare number is "window missing"', () => {
    expect(matchesCondition(START_TIME, inTenDays, condition({ op: 'gt', value: '2020-01-01' }))).toBe(true);
    const error = coerceError(() => matchesCondition(START_TIME, inTenDays, condition({ key: 'start_time', op: 'lt', value: 30 })));
    expect(reasonOf(error).reason).toContain('window missing');
    const notDate = coerceError(() => matchesCondition(START_TIME, inTenDays, condition({ key: 'start_time', op: 'lt', value: 'soon' })));
    expect(reasonOf(notDate).reason).toContain('not an ISO date');
  });

  it('a date-looking raw under a silent dictionary is not a timestamp: a window unit on it is 400 naming the gap', () => {
    const error = coerceError(() => matchesCondition({ label: 'Next Cert Expiry' }, '2027-08-03 13:10:12', condition({ key: 'cert_next_expiry', op: 'lt', value: 30, unit: 'days' })));
    expect(reasonOf(error).reason).toBe('property has no timestamp type in the dictionary');
  });

  it('older_than / newer_than compare against now minus N of the window unit', () => {
    const ninetyDaysAgo = new Date(Date.now() - 90 * 86_400_000).toISOString();
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000).toISOString();
    expect(matchesCondition(START_TIME, ninetyDaysAgo, condition({ op: 'older_than', value: 30, unit: 'days' }))).toBe(true);
    expect(matchesCondition(START_TIME, tenDaysAgo, condition({ op: 'older_than', value: 30, unit: 'days' }))).toBe(false);
    expect(matchesCondition(START_TIME, tenDaysAgo, condition({ op: 'newer_than', value: 30, unit: 'days' }))).toBe(true);
    expect(matchesCondition(START_TIME, ninetyDaysAgo, condition({ op: 'newer_than', value: 30, unit: 'days' }))).toBe(false);
  });

  it('older_than needs a timestamp property and a window unit', () => {
    const error = coerceError(() => matchesCondition(CORES, '32', condition({ key: 'hw_numCpuCores', op: 'older_than', value: 30, unit: 'days' })));
    expect(reasonOf(error).reason).toBe('property has no timestamp type in the dictionary');
    const missing = coerceError(() => matchesCondition(START_TIME, inTenDays, condition({ key: 'start_time', op: 'older_than', value: 30 })));
    expect(reasonOf(missing).reason).toContain('window missing');
  });
});
