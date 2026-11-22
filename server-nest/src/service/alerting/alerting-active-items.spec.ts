// uuid ships as ESM only, and dayjs cannot be resolved from the shared common/ folder under jest
jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000', v5: () => '00000000-0000-5000-8000-000000000000' }));
jest.mock('@common/util/DateUtil', () => ({ DateUtil: {} }));

import { ALERTING_DATA_DELAY_S } from '@xormon/common/constants/alerting.constants';
import { AlertingService } from './alerting.service';

const NOW_S = 1790756700;
// alerts stamp the checked data time, which trails the wall clock by the data delay
const DATA_NOW_S = NOW_S - ALERTING_DATA_DELAY_S;
const DEFAULT_REPEAT_MIN = 60;

function service(alert: object): AlertingService {
  const svc = Object.create(AlertingService.prototype) as AlertingService;
  Object.assign(svc, { alertingRepository: { findOne: jest.fn(async () => alert) } });
  jest.spyOn(svc, 'getDefaultRepeat').mockResolvedValue(DEFAULT_REPEAT_MIN);
  return svc;
}

function launch(item_id: string, firedMinutesAgo: number | null) {
  const last = firedMinutesAgo === null ? null : new Date((DATA_NOW_S - firedMinutesAgo * 60) * 1000);
  return { item_id, _item: { label: `storage-${item_id}` }, last_triggered_at: last, value: '42' };
}

function rule(repeat: number | null, triggeredMinutesAgo: number, launches = [launch('item-1', triggeredMinutesAgo)]) {
  const triggered = DATA_NOW_S - triggeredMinutesAgo * 60;
  return {
    alerting_id: 'rule-1',
    alerting_group_id: 'group-1',
    metric: 'Latency',
    level: 'critical',
    repeat,
    triggered,
    alerting_launches: launches,
  };
}

describe('AlertingService.getAlertActiveItems', () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW_S * 1000 }));
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('keeps the objects of a rule without its own repeat active for the default repeat time', async () => {
    const items = await service(rule(null, 5)).getAlertActiveItems('rule-1', 1, [5]);
    expect(items.map(item => item.isActive)).toEqual([true]);
  });

  it('ends that activity once the default repeat time has passed', async () => {
    const items = await service(rule(null, DEFAULT_REPEAT_MIN + 1)).getAlertActiveItems('rule-1', 1, [5]);
    expect(items.map(item => item.isActive)).toEqual([false]);
  });

  it("still uses the rule's own repeat when it has one", async () => {
    expect((await service(rule(5, 3)).getAlertActiveItems('rule-1', 1, [5])).map(item => item.isActive)).toEqual([true]);
    expect((await service(rule(5, 7)).getAlertActiveItems('rule-1', 1, [5])).map(item => item.isActive)).toEqual([false]);
  });

  it('judges each object by its own last firing, so objects that fired long ago are not active', async () => {
    const alert = rule(null, 5, [launch('fresh', 5), launch('stale', 21 * 24 * 60)]);
    const items = await service(alert).getAlertActiveItems('rule-1', 1, [5]);
    expect(items.map(item => [item.item_id, item.isActive])).toEqual([['fresh', true], ['stale', false]]);
  });

  it('an object that never fired is not active and does not break the list', async () => {
    const alert = rule(null, 5, [launch('fresh', 5), launch('never', null)]);
    const items = await service(alert).getAlertActiveItems('rule-1', 1, [5]);
    expect(items.map(item => [item.item_id, item.isActive])).toEqual([['fresh', true], ['never', false]]);
  });

  it('agrees with isAlertTriggered, which the alert configuration page uses', async () => {
    for (const [repeat, ago] of [[null, 5], [null, 61], [5, 3], [5, 7]] as const) {
      const alert = rule(repeat, ago);
      const svc = service(alert);
      const active = (await svc.getAlertActiveItems('rule-1', 1, [5])).some(item => item.isActive);
      expect(active).toBe(Boolean(svc.isAlertTriggered(alert as never, DEFAULT_REPEAT_MIN)));
    }
  });
});
