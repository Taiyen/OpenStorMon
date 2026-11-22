jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: () => ({ findBy: mockFindBy }) }),
}));
jest.mock('../../../entity/itemProperty.entity', () => ({ ItemProperty: class ItemProperty {} }));
jest.mock('../../metrics/MetricsWrapper', () => ({
  MetricsWrapper: { getConfigurationFindClass: (...args: unknown[]) => mockGetConfigurationFindClass(...args) },
}));

import { HttpStatus } from '@nestjs/common';
import type { Item } from '@dto/architecture.dto';
import { XormonException } from '../../../exception/xormon.exception';
import { PropertyConditionFilter } from './property-filter';

const mockFindBy = jest.fn();
const mockGetConfigurationFindClass = jest.fn();

const ESXI_DICTIONARY = {
  hw_numCpuCores: { label: 'Cores' },
  host_memorySize_gb: { label: 'Memory', unit: 'bytes', defaultPrefix: 'Gi', decimal: 0 },
};
const HOST_17: Item = { item_id: 'host-17', label: '10.22.111.17', hw_type: 'vmware', subsystem: 'esxi' };
const HOST_13: Item = { item_id: 'host-13', label: '10.22.111.13', hw_type: 'vmware', subsystem: 'esxi' };
const PROPERTIES = [
  { item_id: 'host-17', property_name: 'hw_numCpuCores', property_value: '32' },
  { item_id: 'host-17', property_name: 'host_memorySize_gb', property_value: '549648439705.6' },
  { item_id: 'host-13', property_name: 'hw_numCpuCores', property_value: '8' },
];

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(XormonException);
  return (error as XormonException).getStatus();
}

describe('PropertyConditionFilter', () => {
  const filter = new PropertyConditionFilter();

  beforeEach(() => {
    mockFindBy.mockReset();
    mockFindBy.mockImplementation(async (where: { item_id: { value: string[] }; property_name?: { value: string[] } }) =>
      PROPERTIES.filter((row) => where.item_id.value.includes(row.item_id) && (!where.property_name || where.property_name.value.includes(row.property_name))),
    );
    mockGetConfigurationFindClass.mockReset();
    mockGetConfigurationFindClass.mockResolvedValue(ESXI_DICTIONARY);
  });

  it('unknown condition key is 400; measure axis is 400 pointing at timeseries/aggregate', async () => {
    expect(await statusOf(filter.filter([HOST_17], [{ key: 'no_such_key', op: 'eq', value: 1 }]))).toBe(HttpStatus.BAD_REQUEST);

    const measure = await Promise.resolve()
      .then(() => filter.assertConditions([{ axis: 'measure' as 'property', key: 'cpu', op: 'gt', value: 1 }]))
      .then(() => null, (e) => e);
    expect(measure.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(measure.getResponse().message).toContain('timeseries/aggregate');
  });

  it('a condition key outside properties is still loaded', async () => {
    const loaded = await filter.filter([HOST_13, HOST_17], [{ key: 'hw_numCpuCores', op: 'gt', value: 8 }], ['sw_fullName']);
    expect(loaded.items.map((item) => item.item_id)).toEqual(['host-17']);
    expect(mockFindBy.mock.calls[0][0].property_name.value.sort()).toEqual(['hw_numCpuCores', 'sw_fullName']);
  });

  it('a condition key matches the stored name without case and underscores', async () => {
    mockGetConfigurationFindClass.mockResolvedValue({ vCPU: { label: 'vCPU' }, powerState: { label: 'Power state' } });
    mockFindBy.mockResolvedValue([
      { item_id: 'host-17', property_name: 'vCPU', property_value: '16' },
      { item_id: 'host-13', property_name: 'vCPU', property_value: '4' },
      { item_id: 'host-17', property_name: 'powerState', property_value: 'poweredOff' },
    ]);

    const loaded = await filter.filter([HOST_13, HOST_17], [{ key: 'vcpu', op: 'gt', value: 8 }]);

    expect(loaded.items.map((item) => item.item_id)).toEqual(['host-17']);
    expect(loaded.resolved_keys).toEqual({ vcpu: 'vCPU' });

    const byState = await filter.filter([HOST_13, HOST_17], [{ key: 'power_state', op: 'eq', value: 'poweredOff' }]);
    expect(byState.items.map((item) => item.item_id)).toEqual(['host-17']);
    expect(byState.resolved_keys).toEqual({ power_state: 'powerState' });
  });

  it('two property names normalising alike are 400 naming both', async () => {
    mockGetConfigurationFindClass.mockResolvedValue({ vCPU: { label: 'vCPU' }, v_cpu: { label: 'vCPU, the other one' } });

    const error = await filter.filter([HOST_17], [{ key: 'vcpu', op: 'gt', value: 8 }]).then(() => null, (e) => e);

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error.getResponse().data.candidates).toEqual(['vCPU', 'v_cpu']);
  });

  it('an unknown key names the properties the addressed items do carry', async () => {
    const error = await filter.filter([HOST_17], [{ key: 'no_such_key', op: 'eq', value: 1 }]).then(() => null, (e) => e);

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error.getResponse().message).toContain('hw_numCpuCores');
    expect(error.getResponse().data.available).toContain('host_memorySize_gb');
  });

  it('an empty addressed set is an empty answer, not an unknown property', async () => {
    const loaded = await filter.filter([], [{ key: 'no_such_key', op: 'eq', value: 1 }]);

    expect(loaded.items).toEqual([]);
    expect(loaded.values).toEqual({});
    expect(mockFindBy).not.toHaveBeenCalled();
  });

  describe('a mixed set reads each kind by its own key (XBOT-024, XBOT-005)', () => {
    const DICTIONARIES: { [kind: string]: object } = {
      'vmware/vm': { OS: { label: 'OS' }, powerState: { label: 'Power state' } },
      'nutanix/vm': { os: { label: 'OS' }, power_state: { label: 'Power state' } },
      'xenserver/vm': { host_os: { label: 'OS' }, power_state: { label: 'Power State' } },
      'proxmox/vm': { cpu_count: { label: 'CPUs' } },
    };
    const V1: Item = { item_id: 'v1', label: 'v1', hw_type: 'vmware', subsystem: 'vm' };
    const V2: Item = { item_id: 'v2', label: 'v2', hw_type: 'vmware', subsystem: 'vm' };
    const N1: Item = { item_id: 'n1', label: 'n1', hw_type: 'nutanix', subsystem: 'vm' };
    const N2: Item = { item_id: 'n2', label: 'n2', hw_type: 'nutanix', subsystem: 'vm' };
    const X1: Item = { item_id: 'x1', label: 'x1', hw_type: 'xenserver', subsystem: 'vm' };
    const M1: Item = { item_id: 'm1', label: 'm1', hw_type: 'proxmox', subsystem: 'vm' };
    const ALL = [V1, V2, N1, N2, X1, M1];
    const STORED = [
      { item_id: 'v1', property_name: 'OS', property_value: 'CentOS 8 (64-bit)' },
      { item_id: 'v2', property_name: 'OS', property_value: 'CentOS 9 (64-bit)' },
      { item_id: 'n1', property_name: 'os', property_value: 'CentOS 8' },
      { item_id: 'n2', property_name: 'os', property_value: 'CentOS 80' },
      { item_id: 'x1', property_name: 'host_os', property_value: 'centos 8 (64-bit)' },
      { item_id: 'v1', property_name: 'powerState', property_value: 'poweredOff' },
      { item_id: 'v2', property_name: 'powerState', property_value: 'poweredOn' },
      { item_id: 'x1', property_name: 'power_state', property_value: 'halted' },
    ];

    beforeEach(() => {
      mockGetConfigurationFindClass.mockImplementation(async (platform: string, kind: string) => DICTIONARIES[`${platform}/${kind}`]);
      mockFindBy.mockImplementation(async (where: { item_id: { value: string[] }; property_name?: { value: string[] } }) =>
        STORED.filter((row) => where.item_id.value.includes(row.item_id) && (!where.property_name || where.property_name.value.includes(row.property_name))),
      );
    });

    it('one asked key finds every platform\'s own name, by the name or by NG\'s label', async () => {
      const loaded = await filter.filter(ALL, [{ key: 'os', op: 'contains', value: 'CentOS 8' }]);

      expect(loaded.resolved_by_kind).toEqual({
        'vmware/vm': { os: 'OS' },
        'nutanix/vm': { os: 'os' },
        'xenserver/vm': { os: 'host_os' },
        'proxmox/vm': {},
      });
      // contains stays the text inside the value: CentOS 80 holds CentOS 8
      expect(loaded.items.map((item) => item.item_id)).toEqual(['v1', 'n1', 'n2', 'x1']);
    });

    it('eq on a text reads the family: the value or the value followed by more words, never a longer number', async () => {
      const family = await filter.filter(ALL, [{ key: 'os', op: 'eq', value: 'CentOS 8' }]);
      expect(family.items.map((item) => item.item_id)).toEqual(['v1', 'n1', 'x1']);

      const exact = await filter.filter(ALL, [{ key: 'OS', op: 'eq', value: 'CentOS 8 (64-bit)' }]);
      expect(exact.items.map((item) => item.item_id)).toEqual(['v1']);

      const others = await filter.filter(ALL, [{ key: 'os', op: 'ne', value: 'CentOS 8' }]);
      expect(others.items.map((item) => item.item_id)).toEqual(['v2', 'n2']);
    });

    it('a key written otherwise is each platform\'s own: power_state reads VMware\'s powerState', async () => {
      const off = await filter.filter(ALL, [{ key: 'power_state', op: 'eq', value: 'poweredOff' }]);
      expect(off.items.map((item) => item.item_id)).toEqual(['v1']);

      const halted = await filter.filter(ALL, [{ key: 'powerState', op: 'eq', value: 'halted' }]);
      expect(halted.items.map((item) => item.item_id)).toEqual(['x1']);
    });

    it('a property asked by one name is answered under it for every kind, NG\'s dictionary left as it is', async () => {
      const loaded = await filter.filter([V1, N1, X1, M1], [], ['os']);

      expect(loaded.values.v1.os).toBe('CentOS 8 (64-bit)');
      expect(loaded.values.x1.os).toBe('centos 8 (64-bit)');
      expect(loaded.values.n1.os).toBe('CentOS 8');
      expect(loaded.values.m1).toBeUndefined();
      expect(loaded.definitions['vmware/vm'].os).toEqual({ label: 'OS' });
      expect(DICTIONARIES['vmware/vm']).not.toHaveProperty('os');
      expect(mockFindBy.mock.calls[0][0].property_name.value.sort()).toEqual(['OS', 'host_os', 'os']);
    });

    it('a kind whose dictionary lacks the key reads it by the name it stores, else as the whole set does', async () => {
      const A: Item = { item_id: 'a', label: 'a', hw_type: 'vmware', subsystem: 'vm' };
      const B: Item = { item_id: 'b', label: 'b', hw_type: 'foo', subsystem: 'vm' };
      const C: Item = { item_id: 'c', label: 'c', hw_type: 'bar', subsystem: 'vm' };
      const D: Item = { item_id: 'd', label: 'd', hw_type: 'baz', subsystem: 'vm' };
      mockGetConfigurationFindClass.mockImplementation(async (platform: string) => (platform === 'vmware' ? { OS: { label: 'OS' } } : {}));
      const stored = [
        { item_id: 'a', property_name: 'OS', property_value: 'CentOS 8' },
        { item_id: 'b', property_name: 'OS', property_value: 'CentOS 8' },
        { item_id: 'c', property_name: 'Os', property_value: 'CentOS 8 (64-bit)' },
        // two stored names alike on a kind with no dictionary: the set's own name is read, never a 400
        { item_id: 'd', property_name: 'OS', property_value: 'CentOS 8' },
        { item_id: 'd', property_name: 'o_s', property_value: 'Windows' },
      ];
      mockFindBy.mockImplementation(async (where: { item_id: { value: string[] }; property_name?: { value: string[] } }) =>
        stored.filter((row) => where.item_id.value.includes(row.item_id) && (!where.property_name || where.property_name.value.includes(row.property_name))),
      );

      const loaded = await filter.filter([A, B, C, D], [{ key: 'os', op: 'eq', value: 'CentOS 8' }]);
      expect(loaded.items.map((item) => item.item_id)).toEqual(['a', 'b', 'c', 'd']);
      expect(loaded.resolved_by_kind['foo/vm']).toEqual({ os: 'OS' });
      expect(loaded.resolved_by_kind['bar/vm']).toEqual({ os: 'Os' });
      expect(loaded.resolved_by_kind['baz/vm']).toEqual({});

      const shown = await filter.filter([A, B], [{ key: 'os', op: 'eq', value: 'CentOS 8' }], ['os']);
      expect(shown.items.map((item) => item.item_id)).toEqual(['a', 'b']);
      expect(shown.values.b.os).toBe('CentOS 8');
    });

    it('a key no kind keeps under any name or label is still 400', async () => {
      expect(await statusOf(filter.filter(ALL, [{ key: 'no_such_key', op: 'eq', value: 'x' }]))).toBe(HttpStatus.BAD_REQUEST);
    });
  });

  it('a coerce failure is 400 with property and reason', async () => {
    const error = await filter.filter([HOST_17], [{ key: 'host_memorySize_gb', op: 'gt', value: 1, unit: 'MHz' }]).then(() => null, (e) => e);
    expect(error).toBeInstanceOf(XormonException);
    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(error.getResponse().data).toEqual({ property: 'host_memorySize_gb', reason: "unit 'MHz' does not match dictionary unit 'bytes'" });
  });
});
