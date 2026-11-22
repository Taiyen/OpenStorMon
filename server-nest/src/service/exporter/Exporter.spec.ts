const mockItems: { item_id: string; label: string; hw_type: string }[] = [];
const mockCalls: { kind: string; ids: string[]; type?: string; interval?: number; any?: boolean }[] = [];
let mockSamples: Record<string, (number | null)[]> = {};

jest.mock('@xormon/config/dataSource', () => ({
  getDataSource: () => ({
    getRepository: () => ({
      findBy: async () => mockItems.map((item) => ({ ...item })),
      find: async () => mockItems.map((item) => ({ ...item })),
    }),
  }),
}));
jest.mock('@entity/itemProperty.entity', () => ({ ItemProperty: class {} }));
jest.mock('@entity/objectItem.entity', () => ({ ObjectItem: class {} }));
jest.mock('@xormon/service/metrics/Metric', () => ({ Metric: {} }));
jest.mock('../custom_group/CustomGroupWrapper', () => ({ CustomGroupWrapper: {} }));
jest.mock('../custom_group/ItemGroupWrapper', () => ({ ItemGroupWrapper: {} }));
jest.mock('../metrics/MetricsWrapper', () => ({ MetricsWrapper: { getMin5MinutesInterval: () => [] } }));
jest.mock('../acl/ACLCheck', () => ({ ACLCheck: {} }));
jest.mock('../metrics/Definitions', () => ({ addRootParent: (items: unknown) => items, ObjectItemToArchItem: (items: unknown) => items }));
jest.mock('../menu/menu/Topology', () => ({ Topology: {} }));
jest.mock('../metrics/Prediction', () => ({ Prediction: {} }));
jest.mock('../users/User', () => ({ User: {} }));
jest.mock('../configuration/Settings', () => ({ Settings: {} }));
jest.mock('../metrics/PerformanceBuilder', () => {
  const finite = (samples: (number | null)[] | undefined) => (samples ?? []).filter((value): value is number => value !== null);
  const statistic = (samples: (number | null)[] | undefined, type: string): number | null | undefined => {
    if (samples === undefined || samples.length === 0) return undefined; // no row at all
    const values = finite(samples);
    if (!values.length) return null;
    if (type === 'max') return Math.max(...values);
    if (type === 'min') return Math.min(...values);
    if (type === 'last') return values[values.length - 1];
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  };
  class FakeBuilder {
    // the windows here start a day back: the finest aggregate is the 1m one
    static getInterval() { return 1; }
    readInterval?: number;
    constructor(private metrics: string[], private ids: string[]) {}
    private read(type: string) {
      const out: Record<string, Record<string, Record<string, number | null>>> = {};
      for (const id of this.ids) {
        const value = statistic(mockSamples[id], type);
        if (value !== undefined) out[id] = { [this.metrics[0]]: { '2026-09-28T12:00:00.000Z/2026-09-29T12:00:00.000Z': value } };
      }
      return out;
    }
    async aggregates(_start: number, _end: number, types: string[], interval: number) {
      mockCalls.push({ kind: 'aggregates', ids: [...this.ids], type: types[0], interval });
      this.readInterval = types[0] === 'avg' && interval === 1 ? 5 : interval;
      return this;
    }
    transormAggregateToSingleType(type: string) {
      return this.read(type);
    }
    async getWindowStatistic(_metric: string, fn: string, _start: number, _end: number, interval: number) {
      mockCalls.push({ kind: 'window', ids: [...this.ids], type: fn, interval });
      this.readInterval = fn === 'avg' && interval === 1 ? 5 : interval;
      const out: Record<string, number | null> = {};
      for (const id of this.ids) {
        const value = statistic(mockSamples[id], fn);
        if (value !== undefined) out[id] = value;
      }
      return out;
    }
    async getLastValuesForTimeRange() {
      mockCalls.push({ kind: 'last', ids: [...this.ids] });
      return this.read('last');
    }
    async getTimeseries() {
      return {};
    }
    // the old any/every filter: gt/ge test the max with any, the min without
    async getValueByOperator(_metric: string, operator: string, value: number, any: boolean) {
      mockCalls.push({ kind: 'operator', ids: [...this.ids], any });
      const type = operator === 'eq' ? 'avg' : (['gt', 'ge'].includes(operator) === any ? 'max' : 'min');
      const out: Record<string, number> = {};
      for (const id of this.ids) {
        const tested = statistic(mockSamples[id], type);
        if (typeof tested === 'number' && (operator === 'gt' ? tested > value : operator === 'lt' ? tested < value : false)) out[id] = tested;
      }
      return out;
    }
  }
  return { PerformanceBuilder: FakeBuilder, LastValueInterval: {} };
});

import { ExporterValuesEnum } from '@const/exporter.constants';
import type { ExportTimeseriesRequestDTO, MetricFilter } from '@dto/exporter.dto';
import { Exporter } from './Exporter';

const NOW_S = 1790683533;
const DAY_S = 24 * 3600;

function world(samples: Record<string, (number | null)[]>, hwType = 'nutanix'): string[] {
  mockSamples = samples;
  mockItems.length = 0;
  mockCalls.length = 0;
  for (const id of Object.keys(samples)) mockItems.push({ item_id: id, label: id, hw_type: hwType });
  return Object.keys(samples);
}

async function read(ids: string[], values: string, metricFilter: Partial<MetricFilter>) {
  const request = {
    uuids: ids, metric: ['cpu'], values: values as ExporterValuesEnum, start: NOW_S - DAY_S, end: NOW_S,
    metricFilter: { operator: 'gt', value: 25, ...metricFilter } as MetricFilter,
  } as ExportTimeseriesRequestDTO;
  const data = await Exporter.timeseries(request);
  const shown = Object.fromEntries(Object.entries(data.metricsItems as Record<string, Record<string, Record<string, number>>>)
    .map(([id, metrics]) => [id, Object.values(metrics.cpu)[0]]));
  return { passed: data.items.map((item) => item.item_id).sort(), shown, judged: data.judged, filtered: data.filtered };
}

// a..d: equally spaced samples of Nutanix VMs; e has none in the window
const NUTANIX = { a: [10, 40], b: [20, 40], c: [26, 26], d: [30, null], e: [] };
// the 24 h CPU question: a short peak, exactly the threshold, a missing sample, always above
const VMWARE = { x: [50, 95], y: [90, 90], z: [85, null], w: [91, 91] };

describe('Exporter.timeseries, a filter by the window statistic', () => {
  beforeEach(() => jest.spyOn(Date, 'now').mockReturnValue(NOW_S * 1000));
  afterEach(() => jest.restoreAllMocks());

  it('tests the average of each item when the average is asked, and shows that same average', async () => {
    const out = await read(world(NUTANIX), 'avg', { statistic: 'avg' });
    expect(out.passed).toEqual(['b', 'c', 'd']);
    expect(out.shown).toEqual({ b: 30, c: 26, d: 30 });
    expect(out.judged).toEqual({ evaluated: 4, passed: 3, no_data: 1, resolution_minutes: 5 });
    // the statistic tested is the value shown: one grouped read, as the old filter made
    expect(mockCalls.map((call) => [call.kind, call.type])).toEqual([['window', 'avg']]);
  });

  it.each([
    ['nutanix', NUTANIX, { statistic: 'max', value: 25 }, ['a', 'b', 'c', 'd']],
    ['vmware', VMWARE, { statistic: 'max', value: 90 }, ['w', 'x']],
  ])('tests the peak of each %s item when the peak is asked', async (hwType, samples, filter, passed) => {
    const out = await read(world(samples, hwType), 'max', filter as Partial<MetricFilter>);
    expect(out.passed).toEqual(passed);
    expect(Object.values(out.shown).every((value) => value > filter.value)).toBe(true);
  });

  it('keeps the threshold strict and a missing sample out of every side', async () => {
    const ids = world(VMWARE, 'vmware');
    expect((await read(ids, 'max', { statistic: 'max', value: 90 })).passed).not.toContain('y');
    expect((await read(ids, 'max', { statistic: 'max', value: 90, operator: 'ge' })).passed).toContain('y');
    // no samples at all is no value, never a zero that passes "below"
    const low = await read(world(NUTANIX), 'min', { statistic: 'min', value: 5, operator: 'lt' });
    expect(low.passed).toEqual([]);
    expect(low.judged).toMatchObject({ evaluated: 4, passed: 0, no_data: 1 });
  });

  it('reads the shown statistic apart from the tested one, for the items that passed only', async () => {
    const out = await read(world(NUTANIX), 'avg', { statistic: 'max' });
    expect(out.passed).toEqual(['a', 'b', 'c', 'd']);
    expect(out.shown).toEqual({ a: 25, b: 30, c: 26, d: 30 });
    expect(mockCalls.map((call) => [call.kind, call.type])).toEqual([['window', 'max'], ['aggregates', 'avg']]);
    expect(mockCalls[1].ids.sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('tests the newest sample for a latest read', async () => {
    const out = await read(world(VMWARE, 'vmware'), 'last', { statistic: 'last', value: 90 });
    expect(out.passed).toEqual(['w', 'x']);
    expect(mockCalls.map((call) => call.kind)).toEqual(['last']);
  });

  it('counterexample: the old any/every filter keeps its meaning for the clients that send it', async () => {
    const ids = world(NUTANIX);
    const any = await read(ids, 'avg', { any: true });
    // any: the peak decides, the average is only shown - what the UI exporter and alerting ask for
    expect(any.passed).toEqual(['a', 'b', 'c', 'd']);
    expect(any.judged).toBeUndefined();
    expect(mockCalls[0]).toMatchObject({ kind: 'operator', any: true });
    const every = await read(world(NUTANIX), 'avg', { any: false });
    expect(every.passed).toEqual(['c', 'd']);
    expect(mockCalls[0]).toMatchObject({ kind: 'operator', any: false });
  });

  it('reads the lowest of the window as values min', async () => {
    const ids = world(NUTANIX);
    const request = { uuids: ids, metric: ['cpu'], values: 'min', start: NOW_S - DAY_S, end: NOW_S } as unknown as ExportTimeseriesRequestDTO;
    const data = await Exporter.timeseries(request);
    expect(mockCalls).toEqual([expect.objectContaining({ kind: 'aggregates', type: 'min' })]);
    expect(Object.keys(data.metricsItems).sort()).toEqual(['a', 'b', 'c', 'd']);
  });
});
