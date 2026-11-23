import { distribution, DISTRIBUTION_BODY_SCHEMA } from './distribution';
import { AGGREGATE_BODY_SCHEMA } from './aggregate-body.schema';
import type { PublicAggregateResponseDTO } from './exporter.public.dto';

const data = (values: (number | null)[]): PublicAggregateResponseDTO => ({
  metadata: { coverage: [] } as unknown as PublicAggregateResponseDTO['metadata'],
  items: values.map((value, i) => ({ item_id: String(i), label: String(i), hw_type: 'p', subsystem: 'vm', root_parent: null,
    contributed_key: 'cpu', unit: 'percent', unit_shortcut: '%', value })),
});
it('counts each object once; exact maximum is in the closed final bin; null is missing', () => {
  const result = distribution(data([0, 5, 10, null]), 2).distribution.histograms[0];
  expect(result.bins.map(b => b.count)).toEqual([1, 2]);
  expect(result.missing_count).toBe(1);
  expect(result.bins.map(b => b.upper_inclusive)).toEqual([false, true]);
});
it('handles constant, empty and entirely missing sets without inventing zeros', () => {
  expect(distribution(data([7, 7]), 10).distribution.histograms[0].bins).toEqual([{ lower: 7, upper: 7, upper_inclusive: true, count: 2 }]);
  expect(distribution(data([])).distribution.histograms).toEqual([]);
  expect(distribution(data([null])).distribution.histograms[0].bins).toEqual([]);
});
it('does not mix platforms, keys or units; order of input does not affect the histogram', () => {
  const input = data([-5, 0, 10, 10]);
  input.items[1].unit = 'bytes';
  input.items[2].hw_type = 'other';
  input.items[3].contributed_key = 'memory';
  expect(distribution(input).distribution.histograms).toHaveLength(4);
  expect(distribution({ ...input, items: [...input.items].reverse() }).distribution).toEqual(distribution(input).distribution);
});
it('adds a separate body contract and leaves the aggregate contract intact', () => {
  const body = { scope: { kind: 'vm' }, metric: ['cpu'], values: 'avg', valuesInterval: 'lastDay' };
  expect(DISTRIBUTION_BODY_SCHEMA.validate({ ...body, bins: 10 }).error).toBeUndefined();
  expect(DISTRIBUTION_BODY_SCHEMA.validate({ ...body, ordering: { direction: 'desc', limit: 5 } }).error).toBeDefined();
  expect(DISTRIBUTION_BODY_SCHEMA.validate({ ...body, bins: 101 }).error).toBeDefined();
  expect(AGGREGATE_BODY_SCHEMA.validate({ ...body, bins: 10 }).error).toBeDefined();
  expect(AGGREGATE_BODY_SCHEMA.validate({ ...body, ordering: { direction: 'desc', limit: 5 } }).error).toBeUndefined();
});
it('a distribution may be of the items that pass a statistic filter, with one window as always', () => {
  const body = { scope: { kind: 'vm' }, metric: ['cpu'], values: 'max', valuesInterval: 'lastDay' };
  expect(DISTRIBUTION_BODY_SCHEMA.validate({ ...body, metricFilter: { operator: 'gt', value: 90, statistic: 'max' } }).error).toBeUndefined();
  expect(DISTRIBUTION_BODY_SCHEMA.validate({ ...body, metricFilter: { operator: 'gt', value: 90, any: true, statistic: 'max' } }).error).toBeDefined();
});
