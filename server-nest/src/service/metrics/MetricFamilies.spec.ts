jest.mock('./MetricsWrapper', () => ({
  MetricsWrapper: { getMetricFindClass: (...args: unknown[]) => mockGetMetricFindClass(...args) },
}));

import { MetricFamilies, MetricFamilyTable } from './MetricFamilies';

const mockGetMetricFindClass = jest.fn();

// unit words only: a percent is a share of something, not the same quantity in another unit
const UNIT_WORDS = new Set(['bits', 'bytes', 'kb', 'mb', 'gb', 'tb', 'kbps', 'mbps', 'gbps', 'ms', 'us', 'ns', 'sec', 'hz', 'khz', 'mhz', 'ghz']);

function quantityOf(key: string): string {
  return key.toLowerCase().split(/[_\W]+/).filter((word) => word && !UNIT_WORDS.has(word)).join('_');
}

// keys that name the same quantity as another key of the family once the unit word is dropped (bits_data_in / data_in)
function unitVariantKeys(keys: string[]): string[] {
  const byQuantity = new Map<string, string[]>();
  keys.forEach((key) => byQuantity.set(quantityOf(key), [...(byQuantity.get(quantityOf(key)) ?? []), key]));
  return Array.from(byQuantity.values()).filter((group) => group.length > 1).flat();
}

const TABLE: MetricFamilyTable = {
  version: 1,
  families: ['cpu_utilization', 'iops', 'latency'],
  grains: {
    'vmware/vm': {
      cpu_utilization: { keys: ['cpu_costop_percent', 'cpu_utilization_percent', 'vm_cpu_ready'], default: 'cpu_utilization_percent', default_from: 'defaultSuperlativeMetric' },
    },
    'azure/vm': { cpu_utilization: { keys: ['cpu_util'], default: 'cpu_util' } },
    'morpheus/vm': { cpu_utilization: { keys: ['cpu_system_percent', 'cpu_user_percent'], default: null } },
    'power/vm': { cpu_frequency: { keys: ['cpu_hz'], default: 'cpu_hz' } },
    'eseries/device': { iops: { keys: ['iops_total'], default: 'iops_total' } },
    'demolan/port': {
      utilization: { keys: ['utilization_in', 'utilization_out'], default: 'utilization_in', default_from: 'defaultSuperlativeMetric' },
      throughput: { keys: ['bits_data_in', 'data_in'], default: 'bits_data_in', default_from: 'override' },
      memory: { keys: ['mem_free', 'mem_used'], default: 'mem_used', default_from: 'curated' },
      errors: { keys: ['crc', 'drops'], default: null },
    },
  },
};

describe('MetricFamilies (the curated table)', () => {
  afterAll(() => MetricFamilies.useTable(null));

  describe('the pick per grain', () => {
    beforeEach(() => {
      MetricFamilies.useTable(TABLE);
      mockGetMetricFindClass.mockReset();
      mockGetMetricFindClass.mockResolvedValue({ unit: 'percent', shortcut: '%' });
    });

    it('a curated default narrows a family with several keys; the only key needs no default', () => {
      expect(MetricFamilies.keyFor('vmware', 'vm', 'cpu_utilization')).toEqual({ key: 'cpu_utilization_percent' });
      expect(MetricFamilies.keyFor('azure', 'vm', 'cpu_utilization')).toEqual({ key: 'cpu_util' });
    });

    it('several keys without a curated default are ambiguous and name the candidates — never a first-key pick (Q42)', () => {
      expect(MetricFamilies.keyFor('morpheus', 'vm', 'cpu_utilization')).toEqual({
        key: null, reason: 'ambiguous', keys: ['cpu_system_percent', 'cpu_user_percent'],
      });
    });

    it('a grain the table does not know, or a family the grain does not carry, is no_family', () => {
      expect(MetricFamilies.keyFor('vmware', 'esxi', 'cpu_utilization')).toEqual({ key: null, reason: 'no_family' });
      expect(MetricFamilies.keyFor('vmware', 'vm', 'latency')).toEqual({ key: null, reason: 'no_family' });
    });

    it('the grain\'s own usual measure is only one its grain fields chose; every family default is that family\'s usual metric', () => {
      expect(MetricFamilies.grainDefaults('demolan', 'port')).toEqual(['utilization_in']);
      expect(MetricFamilies.familyDefaults('demolan', 'port').sort()).toEqual(['bits_data_in', 'mem_used', 'utilization_in']);
      // counterexample: a family with no default and a grain the table does not know mark nothing
      expect(MetricFamilies.familyDefaults('morpheus', 'vm')).toEqual([]);
      expect(MetricFamilies.familyDefaults('vmware', 'esxi')).toEqual([]);
    });

    it('only the families of the table exist; anything else is unknown (the door answers 400)', () => {
      expect(MetricFamilies.knows('cpu_utilization')).toBe(true);
      expect(MetricFamilies.knows('cpu')).toBe(false);
    });
  });

  describe('the unit of the picked key comes from the dictionary', () => {
    beforeEach(() => {
      MetricFamilies.useTable(TABLE);
      mockGetMetricFindClass.mockReset();
    });

    it('the requested word and the dictionary unit are the same measure: % = percent, GHz = hertz, IOPS = io_per_second', async () => {
      mockGetMetricFindClass.mockResolvedValue({ unit: 'percent', shortcut: '%' });
      expect(await MetricFamilies.metricFor('vmware', 'vm', 'cpu_utilization', '%'))
        .toEqual({ key: 'cpu_utilization_percent', unit: 'percent', shortcut: '%' });

      mockGetMetricFindClass.mockResolvedValue({ unit: 'hertz', shortcut: 'Hz' });
      expect(await MetricFamilies.metricFor('power', 'vm', 'cpu_frequency', 'GHz'))
        .toEqual({ key: 'cpu_hz', unit: 'hertz', shortcut: 'Hz' });

      mockGetMetricFindClass.mockResolvedValue({ unit: 'io_per_second', shortcut: 'IOPS' });
      expect(await MetricFamilies.metricFor('eseries', 'device', 'iops', 'IOPS'))
        .toEqual({ key: 'iops_total', unit: 'io_per_second', shortcut: 'IOPS' });
    });

    it('% never meets GHz: a key measured in another unit is reason "unit" and contributes nothing (§9 gate 4)', async () => {
      mockGetMetricFindClass.mockResolvedValue({ unit: 'hertz', shortcut: 'Hz' });
      expect(await MetricFamilies.metricFor('vmware', 'vm', 'cpu_utilization', '%')).toEqual({
        key: null, reason: 'unit', keys: ['cpu_utilization_percent'], unit: 'hertz', shortcut: 'Hz',
      });
    });

    it('a dictionary that says nothing about the unit cannot confirm the request: reason "unit"', async () => {
      mockGetMetricFindClass.mockResolvedValue({});
      expect((await MetricFamilies.metricFor('azure', 'vm', 'cpu_utilization', '%')).reason).toBe('unit');
      // without a requested unit the key is taken as it is (the caller asked for the family only)
      expect((await MetricFamilies.metricFor('azure', 'vm', 'cpu_utilization')).key).toBe('cpu_util');
    });

    it('an ambiguous or unknown family never queries the dictionary', async () => {
      expect((await MetricFamilies.metricFor('morpheus', 'vm', 'cpu_utilization', '%')).reason).toBe('ambiguous');
      expect(mockGetMetricFindClass).not.toHaveBeenCalled();
    });

    it('a unit word the product does not know is not a unit', () => {
      expect(MetricFamilies.unitOf('%')).toBe('percent');
      expect(MetricFamilies.unitOf('GHz')).toBe('hertz');
      expect(MetricFamilies.unitOf('bananas')).toBeNull();
    });
  });

  describe('the generated data file (gate §9.2)', () => {
    beforeAll(() => MetricFamilies.useTable(null));

    it('is on disk and carries the curated grains', () => {
      const table = MetricFamilies.table();
      expect(table.version).toBe(1);
      expect(Object.keys(table.grains).length).toBeGreaterThan(700);
      expect(MetricFamilies.families()).toContain('cpu_utilization');
    });

    it('every default is one of its own keys', () => {
      const table = MetricFamilies.table();
      const wrong: string[] = [];
      for (const [grain, families] of Object.entries(table.grains)) {
        for (const [family, entry] of Object.entries(families)) {
          if (entry.default !== null && !entry.keys.includes(entry.default)) {
            wrong.push(`${grain}.${family}`);
          }
        }
      }
      expect(wrong).toEqual([]);
    });

    it('the §F.6 flaw is fixed at the source (owner, 12. 9. evening): cpu_utilization on vmware/vm is the one utilization key', () => {
      const entry = MetricFamilies.entry('vmware', 'vm', 'cpu_utilization');
      expect(entry.keys).toEqual(['cpu_utilization_percent']);
      expect(entry.keys).not.toEqual(expect.arrayContaining(['cpu_costop_percent', 'vm_cpu_ready']));
      expect(entry.default).toBe('cpu_utilization_percent');
      expect(MetricFamilies.keyFor('vmware', 'vm', 'cpu_utilization').key).toBe('cpu_utilization_percent');
    });

    it('every family that stores one quantity in two units names its usual key, and NG marks it as the family\'s usual metric', () => {
      const table = MetricFamilies.table();
      const found: string[] = [];
      const missing: string[] = [];
      for (const [grain, families] of Object.entries(table.grains)) {
        const [hwType, subsystem] = grain.split('/');
        for (const [family, entry] of Object.entries(families)) {
          const variants = unitVariantKeys(entry.keys);
          if (!variants.length) {
            continue;
          }
          found.push(`${grain}.${family}`);
          if (!entry.default || !variants.includes(entry.default) || !MetricFamilies.familyDefaults(hwType, subsystem).includes(entry.default)) {
            missing.push(`${grain}.${family}`);
          }
        }
      }
      expect(found.length).toBeGreaterThanOrEqual(28);
      expect(missing).toEqual([]);
    });

    it('the usual throughput key is the unit NG charts first: bits on LAN gear, bytes on SAN switches', () => {
      for (const grain of ['fortigate/device', 'fortigate/physical', 'fortiswitch/device', 'firewallcisco/device', 'lancisco/physical', 'lanothers/vlan']) {
        const [hwType, subsystem] = grain.split('/');
        expect([grain, MetricFamilies.keyFor(hwType, subsystem, 'throughput').key]).toEqual([grain, 'bits_data_in']);
      }
      for (const grain of ['sanbrcd/sanport', 'sanbrcdrestapi/device', 'sancisco/sanport', 'sannav/device']) {
        const [hwType, subsystem] = grain.split('/');
        expect([grain, MetricFamilies.keyFor(hwType, subsystem, 'throughput').key]).toEqual([grain, 'data_in']);
      }
      // the unit choice is the family's; the grain's own usual measure stays the one its grain fields chose
      expect(MetricFamilies.grainDefaults('fortigate', 'device')).toEqual(['cpu_usage']);
      expect(MetricFamilies.familyDefaults('fortigate', 'device').sort()).toEqual(['bits_data_in', 'cpu_usage']);
      expect(MetricFamilies.grainDefaults('fortigate', 'physical')).toEqual(['utilization_in']);
    });

    it('a unit choice never becomes a grain\'s usual measure, also where the grain has no other one', () => {
      const table = MetricFamilies.table();
      const unitOnly = Object.entries(table.grains)
        .filter(([, families]) => Object.values(families).some((entry) => entry.default_from === 'override'))
        .map(([grain]) => grain);
      expect(unitOnly.length).toBeGreaterThanOrEqual(25);
      for (const grain of unitOnly) {
        const [hwType, subsystem] = grain.split('/');
        const throughput = MetricFamilies.entry(hwType, subsystem, 'throughput');
        expect([grain, MetricFamilies.grainDefaults(hwType, subsystem).includes(throughput.default)]).toEqual([grain, false]);
      }
      // these grains' own usual measure is a sum of both directions, which no single metric states
      for (const grain of ['lancisco/device', 'lancisco/physical', 'lancisco/portchannel', 'sanbrcd/device', 'sanbrcd/sanport', 'sancisco/device', 'sancisco/sanport']) {
        const [hwType, subsystem] = grain.split('/');
        expect([grain, MetricFamilies.grainDefaults(hwType, subsystem)]).toEqual([grain, []]);
        expect([grain, MetricFamilies.familyDefaults(hwType, subsystem)]).toEqual([grain, [MetricFamilies.keyFor(hwType, subsystem, 'throughput').key]]);
      }
    });

    it('every VM platform of the estate answers the cpu_utilization family with one key', () => {
      const grains = Object.keys(MetricFamilies.table().grains).filter((grain) => grain.endsWith('/vm'));
      const ambiguous = grains.filter((grain) => {
        const [hwType, subsystem] = grain.split('/');
        return MetricFamilies.entry(hwType, subsystem, 'cpu_utilization') && !MetricFamilies.keyFor(hwType, subsystem, 'cpu_utilization').key;
      });
      expect(grains.length).toBeGreaterThanOrEqual(11);
      expect(ambiguous).toEqual([]);
    });
  });
});
