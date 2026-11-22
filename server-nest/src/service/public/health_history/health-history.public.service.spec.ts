jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name: string }) => mockRepositories[entity.name] }),
}));
jest.mock('../../../entity/healthStatus.entity', () => ({
  Status: { OK: 'ok', WARNING: 'warning', ERROR: 'error', UNKNOWN: 'unknown' },
  StatusType: { HEALTH: 'health', DATA: 'data', CONNECTION: 'connection', PING: 'ping' },
}));
jest.mock('../../../entity/healthStatusHistory.entity', () => ({ HealthStatusHistory: class HealthStatusHistory {} }));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../common/public-item.resolver', () => ({ PublicItemResolver: class PublicItemResolver {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: jest.fn() }));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: { filterItems: (...args: unknown[]) => mockFilterItems(...args) } }));

import { FindOperator } from 'typeorm';
import { HealthHistoryPublicService } from './health-history.public.service';

const mockFilterItems = jest.fn();
const mockRepositories: Record<string, { find: jest.Mock }> = {};

const USER = { user_id: 7, group_ids: [5] };
const ADMIN = { user_id: 1, group_ids: [1] };
const HOUR = 3600 * 1000;
const WINDOW = { start: Date.parse('2026-09-01T00:00:00Z'), end: Date.parse('2026-09-11T00:00:00Z') };
const T = (iso: string) => new Date(iso);

const ITEMS = [
  { item_id: 'cmp-dev', label: 'compellent01', hw_type: 'compellent', subsystem: 'device' },
  { item_id: 'nim-dev', label: 'NIMBLE-AF40', hw_type: 'nimble', subsystem: 'device' },
  { item_id: 'foreign', label: 'other-team-array', hw_type: 'compellent', subsystem: 'device' },
];
// error 2 days (began before the window), warning 5 hours, an open error since the last day of the window
const HISTORY = [
  { item_id: 'cmp-dev', status: 'error', createdAt: T('2026-08-31T00:00:00Z'), endedAt: T('2026-09-02T00:00:00Z'), reason: 'controller\n  offline' },
  { item_id: 'cmp-dev', status: 'warning', createdAt: T('2026-09-05T10:00:00Z'), endedAt: T('2026-09-05T15:00:00Z'), reason: null },
  { item_id: 'nim-dev', status: 'error', createdAt: T('2026-09-10T00:00:00Z'), endedAt: null, reason: 'disk failed' },
  { item_id: 'foreign', status: 'error', createdAt: T('2026-09-03T00:00:00Z'), endedAt: null, reason: 'not yours' },
];

function service(asked: object[] = []): HealthHistoryPublicService {
  return new HealthHistoryPublicService({ requireVisibleByIds: jest.fn().mockResolvedValue(asked) } as never);
}

beforeEach(() => {
  mockFilterItems.mockReset();
  mockRepositories.HealthStatusHistory = { find: jest.fn().mockResolvedValue(HISTORY) };
  mockRepositories.ObjectItem = {
    find: jest.fn(async ({ where }: { where: { item_id: FindOperator<string[]> } }) => {
      const wanted = where.item_id.value as unknown as string[];
      return ITEMS.filter((item) => wanted.includes(item.item_id));
    }),
  };
});

describe('HealthHistoryPublicService', () => {
  it('reads only health rows that are not silent, in the asked states, overlapping the window', async () => {
    mockFilterItems.mockResolvedValue(['cmp-dev', 'nim-dev']);

    await service().read(USER, { ...WINDOW });

    const [{ where, take, order }] = mockRepositories.HealthStatusHistory.find.mock.calls[0];
    expect(take).toBe(5000);
    expect(order).toEqual({ createdAt: 'DESC' });
    expect(where).toHaveLength(2);
    for (const one of where) {
      expect(one.type).toBe('health');
      expect(one.silent).toBe(false);
      expect(one.status.value).toEqual(['warning', 'error', 'unknown']);
      expect(one.createdAt.value).toEqual(new Date(WINDOW.end));
    }
    expect(where[1].endedAt.value).toEqual(new Date(WINDOW.start));
  });

  it('answers only the objects the caller may see, with the changes and the time of each state inside the window', async () => {
    mockFilterItems.mockResolvedValue(['cmp-dev', 'nim-dev']);

    const rows = await service().read(USER, { ...WINDOW });

    expect(mockFilterItems).toHaveBeenCalledWith([5], ['cmp-dev', 'nim-dev', 'foreign']);
    // NG's object subscriber puts the alias in place of the label after a load: an alias left out wipes the label
    expect(mockRepositories.ObjectItem.find.mock.calls[0][0].select).toEqual(
      { item_id: true, label: true, alias: true, hw_type: true, subsystem: true });
    expect(rows.map((row) => row.label)).toEqual(['compellent01', 'NIMBLE-AF40']);
    const [cmp, nimble] = rows;
    // the error began before the window: it is a period of the window, not a change inside it
    expect(cmp.changes).toBe(1);
    expect(cmp.periods).toBe(2);
    expect(cmp.ms_in_state).toEqual({ error: 24 * HOUR, warning: 5 * HOUR });
    expect(cmp.events[0]).toEqual({ status: 'error', started_at: Date.parse('2026-08-31T00:00:00Z'),
      ended_at: Date.parse('2026-09-02T00:00:00Z'), reason: 'controller; offline' });
    // still open: it lasts to the end of the window
    expect(nimble.changes).toBe(1);
    expect(nimble.ms_in_state).toEqual({ error: 24 * HOUR });
    expect(nimble.events[0].ended_at).toBeNull();
  });

  it('the admin group sees every object without an access check', async () => {
    const rows = await service().read(ADMIN, { ...WINDOW });

    expect(mockFilterItems).not.toHaveBeenCalled();
    expect(rows.map((row) => row.item_id)).toEqual(['cmp-dev', 'nim-dev', 'foreign']);
  });

  it('asked objects are checked first and each is answered, also one with no recorded problem', async () => {
    const asked = [ITEMS[0], { item_id: 'quiet', label: 'quiet01', hw_type: 'compellent', subsystem: 'device' }];
    mockRepositories.HealthStatusHistory.find.mockResolvedValue(HISTORY.filter((row) => row.item_id === 'cmp-dev'));

    const rows = await service(asked).read(USER, { ...WINDOW, item_ids: ['cmp-dev', 'quiet'] });

    const [{ where }] = mockRepositories.HealthStatusHistory.find.mock.calls[0];
    expect(where[0].item_id.value).toEqual(['cmp-dev', 'quiet']);
    expect(mockFilterItems).not.toHaveBeenCalled();
    expect(rows.map((row) => [row.item_id, row.periods])).toEqual([['cmp-dev', 2], ['quiet', 0]]);
    expect(rows[1].ms_in_state).toEqual({});
  });

  it('a window left out is the last 30 days to now, and the asked states narrow the read', async () => {
    mockFilterItems.mockResolvedValue([]);
    const before = Date.now();

    const rows = await service().read(USER, { statuses: ['error'] });

    const [{ where }] = mockRepositories.HealthStatusHistory.find.mock.calls[0];
    expect(where[0].status.value).toEqual(['error']);
    const start = (where[1].endedAt.value as Date).getTime();
    const end = (where[0].createdAt.value as Date).getTime();
    expect(end).toBeGreaterThanOrEqual(before);
    expect(end - start).toBe(30 * 24 * HOUR);
    expect(rows).toEqual([]);
  });
});
