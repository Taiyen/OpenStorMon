jest.mock('../common/public-item.resolver', () => ({
  PublicItemResolver: class PublicItemResolver {},
}));
jest.mock('../../alerting/alerting.service', () => ({
  AlertingService: class AlertingService {},
}));
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: { filterItems: (...args: unknown[]) => mockFilterItems(...args) },
}));
jest.mock('../../metrics/MetricsWrapper', () => ({
  MetricsWrapper: { getMetricFindClass: jest.fn(async () => ({ label: 'CPU', unit: 'percent' })) },
}));
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: () => ({ findOneBy: mockFindOneBy }) }),
}));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));

// Display names and the UI page are read from their own tables; their spec is object-display.public.spec.ts.
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: { for: async () => ({ decorate: (row: object) => row, displayOf: () => ({}) }) },
}));
import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import { AlertEventsPublicService } from './alert-events.public.service';

const mockFilterItems = jest.fn();
const mockFindOneBy = jest.fn();

const CALLER = { user_id: 1, group_ids: [5] };
const FROM = '2026-09-12T09:00:00.000Z';
const TO = '2026-09-12T10:00:00.000Z';

const EVENT = {
  alerting_history_id: 'hist-1',
  alerting_group_id: 'grp-1',
  metric: 'cpu_utilization_percent',
  limit: 90,
  level: 'warning',
  targets: ['ops'],
  triggeredAt: new Date(FROM),
  count: 2,
  _alerting_group: {
    alerting_group_id: 'grp-1',
    label: 'LAN switch',
    alertType: 'performance',
    class: 'lan',
    hw_type: 'lan',
    subsystem: 'device',
    group_id: 5,
  },
};

const ITEM_A = {
  alerting_history_id: 'hist-1',
  item_id: 'vm-a',
  overlimit: '95',
  _item: { item_id: 'vm-a', label: 'docker-dev', hw_type: 'vmware', subsystem: 'vm', hw_type_entity: { class: 'virtualization' } },
};
const ITEM_B = {
  alerting_history_id: 'hist-1',
  item_id: 'vm-b',
  overlimit: '91',
  _item: { item_id: 'vm-b', label: 'other', hw_type: 'vmware', subsystem: 'vm', hw_type_entity: { class: 'virtualization' } },
};

function serviceWith(history = [EVENT], items = [ITEM_A, ITEM_B], resolver: Record<string, jest.Mock> = {}) {
  const alerting = {
    getAlertingHistory: jest.fn(async () => history),
    getAlertingHistoryItemsByIds: jest.fn(async () => items),
  };
  const itemResolver = {
    validateSubject: jest.fn(async (subject) => subject),
    requireVisibleByIds: jest.fn(async (_caller, ids) => ids.map((id) => ({ item_id: id, label: id, hw_type: 'vmware', subsystem: 'vm' }))),
    resolveNames: jest.fn(async () => [{ item_id: 'vm-a', label: 'docker-dev', hw_type: 'vmware', subsystem: 'vm' }]),
    ...resolver,
  };
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    service: new AlertEventsPublicService(alerting as any, itemResolver as any),
    alerting,
    itemResolver,
  };
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(XormonException);
  return (error as XormonException).getStatus();
}

describe('AlertEventsPublicService', () => {
  beforeEach(() => {
    mockFilterItems.mockReset();
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    mockFindOneBy.mockReset();
    mockFindOneBy.mockResolvedValue(null);
  });

  it('count=true returns only from, to and the event count after filters', async () => {
    const { service } = serviceWith();
    expect(await service.query(CALLER, { from: FROM, to: TO, count: true })).toEqual({
      from: FROM,
      to: TO,
      count: 1,
    });
  });

  it('hides items the caller may not see and keeps the event with items_dropped', async () => {
    mockFilterItems.mockResolvedValue(['vm-a']);
    const { service, alerting } = serviceWith();
    const data = await service.query(CALLER, { from: FROM, to: TO });
    expect(alerting.getAlertingHistory).toHaveBeenCalledWith(1, [5], new Date(FROM), new Date(TO));
    expect(data.events[0].items.map((item) => item.item_id)).toEqual(['vm-a']);
    expect(data.events[0].items_dropped).toBe(1);
    expect(data.events[0].items_count).toBe(2);
    expect(data.events[0].metric.key).toBe('cpu_utilization_percent');
  });

  it('an event whose items are all hidden stays, unless an item or kind filter is on', async () => {
    mockFilterItems.mockResolvedValue([]);
    const { service } = serviceWith();
    const kept = await service.query(CALLER, { from: FROM, to: TO });
    expect(kept.count).toBe(1);
    expect(kept.events[0].items).toEqual([]);
    expect(kept.events[0].items_dropped).toBe(2);

    const dropped = await service.query(CALLER, { from: FROM, to: TO, hw_type: 'vmware' });
    expect(dropped.count).toBe(0);
    expect(dropped.events).toEqual([]);
  });

  it('from >= to is 400; a hidden item_ref id is 403', async () => {
    const { service, itemResolver } = serviceWith();
    expect(await statusOf(service.query(CALLER, { from: TO, to: FROM }))).toBe(HttpStatus.BAD_REQUEST);

    mockFindOneBy.mockResolvedValue({ item_id: 'hidden-id' });
    itemResolver.requireVisibleByIds.mockRejectedValue(new XormonException('Item not visible', HttpStatus.FORBIDDEN));
    expect(await statusOf(service.query(CALLER, { from: FROM, to: TO, item_ref: 'hidden-id' }))).toBe(HttpStatus.FORBIDDEN);
  });
});

it('current activity uses product state, caller ownership and item ACL; history is never consulted', async () => {
  const api = serviceWith();
  const group = { ...EVENT._alerting_group, disabled: false, hw_type: 'vmware', subsystem: 'vm', class: 'virtualization',
    alerts: [{ alerting_id: 'a', level: 'critical' }] };
  Object.assign(api.alerting, {
    getAlertGroupsWithoutSpecs: jest.fn(async () => [group]),
    getAlertWithActiveItems: jest.fn(async () => ({ alerting_id: 'a', metric: 'cpu', level: 'critical', limit: 80,
      items: [
        { item_id: 'vm-a', label: 'allowed', isActive: true, triggered: Date.parse(FROM), value: 95 },
        { item_id: 'vm-b', label: 'hidden', isActive: true, triggered: Date.parse(FROM), value: 99 },
        { item_id: 'vm-c', label: 'inactive', isActive: false, triggered: Date.parse(FROM), value: 1 },
      ] })),
  });
  mockFilterItems.mockResolvedValue(['vm-a']);
  const result = await api.service.active(CALLER, { hw_type: 'vmware' });
  expect(result.state).toBe('active');
  expect(result.activity_semantics).toBe('product_repeat_window');
  expect(result.count).toBe(1);
  expect(result.events[0].items.map(i => i.item_id)).toEqual(['vm-a']);
  expect(api.alerting.getAlertingHistory).not.toHaveBeenCalled();
  expect(mockFilterItems).toHaveBeenCalledWith([5], ['vm-a', 'vm-b']);
});

it('a disabled group with a recent launch is excluded from current activity before rule or ACL reads', async () => {
  const api = serviceWith();
  mockFilterItems.mockClear();
  Object.assign(api.alerting, {
    getAlertGroupsWithoutSpecs: jest.fn(async () => [{ ...EVENT._alerting_group, disabled: true,
      alerts: [{ alerting_id: 'a', level: 'critical' }] }]),
    getAlertWithActiveItems: jest.fn(async () => ({ alerting_id: 'a', level: 'critical',
      items: [{ item_id: 'vm-a', isActive: true, triggered: Date.parse(FROM) }] })),
  });
  const result = await api.service.active(CALLER, {});
  expect(result.count).toBe(0);
  expect(result.events).toEqual([]);
  expect(api.alerting['getAlertWithActiveItems']).not.toHaveBeenCalled();
  expect(mockFilterItems).not.toHaveBeenCalled();
  expect(api.alerting.getAlertingHistory).not.toHaveBeenCalled();
});
