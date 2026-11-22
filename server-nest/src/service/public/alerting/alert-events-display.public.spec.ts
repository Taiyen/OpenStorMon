// Covers display-name/UI-path decoration for alerting/active and alerting/events; a count skips it.
const mockRepositories: Record<string, { find: jest.Mock }> = {};
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name?: string }) => mockRepositories[entity?.name ?? ''] }),
}));
jest.mock('../../../entity/class.entity', () => ({ Class: class Class {} }));
jest.mock('../../../entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('../../../entity/subsystem.entity', () => ({ Subsystem: class Subsystem {} }));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../../../entity/user.entity', () => ({ User: class User {} }));
jest.mock('../common/public-item.resolver', () => ({ PublicItemResolver: class PublicItemResolver {} }));
jest.mock('../../alerting/alerting.service', () => ({ AlertingService: class AlertingService {} }));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: { filterItems: async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'hidden') } }));
jest.mock('../../metrics/MetricsWrapper', () => ({
  MetricsWrapper: { getMetricFindClass: jest.fn(async () => ({ label: 'CPU', unit: 'percent' })) },
}));

import { AlertEventsPublicService } from './alert-events.public.service';

const CALLER = { user_id: 1, group_ids: [5] };
const TRIGGERED = Date.parse('2026-09-25T10:00:00.000Z');

function tablesRead(): number {
  return ['Class', 'HwType', 'Subsystem'].reduce((sum, name) => sum + mockRepositories[name].find.mock.calls.length, 0);
}

beforeEach(() => {
  mockRepositories.Class = { find: jest.fn(async () => [{ _class: 'virtualization', label: 'Server' }]) };
  mockRepositories.HwType = { find: jest.fn(async () => [{ hw_type: 'vmware', label: 'VMware', class: 'virtualization' }]) };
  mockRepositories.Subsystem = { find: jest.fn(async () => [{ hw_type: 'vmware', subsystem: 'esxi', label: 'ESXi' }]) };
});

function activeService() {
  const alertingService = {
    getAlertGroupsWithoutSpecs: jest.fn(async () => [{
      alerting_group_id: 'grp-1', label: 'ESXi CPU', class: 'virtualization', hw_type: 'vmware', subsystem: 'esxi', disabled: false,
      alerts: [{ alerting_id: 'al-1', level: 'warning' }],
    }]),
    getAlertWithActiveItems: jest.fn(async () => ({
      alerting_id: 'al-1', level: 'warning', metric: 'cpu_utilization_percent', limit: 80,
      items: [
        { item_id: 'esxi-1', isActive: true, value: 91, triggered: TRIGGERED },
        { item_id: 'hidden', isActive: true, value: 95, triggered: TRIGGERED },
      ],
    })),
  };
  const itemResolver = {
    requireVisibleByIds: jest.fn(async (_caller: unknown, ids: string[]) => ids.map((id) => ({
      item_id: id, label: 'esxi-01.lab.local', class: 'virtualization', hw_type: 'vmware', subsystem: 'esxi',
    }))),
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new AlertEventsPublicService(alertingService as any, itemResolver as any);
}

describe('alerting/active', () => {
  it('each object keeps its fields and gains display names and its UI page', async () => {
    const answer = await activeService().active(CALLER, {});

    expect(answer.events).toHaveLength(1);
    expect(answer.events[0].items).toEqual([{
      item_id: 'esxi-1', label: 'esxi-01.lab.local', hw_type: 'vmware', subsystem: 'esxi', overlimit: 91,
      triggered: new Date(TRIGGERED).toISOString(),
      class: 'virtualization', class_label: 'Server', hw_type_label: 'VMware', subsystem_label: 'ESXi',
      ui_path: '/virtualization/vmware/esxi-cpu?item_id=esxi-1',
    }]);
    expect(tablesRead()).toBe(3);
  });

  it('counterexample: a count carries no objects and reads no display table', async () => {
    const answer = await activeService().active(CALLER, { count: true });
    expect(answer.count).toBe(1);
    expect(answer).not.toHaveProperty('events');
    expect(tablesRead()).toBe(0);
  });
});

describe('alerting/events', () => {
  it('the objects of a fired event gain display names and the UI page; the event\'s own fields stay', async () => {
    const alertingService = {
      getAlertingHistory: jest.fn(async () => [{
        alerting_history_id: 'hist-1', alerting_group_id: 'grp-1', metric: 'cpu_utilization_percent', limit: 80, level: 'warning',
        targets: [], triggeredAt: new Date(TRIGGERED), count: 1,
        _alerting_group: { alerting_group_id: 'grp-1', label: 'ESXi CPU', alertType: 'performance', class: 'virtualization', hw_type: 'vmware', subsystem: 'esxi', group_id: 5 },
      }]),
      getAlertingHistoryItemsByIds: jest.fn(async () => [{
        alerting_history_id: 'hist-1', item_id: 'esxi-1', overlimit: 91,
        _item: { label: 'esxi-01.lab.local', hw_type: 'vmware', subsystem: 'esxi', hw_type_entity: { class: 'virtualization' } },
      }]),
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const service = new AlertEventsPublicService(alertingService as any, {} as any);

    const answer = await service.query(CALLER, { from: '2026-09-25T09:00:00.000Z', to: '2026-09-25T11:00:00.000Z' });

    expect(answer.events[0]).toMatchObject({ alerting_history_id: 'hist-1', level: 'warning', items_count: 1, items_dropped: 0 });
    expect(answer.events[0].items[0]).toEqual({
      item_id: 'esxi-1', label: 'esxi-01.lab.local', hw_type: 'vmware', subsystem: 'esxi', overlimit: 91,
      class: 'virtualization', class_label: 'Server', hw_type_label: 'VMware', subsystem_label: 'ESXi',
      ui_path: '/virtualization/vmware/esxi-cpu?item_id=esxi-1',
    });
  });
});
