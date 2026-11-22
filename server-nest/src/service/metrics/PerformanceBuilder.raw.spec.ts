const mockQuery = jest.fn(), mockRepository = jest.fn(), mockRunner = jest.fn();
jest.mock('@xormon/config/dataSource', () => ({getDataSource: () => ({query: mockQuery, getRepository: mockRepository, createQueryRunner: mockRunner})}));
jest.mock('@entity/objectItem.entity', () => ({ObjectItem: class {}}));
jest.mock('@entity/agentMapping.entity', () => ({AgentMapping: class {}}));
jest.mock('./MetricsWrapper', () => ({MetricsWrapper: {}}));
jest.mock('./Heartbeat', () => ({Heartbeat: {}}));
import {PerformanceBuilder} from './PerformanceBuilder';
const now = 1790085600000;
function builder(keys = ['cpu'], ids = ['host-a']) {
  const value = new PerformanceBuilder(keys, ids);
  // fakes discovery output directly, so only the new SQL execution path is exercised
  Object.assign(value, {initialized: true, min5minutesInterval: [], structure: {demo: {host: {
    itemIds: ['host-a'], tables: {'metrics.metrics_demo_host': ['cpu']},
  }}}});
  return value;
}
beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(now);
  mockRepository.mockReset().mockReturnValue({metadata: {columns: [{databaseName: 'cpu'}]}});
  mockQuery.mockReset().mockResolvedValue([{item_id: 'host-a', value_0: '7', count_0: '4',
    first_0: new Date(now - 3500000), last_0: new Date(now - 1000)}]);
});
afterEach(() => jest.restoreAllMocks());
it('executes parameterized source SQL and retains counts and sample bounds', async () => {
  const result = await builder().getRawAggregates(now / 1000 - 3600, now / 1000, 'avg');
  expect(result['host-a'].cpu).toEqual({value: 7, count: 4,
    first: new Date(now - 3500000).toISOString(), last: new Date(now - 1000).toISOString()});
  expect(mockQuery.mock.calls[0][0]).toContain('avg("cpu")');
  expect(mockQuery.mock.calls[0][1][0]).toEqual(['host-a']);
});
it.each([['cpu_max'], ['cpu', 'memory']])('refuses an unproved metric pair %s before any SQL', async (...keys) => {
  await expect(builder(keys).getRawAggregates(now / 1000 - 3600, now / 1000, 'min')).rejects.toThrow('raw sample');
  expect(mockQuery).not.toHaveBeenCalled();
});
it('refuses an uncovered ID and an agent-only source without partial output', async () => {
  await expect(builder(['cpu'], ['host-a', 'host-b']).getRawAggregates(now / 1000 - 3600, now / 1000, 'min')).rejects.toThrow('raw sample');
  const b = builder();
  Object.assign(b, {structure: {demo: {host: {itemIds: ['host-a'], agentTables: {'metrics.metrics_linux_server': ['cpu']}}}}});
  await expect(b.getRawAggregates(now / 1000 - 3600, now / 1000, 'min')).rejects.toThrow('raw sample');
  expect(mockQuery).not.toHaveBeenCalled();
});
it('rejects generated columns even if old discovery lists them as available', async () => {
  mockRepository.mockReturnValue({metadata: {columns: []}});
  await expect(builder().getRawAggregates(now / 1000 - 3600, now / 1000, 'max')).rejects.toThrow('physical metric');
  expect(mockQuery).not.toHaveBeenCalled();
});

it('last values return an empty metric map when discovery has no queryable table', async () => {
  const b = builder();
  Object.assign(b, {structure: {demo: {host: {itemIds: ['host-a']}}}});
  mockRunner.mockClear();
  const result = await b.getLastValuesForTimeRange(now / 1000 - 3600, now / 1000);
  expect(result).toEqual({});
  expect(JSON.parse(JSON.stringify(result))).toEqual({});
  expect(mockRunner).not.toHaveBeenCalled();
});
it('last values retain a measured zero and do not invent a value for an absent item', async () => {
  const b = builder(['cpu'], ['host-a', 'host-b']);
  const runner = {connect: jest.fn(), startTransaction: jest.fn(), commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(), release: jest.fn(), query: jest.fn(async (sql: string) =>
      sql.startsWith('SELECT DISTINCT') ? [{item_id: 'host-a', newtime: new Date(now - 1000), cpu: 0}] : [])};
  mockRunner.mockReturnValue(runner);
  const result = await b.getLastValuesForTimeRange(now / 1000 - 3600, now / 1000);
  expect(result).toEqual({'host-a': {cpu: {[new Date(now - 1000).toISOString()]: 0}}});
  expect(runner.release).toHaveBeenCalledTimes(1);
});
