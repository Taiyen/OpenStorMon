jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name: string }) => mockRepositories[entity.name] }),
}));
jest.mock('../../../entity/healthStatus.entity', () => ({
  HealthStatus: class HealthStatus {},
  Status: { OK: 'ok', WARNING: 'warning', ERROR: 'error', UNKNOWN: 'unknown' },
  StatusType: { HEALTH: 'health', DATA: 'data', CONNECTION: 'connection', PING: 'ping' },
}));
jest.mock('../../../entity/healthStatusHistory.entity', () => ({ HealthStatusHistory: class HealthStatusHistory {} }));
jest.mock('../../../entity/hostcfg.entity', () => ({ HostCfg: class HostCfg {} }));
jest.mock('../../../entity/hostcfgRelation.entity', () => ({ HostcfgRelation: class HostcfgRelation {} }));
jest.mock('../../../entity/microserviceJobsStatus.entity', () => ({ MicroserviceJobStatus: class MicroserviceJobStatus {} }));
jest.mock('../common/public-item.resolver', () => ({ PublicItemResolver: class PublicItemResolver {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: jest.fn() }));
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: {
    filterItems: (...args: unknown[]) => mockFilterItems(...args),
    getHwTypeStatus: (...args: unknown[]) => mockHwTypeStatus(...args),
  },
}));
jest.mock('../../metrics/Definitions', () => ({
  isRootSubsystem: (_hwType: string, subsystem: string) => subsystem === 'device',
}));

import { FindOperator } from 'typeorm';
import { ITEM_STATUS } from '@const/aclResponse.constants';
import { requirePublicCaller } from '../common/public-caller';
import { DataStatusPublicController } from './data-status.public.controller';
import { DataStatusPublicModule } from './data-status.public.module';
import { DataStatusPublicService } from './data-status.public.service';

const mockFilterItems = jest.fn();
const mockHwTypeStatus = jest.fn();
const mockRepositories: Record<string, { find: jest.Mock; exists: jest.Mock }> = {};

const USER = { user_id: 7, group_ids: [5] };
const DAY = 24 * 3600 * 1000;
const T = (iso: string) => new Date(iso);
const WINDOW = { start: Date.parse('2026-09-22T00:00:00Z'), end: Date.parse('2026-09-29T00:00:00Z') };

const SYNOLOGY = { hostcfg_id: 'hc-sy', label: 'sy', hw_type: 'synology', disabled: false, data_updated_at: T('2026-09-20T10:00:00Z'), hw_type_entity: { hw_type: 'synology', label: 'Synology' } };
const COMPELLENT = { hostcfg_id: 'hc-cmp', label: 'compellent01', hw_type: 'compellent', disabled: false, data_updated_at: T('2026-09-28T23:55:00Z'), hw_type_entity: { hw_type: 'compellent', label: 'Dell Compellent' } };
const OLD_TAPE = { hostcfg_id: 'hc-tape', label: 'tape-old', hw_type: 'ts3500', disabled: true, data_updated_at: null, hw_type_entity: { hw_type: 'ts3500', label: 'IBM TS3500' } };
const FINE = { hostcfg_id: 'hc-fine', label: 'fine01', hw_type: 'compellent', disabled: false, data_updated_at: T('2026-09-28T23:55:00Z'), hw_type_entity: { hw_type: 'compellent', label: 'Dell Compellent' } };
const IGNORED = { hostcfg_id: 'hc-ign', label: 'lab-array', hw_type: 'compellent', disabled: false, ignore_health_status: true, ignore_health_status_reason: 'lab array, rebuilt weekly', data_updated_at: null, hw_type_entity: { hw_type: 'compellent', label: 'Dell Compellent' } };
const MORPHEUS = { hostcfg_id: 'hc-morph', label: 'Morphverze3', hw_type: 'morpheus', disabled: false, data_updated_at: null, hw_type_entity: { hw_type: 'morpheus', label: 'HPE Morpheus VME' } };

const ITEMS: Record<string, object> = {
  'sy-dev': { item_id: 'sy-dev', label: 'sy', hw_type: 'synology', subsystem: 'device', parents: [] },
  'sy-vol': { item_id: 'sy-vol', label: 'volume1', hw_type: 'synology', subsystem: 'volume', parents: [{ item_id: 'sy-dev' }], root_parent: { item_id: 'sy-dev', label: 'sy' } },
  'cmp-dev': { item_id: 'cmp-dev', label: 'compellent01', hw_type: 'compellent', subsystem: 'device', parents: [] },
  'lib-1': { item_id: 'lib-1', label: 'ts3500SockaTap1xx', hw_type: 'ts3500', subsystem: 'device', parents: [] },
  'fine-dev': { item_id: 'fine-dev', label: 'fine01', hw_type: 'compellent', subsystem: 'device', parents: [] },
  'lib-2': { item_id: 'lib-2', label: 'ts3500Other', hw_type: 'ts3500', subsystem: 'device', parents: [] },
  'ign-dev': { item_id: 'ign-dev', label: 'lab-array', hw_type: 'compellent', subsystem: 'device', parents: [] },
  // fed by an OS agent: no connection, NG keeps its data rows under the server itself
  'lnx-1': { item_id: 'lnx-1', label: 'linux01', hw_type: 'linux', subsystem: 'device', parents: [] },
  'lnx-fs': { item_id: 'lnx-fs', label: '/var', hw_type: 'linux', subsystem: 'filesystem', parents: [{ item_id: 'lnx-1' }], root_parent: { item_id: 'lnx-1', label: 'linux01' } },
  'win-1': { item_id: 'win-1', label: 'win01', hw_type: 'windows', subsystem: 'device', parents: [] },
};
const RELATIONS = [
  { hostcfg_id: 'hc-sy', item_id: 'sy-dev', _item: ITEMS['sy-dev'] },
  { hostcfg_id: 'hc-cmp', item_id: 'cmp-dev', _item: ITEMS['cmp-dev'] },
  { hostcfg_id: 'hc-tape', item_id: 'lib-2', _item: ITEMS['lib-2'] },
  { hostcfg_id: 'hc-fine', item_id: 'fine-dev', _item: ITEMS['fine-dev'] },
  { hostcfg_id: 'hc-ign', item_id: 'ign-dev', _item: ITEMS['ign-dev'] },
];
const STATES = [
  { item_id: 'hc-sy', type: 'data', status: 'error', data: 'no available stats: error\n', updatedAt: T('2026-09-25T22:45:00Z') },
  { item_id: 'hc-sy', type: 'connection', status: 'ok', data: null, updatedAt: T('2026-09-28T23:50:00Z') },
  { item_id: 'hc-cmp', type: 'connection', status: 'ok', data: null, updatedAt: T('2026-09-28T23:50:00Z') },
  { item_id: 'hc-morph', type: 'connection', status: 'error', data: 'Connection failed!', updatedAt: T('2026-09-28T23:50:00Z') },
  { item_id: 'hc-ign', type: 'connection', status: 'error', data: 'Connection failed!', updatedAt: T('2026-09-28T23:50:00Z') },
];
const HISTORY = [
  // opened long before the window and still open
  { item_id: 'hc-morph', type: 'connection', status: 'error', reason: 'Connection failed!', silent: false, createdAt: T('2026-09-10T19:46:00Z'), endedAt: null },
  // began before the window, ended inside it
  { item_id: 'hc-cmp', type: 'connection', status: 'error', reason: 'Connection failed!', silent: false, createdAt: T('2026-08-26T12:41:00Z'), endedAt: T('2026-09-23T09:55:00Z') },
  // ended before the window
  { item_id: 'hc-cmp', type: 'connection', status: 'error', reason: 'Timeout', silent: false, createdAt: T('2026-09-01T10:00:00Z'), endedAt: T('2026-09-01T10:05:00Z') },
  // silenced by the owner
  { item_id: 'hc-cmp', type: 'data', status: 'error', reason: 'muted', silent: true, createdAt: T('2026-09-24T10:00:00Z'), endedAt: T('2026-09-24T11:00:00Z') },
  // begins after the window
  { item_id: 'hc-sy', type: 'data', status: 'error', reason: 'later', silent: false, createdAt: T('2026-09-29T10:00:00Z'), endedAt: null },
  { item_id: 'hc-ign', type: 'connection', status: 'error', reason: 'Connection failed!', silent: false, createdAt: T('2026-09-20T10:00:00Z'), endedAt: null },
  // the health task's own row for an OS agent that stopped sending
  { item_id: 'lnx-1', type: 'data', status: 'error', reason: 'No performance data received from OS Agent in the last 3 hours', silent: false, createdAt: T('2026-09-27T08:00:00Z'), endedAt: null },
  { item_id: 'win-1', type: 'data', status: 'error', reason: 'No performance data received from OS Agent in the last 3 hours', silent: false, createdAt: T('2026-08-01T08:00:00Z'), endedAt: T('2026-08-01T12:00:00Z') },
];
const s = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const RUNS = [
  { microservice: 'synology', identification: 'hc-sy', status: 'successful', start: s('2026-09-24T21:40:00Z'), end: s('2026-09-24T21:41:00Z'), _microservice: { microservice: 'synology', hw_type: 'synology' } },
  { microservice: 'synology', identification: 'hc-sy', status: 'error', start: s('2026-09-24T21:50:00Z'), end: s('2026-09-24T21:51:00Z'), _microservice: { microservice: 'synology', hw_type: 'synology' } },
  { microservice: 'synology', identification: 'sy', status: 'error', start: s('2026-09-28T22:50:00Z'), end: s('2026-09-28T22:51:00Z'), _microservice: { microservice: 'synology', hw_type: 'synology' } },
  // the same label on another platform's collector is another connection
  { microservice: 'brocade', identification: 'sy', status: 'successful', start: s('2026-09-28T23:00:00Z'), end: s('2026-09-28T23:01:00Z'), _microservice: { microservice: 'brocade', hw_type: 'sanbrcd' } },
];

// the few TypeORM operators the service uses, read back from their FindOperator objects
function holds(value: unknown, test: unknown): boolean {
  if (test instanceof FindOperator) {
    const op = test as FindOperator<unknown>;
    switch (op.type) {
      case 'in': return (op.value as unknown[]).includes(value);
      case 'isNull': return value === null || value === undefined;
      case 'not': return !holds(value, op.value);
      case 'lessThanOrEqual': return value !== null && (value as Date) <= (op.value as Date);
      case 'moreThanOrEqual': return value !== null && (value as Date) >= (op.value as Date);
      default: throw new Error(`operator ${op.type} is not modelled`);
    }
  }
  if (test && typeof test === 'object' && !(test instanceof Date)) {
    return Object.entries(test).every(([key, inner]) => holds((value as Record<string, unknown>)?.[key], inner));
  }
  return value === test;
}

function repository(rows: object[]) {
  const matching = (options: { where?: object | object[] }) => {
    const where = options.where ? (Array.isArray(options.where) ? options.where : [options.where]) : [{}];
    return rows.filter((row) => where.some((one) => holds(row, one))).map((row) => ({ ...row }));
  };
  return {
    find: jest.fn(async (options: { where?: object | object[]; take?: number }) => matching(options)),
    exists: jest.fn(async (options: { where?: object | object[] }) => matching(options).length > 0),
  };
}

function withData(hostcfgs = [SYNOLOGY, COMPELLENT, OLD_TAPE, MORPHEUS, FINE, IGNORED]) {
  mockRepositories.HostCfg = repository(hostcfgs);
  mockRepositories.HostcfgRelation = repository(RELATIONS);
  mockRepositories.HealthStatus = repository(STATES);
  mockRepositories.HealthStatusHistory = repository(HISTORY);
  mockRepositories.MicroserviceJobStatus = repository(RUNS);
}

function service(visible = Object.keys(ITEMS)) {
  const resolver = {
    requireVisibleByIds: jest.fn(async (_caller: unknown, ids: string[]) => {
      if (ids.some((id) => !visible.includes(id))) {
        throw new Error('Item not visible');
      }
      return ids.map((id) => ITEMS[id]);
    }),
  };
  return { status: new DataStatusPublicService(resolver as never), resolver };
}

describe('public data status', () => {
  beforeEach(() => {
    mockFilterItems.mockReset();
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    mockHwTypeStatus.mockReset();
    mockHwTypeStatus.mockResolvedValue(ITEM_STATUS.granted);
    withData();
  });

  it('a part of a device is collected by the connection of its root', async () => {
    const [row] = await service().status.read(USER, { item_ids: ['sy-vol'], ...WINDOW });

    expect(row.asked_item_ids).toEqual(['sy-vol']);
    expect(row.connection).toEqual({ hostcfg_id: 'hc-sy', label: 'sy', hw_type: 'synology', hw_type_label: 'Synology', enabled: true, ignored: false, ignore_reason: null });
    expect(row.devices).toEqual([{ item_id: 'sy-dev', label: 'sy' }]);
    expect(row.state.data).toEqual({ status: 'error', updated_at: Date.parse('2026-09-25T22:45:00Z'), reason: 'no available stats: error' });
    expect(row.last_success_at).toBe(Date.parse('2026-09-20T10:00:00Z'));
  });

  it('an outage open since before the window comes back open; one that ended inside it is kept', async () => {
    const rows = await service().status.read(USER, { ...WINDOW });
    const morpheus = rows.find((one) => one.connection?.label === 'Morphverze3');
    const compellent = rows.find((one) => one.connection?.label === 'compellent01');

    expect(morpheus.events).toEqual([{ type: 'connection', status: 'error', started_at: Date.parse('2026-09-10T19:46:00Z'), ended_at: null, reason: 'Connection failed!' }]);
    // the one that ended before the window, the silenced one and the one after it are not there
    expect(compellent.events.map((one) => one.reason)).toEqual(['Connection failed!']);
    expect(compellent.events_total).toBe(1);
    expect(rows.find((one) => one.connection?.label === 'sy').events).toEqual([]);
  });

  it('runs are matched by the connection id and by its label on a collector of its platform', async () => {
    const [row] = await service().status.read(USER, { item_ids: ['sy-dev'], ...WINDOW });

    expect(row.runs).toEqual({
      kept: 3,
      kept_since: Date.parse('2026-09-24T21:40:00Z'),
      last_at: Date.parse('2026-09-28T22:51:00Z'),
      last_status: 'error',
      last_success_at: Date.parse('2026-09-24T21:41:00Z'),
      failed_since_success: 2,
    });
  });

  it('an object no enabled connection collects has no connection; a switched-off one says so', async () => {
    const rows = await service().status.read(USER, { item_ids: ['lib-1', 'lib-2'], ...WINDOW });

    const lonely = rows.find((one) => one.asked_item_ids.includes('lib-1'));
    const off = rows.find((one) => one.asked_item_ids.includes('lib-2'));
    expect(lonely.connection).toBeNull();
    expect(lonely.recorded_for).toBeNull();
    expect(lonely.devices).toEqual([{ item_id: 'lib-1', label: 'ts3500SockaTap1xx' }]);
    expect(off.connection.enabled).toBe(false);
  });

  it('an object with no connection brings the data outage NG keeps under its own device', async () => {
    const rows = await service().status.read(USER, { item_ids: ['lnx-fs', 'win-1', 'lib-1'], ...WINDOW });
    const fs = rows.find((one) => one.asked_item_ids.includes('lnx-fs'));
    const win = rows.find((one) => one.asked_item_ids.includes('win-1'));

    expect(fs.connection).toBeNull();
    expect(fs.recorded_for).toEqual({ item_id: 'lnx-1', label: 'linux01' });
    expect(fs.events).toEqual([{ type: 'data', status: 'error', started_at: Date.parse('2026-09-27T08:00:00Z'), ended_at: null, reason: 'No performance data received from OS Agent in the last 3 hours' }]);
    // an outage long over still shows NG watches it, with nothing in the window
    expect(win.recorded_for).toEqual({ item_id: 'win-1', label: 'win01' });
    expect(win.events).toEqual([]);

    const problems = await service().status.read(USER, { item_ids: ['lnx-fs', 'win-1', 'lib-1'], ...WINDOW, problems_only: true });
    expect(problems.map((one) => one.asked_item_ids)).toEqual([['lnx-fs']]);
  });

  it('a connection whose health the admin set NG to ignore is no problem, and says so with its reason', async () => {
    const [asked] = await service().status.read(USER, { item_ids: ['ign-dev'], ...WINDOW });
    expect(asked.connection).toMatchObject({ label: 'lab-array', ignored: true, ignore_reason: 'lab array, rebuilt weekly' });

    expect(await service().status.read(USER, { item_ids: ['ign-dev'], ...WINDOW, problems_only: true })).toEqual([]);
    const estate = await service().status.read(USER, { ...WINDOW, problems_only: true });
    expect(estate.some((one) => one.connection.label === 'lab-array')).toBe(false);
  });

  it('an object the caller may not see is refused, and nothing is read', async () => {
    const { status } = service(['sy-dev']);

    await expect(status.read(USER, { item_ids: ['sy-dev', 'cmp-dev'] })).rejects.toThrow('Item not visible');
    expect(mockRepositories.HealthStatus.find).not.toHaveBeenCalled();
  });

  it('the estate keeps only the connections with a problem, a connection without objects by its platform access', async () => {
    const rows = await service().status.read(USER, { ...WINDOW, problems_only: true });
    expect(rows.map((one) => one.connection.label).sort()).toEqual(['Morphverze3', 'compellent01', 'sy']);
    // the switched-off connection is never read in the estate
    expect(rows.some((one) => one.connection.label === 'tape-old')).toBe(false);
    // access is checked only for the connections with a problem
    expect(mockFilterItems.mock.calls.flatMap((call) => call[1])).not.toContain('fine-dev');

    mockHwTypeStatus.mockResolvedValue(ITEM_STATUS.denied);
    const denied = await service().status.read(USER, { ...WINDOW, problems_only: true });
    expect(denied.map((one) => one.connection.label).sort()).toEqual(['compellent01', 'sy']);
  });

  it('without a window only what is open now counts', async () => {
    const rows = await service().status.read(USER, { problems_only: true, end: WINDOW.end + DAY });
    expect(rows.find((one) => one.connection.label === 'compellent01')).toBeUndefined();
    expect(rows.find((one) => one.connection.label === 'Morphverze3').events).toHaveLength(1);
  });

  it('the door reads for the caller of the key', async () => {
    (requirePublicCaller as jest.Mock).mockResolvedValue(USER);
    const read = jest.fn(async () => []);
    const controller = new DataStatusPublicController({ read } as never);

    await expect(controller.read({} as never, { item_ids: ['sy-dev'], problems_only: true })).resolves.toEqual({ statusCode: 200, data: [] });
    expect(read).toHaveBeenCalledWith(USER, { item_ids: ['sy-dev'], problems_only: true });
    expect(DataStatusPublicModule).toBeDefined();
  });
});
