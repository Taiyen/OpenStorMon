const mockQuery = jest.fn();
jest.mock('@xormon/config/dataSource', () => ({ getDataSource: () => ({ query: mockQuery, getRepository: jest.fn() }) }));
jest.mock('@entity/objectItem.entity', () => ({ ObjectItem: class {} }));
jest.mock('@entity/agentMapping.entity', () => ({ AgentMapping: class {} }));
jest.mock('./MetricsWrapper', () => ({ MetricsWrapper: {} }));
jest.mock('./Heartbeat', () => ({ Heartbeat: {} }));
import { ExporterValuesEnum } from '@const/exporter.constants';
import { PerformanceBuilder, WindowAggregate } from './PerformanceBuilder';

const NOW_S = 1790683533;
const DAY_S = 24 * 3600;

function builder(hwType = 'nutanix', min5: string[] = []) {
  const value = new PerformanceBuilder(['cpu'], ['vm-a', 'vm-b']);
  // discovery faked: only the SQL of the window read is exercised
  Object.assign(value, {
    initialized: true, min5minutesInterval: min5,
    structure: { [hwType]: { vm: { itemIds: ['vm-a', 'vm-b'], tables: { [`metrics.metrics_${hwType}_vm`]: ['cpu'] } } } },
  });
  return value;
}

beforeEach(() => {
  mockQuery.mockReset().mockResolvedValue([{ item_id: 'vm-a', mvalue: '30.5' }, { item_id: 'vm-b', mvalue: null }]);
});

describe('PerformanceBuilder, one statistic of the window per item', () => {
  it.each([
    ['max', 1, 'max("cpu")', '_1m', 1],
    ['min', 60, 'min("cpu")', '_1h', 60],
    // an average reads the 5-minute points, as aggregates() does
    ['avg', 1, 'avg("cpu")', '_5m', 5],
  ])('reads the %s of every item in one grouped read, with no threshold', async (fn, interval, column, table, read) => {
    const one = builder();
    const values = await one.getWindowStatistic('cpu', fn as WindowAggregate, NOW_S - DAY_S, NOW_S, interval as 1);
    const sql: string = mockQuery.mock.calls[0][0];
    expect(sql).toContain(column);
    expect(sql).toContain(`metrics.metrics_nutanix_vm${table}`);
    expect(sql).not.toMatch(/subquery\.mValue [<>=]/);
    expect(values).toEqual({ 'vm-a': '30.5', 'vm-b': null });
    expect(one.readInterval).toBe(read);
  });

  it('a platform NG keeps at 5 minutes says 5-minute points', async () => {
    const one = builder('vmware', ['vmware']);
    await one.getWindowStatistic('cpu', ExporterValuesEnum.max, NOW_S - DAY_S, NOW_S, 1);
    expect(mockQuery.mock.calls[0][0]).toContain('metrics.metrics_vmware_vm_5m');
    expect(one.readInterval).toBe(5);
  });

  it('counterexample: the old any/every filter reads as before, with its threshold', async () => {
    mockQuery.mockResolvedValue([{ item_id: 'vm-a', mvalue: '95' }]);
    const any = await builder().getValueByOperator('cpu', 'gt', 90, true, NOW_S - DAY_S, NOW_S, 1);
    expect(mockQuery.mock.calls[0][0]).toContain('max("cpu")');
    expect(mockQuery.mock.calls[0][0]).toMatch(/where subquery\.mValue > '90'$/);
    expect(any).toEqual({ 'vm-a': '95' });
    await builder().getValueByOperator('cpu', 'gt', 90, false, NOW_S - DAY_S, NOW_S, 1);
    expect(mockQuery.mock.calls[1][0]).toContain('min("cpu")');
  });
});
