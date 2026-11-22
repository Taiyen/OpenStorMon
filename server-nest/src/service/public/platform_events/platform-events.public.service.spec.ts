jest.mock('../common/public-item.resolver', () => ({
  PublicItemResolver: class PublicItemResolver {},
}));
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: { filterItems: (...args: unknown[]) => mockFilterItems(...args) },
}));
jest.mock('../../metrics/MetricsWrapper', () => ({
  MetricsWrapper: { getEventTables: (...args: unknown[]) => mockEventTables(...args) },
}));
jest.mock('../../metrics/Definitions', () => ({
  ObjectItemToArchItem: (rows: unknown[]) => rows,
}));
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ query: mockQuery, getRepository: () => ({ find: mockFind }) }),
}));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
// Labels and UI pages are tested in the object display spec.
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: { for: async () => ({ displayOf: () => ({ ui_path: '/page' }) }) },
}));

import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import { PlatformEventsPublicService } from './platform-events.public.service';

const mockFilterItems = jest.fn();
const mockEventTables = jest.fn();
const mockQuery = jest.fn();
const mockFind = jest.fn();

const CALLER = { user_id: 7, group_ids: [5] };
const FROM = Date.parse('2026-09-11T00:00:00.000Z');
const TO = Date.parse('2026-09-18T00:00:00.000Z');

const CLUSTER = { item_id: 'ntnx-1', label: 'NTNX-1', class: 'virtualization', hw_type: 'nutanix', subsystem: 'cluster' };
const OCP = { item_id: 'ocp-1', label: 'OCP-1', class: 'container', hw_type: 'openshift', subsystem: 'cluster' };
const VM = { item_id: 'vm-1', label: 'vm01', class: 'virtualization', hw_type: 'vmware', subsystem: 'vm' };
const TABLES: Record<string, { label: string; type: string; columns: string[] }[]> = {
  'nutanix/cluster': [{ label: 'Events', type: 'nutanix_event', columns: ['Severity', 'Message'] }],
  'openshift/cluster': [{ label: 'Events', type: 'ocp_event', columns: ['Reason', 'Message', 'Type', 'Involved Object'] }],
};

type Call = { sql: string; params: unknown[] };
let calls: Call[] = [];
let answers: { kept?: unknown[]; matched?: unknown[]; before?: unknown[]; page?: unknown[]; kinds?: unknown[]; facet?: unknown[] } = {};

function serviceWith(resolver: Record<string, jest.Mock> = {}) {
  const itemResolver = {
    requireVisibleByIds: jest.fn(async (_caller, ids: string[]) => [CLUSTER, OCP, VM].filter((one) => ids.includes(one.item_id))),
    validateSubject: jest.fn(async (subject) => subject),
    ...resolver,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { service: new PlatformEventsPublicService(itemResolver as any), itemResolver };
}

function ofKind(sql: string): Call[] {
  return calls.filter((one) => one.sql.includes(sql));
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(XormonException);
  return (error as XormonException).getStatus();
}

beforeEach(() => {
  calls = [];
  answers = {
    kept: [{ type: 'nutanix_event', count: 5890, first: new Date('2026-09-02T00:01:38Z'), last: new Date('2026-09-18T10:16:35Z') }],
    matched: [{ type: 'nutanix_event', count: 2 }],
    before: [],
    page: [
      { event_id: 2, item_id: 'ntnx-1', type: 'nutanix_event', time: new Date('2026-09-17T10:16:35Z'), data: ['kCritical', 'disk predictive failure'] },
      { event_id: 1, item_id: 'ntnx-1', type: 'nutanix_event', time: new Date('2026-09-16T10:15:05Z'), data: ['kCritical', 'stargate restarted'] },
    ],
    kinds: [],
    facet: [{ value: 'kWarning', count: 3000 }, { value: 'kCritical', count: 890 }],
  };
  mockQuery.mockReset();
  mockQuery.mockImplementation(async (sql: string, params: unknown[]) => {
    calls.push({ sql, params });
    if (sql.startsWith('SELECT DISTINCT o.hw_type')) return answers.kinds;
    if (sql.includes('MIN(time)')) return answers.kept;
    if (sql.includes('MAX(time) AS at')) return answers.before;
    if (sql.includes('AS value')) return answers.facet;
    if (sql.includes('SELECT event_id')) return answers.page;
    return answers.matched;
  });
  mockFilterItems.mockReset();
  mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
  mockEventTables.mockReset();
  mockEventTables.mockImplementation((_class: string, hwType: string, subsystem: string) => TABLES[`${hwType}/${subsystem}`] ?? null);
  mockFind.mockReset();
  mockFind.mockResolvedValue([]);
});

describe('PlatformEventsPublicService', () => {
  it('reads the events of asked objects with the caller rights and labels each value by its declared column', async () => {
    const { service, itemResolver } = serviceWith();
    const data = await service.query(CALLER, { item_ids: ['ntnx-1'], from: FROM, to: TO });

    expect(itemResolver.requireVisibleByIds).toHaveBeenCalledWith(CALLER, ['ntnx-1']);
    expect(data.count).toBe(2);
    expect(data.sources).toHaveLength(1);
    expect(data.sources[0]).toMatchObject({
      type: 'nutanix_event', label: 'Events', columns: ['Severity', 'Message'], matched: 2, match_applies: true,
      kept: { count: 5890, first: '2026-09-02T00:01:38.000Z', last: '2026-09-18T10:16:35.000Z' },
      items: [{ item_id: 'ntnx-1', label: 'NTNX-1', ui_path: '/page' }],
    });
    expect(data.events[0]).toMatchObject({
      event_id: 2, label: 'NTNX-1', time: '2026-09-17T10:16:35.000Z',
      fields: [{ column: 'Severity', value: 'kCritical' }, { column: 'Message', value: 'disk predictive failure' }],
    });
    // every read is bound to the asked table and object
    for (const call of calls) {
      expect(call.params).toEqual(expect.arrayContaining(['nutanix_event', ['ntnx-1']]));
    }
  });

  it('a foreign or unknown id is refused with 403 before any event is read', async () => {
    const { service } = serviceWith({
      requireVisibleByIds: jest.fn(async () => { throw new XormonException('Item not visible', HttpStatus.FORBIDDEN); }),
    });
    expect(await statusOf(service.query(CALLER, { item_ids: ['foreign'] }))).toBe(HttpStatus.FORBIDDEN);
    expect(calls).toEqual([]);
  });

  it('without asked ids only the visible objects of kinds that declare a table are read', async () => {
    answers.kinds = [
      { hw_type: 'nutanix', subsystem: 'cluster', class: 'virtualization' },
      { hw_type: 'vmware', subsystem: 'vm', class: 'virtualization' },
    ];
    mockFind.mockResolvedValue([CLUSTER, { ...CLUSTER, item_id: 'hidden', label: 'Hidden' }]);
    mockFilterItems.mockResolvedValue(['ntnx-1']);
    const { service } = serviceWith();
    const data = await service.query(CALLER, {});

    expect(mockFind).toHaveBeenCalledWith(expect.objectContaining({ where: [{ hw_type: 'nutanix', subsystem: 'cluster' }] }));
    expect(mockFilterItems).toHaveBeenCalledWith([5], ['ntnx-1', 'hidden']);
    expect(data.sources.map((one) => one.items.map((item) => item.item_id))).toEqual([['ntnx-1']]);
    const bound = calls.filter((one) => !one.sql.startsWith('SELECT DISTINCT'));
    expect(bound.length).toBeGreaterThan(0);
    for (const call of bound) {
      expect(JSON.stringify(call.params)).not.toContain('hidden');
    }
  });

  it('a kind keeps only its own objects, and a kind without a table reads nothing', async () => {
    answers.kinds = [
      { hw_type: 'nutanix', subsystem: 'cluster', class: 'virtualization' },
      { hw_type: 'openshift', subsystem: 'cluster', class: 'container' },
    ];
    mockFind.mockResolvedValue([OCP]);
    const { service, itemResolver } = serviceWith();
    const data = await service.query(CALLER, { subject: { hw_type: 'openshift' } });

    expect(itemResolver.validateSubject).toHaveBeenCalledWith({ hw_type: 'openshift' });
    expect(mockFind).toHaveBeenCalledWith(expect.objectContaining({ where: [{ hw_type: 'openshift', subsystem: 'cluster' }] }));
    expect(data.sources.map((one) => one.type)).toEqual(['ocp_event']);

    calls = [];
    mockFind.mockClear();
    const none = await service.query(CALLER, { subject: { hw_type: 'vmware', subsystem: 'vm' } });
    expect(none.sources).toEqual([]);
    expect(mockFind).not.toHaveBeenCalled();
    expect(calls.map((one) => one.sql.slice(0, 22))).toEqual(['SELECT DISTINCT o.hw_t']);
  });

  it('the window bounds the counted and listed events, and the newest one before it is kept apart', async () => {
    answers.before = [{ type: 'nutanix_event', at: new Date('2026-09-10T12:00:00Z') }];
    const { service } = serviceWith();
    const data = await service.query(CALLER, { item_ids: ['ntnx-1'], from: FROM, to: TO });

    expect(ofKind('MIN(time)')[0].params).not.toContainEqual(new Date(FROM));
    for (const call of [...ofKind('COUNT(*)::int AS count FROM'), ...ofKind('SELECT event_id')]) {
      expect(call.sql).toContain('time >=');
      expect(call.params).toEqual(expect.arrayContaining([new Date(FROM), new Date(TO)]));
    }
    expect(ofKind('MAX(time) AS at')[0].params).toContainEqual(new Date(FROM));
    expect(data.sources[0].last_before).toBe('2026-09-10T12:00:00.000Z');
  });

  it('a window that ends before it begins is 400; without a window nothing older is looked for', async () => {
    const { service } = serviceWith();
    expect(await statusOf(service.query(CALLER, { item_ids: ['ntnx-1'], from: TO, to: FROM }))).toBe(HttpStatus.BAD_REQUEST);

    calls = [];
    const data = await service.query(CALLER, { item_ids: ['ntnx-1'] });
    expect(ofKind('MAX(time) AS at')).toEqual([]);
    expect(data.from).toBeNull();
    expect(data.sources[0].last_before).toBeNull();
  });

  it('a match is applied on the declared column of each table, and a table without that column matches nothing', async () => {
    answers.kept = [...answers.kept, { type: 'ocp_event', count: 4219, first: null, last: null }];
    const { service } = serviceWith();
    const data = await service.query(CALLER, {
      item_ids: ['ntnx-1', 'ocp-1'], match: [{ column: 'Severity', values: ['kCritical'] }],
    });

    const [page] = ofKind('SELECT event_id');
    expect(page.sql).toContain('data[1] = ANY(');
    expect(page.params).toContainEqual(['kCritical']);
    expect(page.params).not.toContain('ocp_event');
    const ocp = data.sources.find((one) => one.type === 'ocp_event');
    expect(ocp).toMatchObject({ match_applies: false, matched: 0, kept: { count: 4219 } });
  });

  it('a type keeps only that table', async () => {
    const { service } = serviceWith();
    const data = await service.query(CALLER, { item_ids: ['ntnx-1', 'ocp-1'], type: 'ocp_event' });
    expect(data.sources.map((one) => one.type)).toEqual(['ocp_event']);
    expect(data.without_table).toEqual([]);
  });

  it('pages by offset and limit; a count reads no event', async () => {
    answers.matched = [{ type: 'nutanix_event', count: 25 }];
    const { service } = serviceWith();
    await service.query(CALLER, { item_ids: ['ntnx-1'], page: 2, limit: 10, order: 'oldest_first' });
    const [page] = ofKind('SELECT event_id');
    expect(page.sql).toContain('ORDER BY time ASC, event_id ASC');
    expect(page.params.slice(-2)).toEqual([10, 10]);

    calls = [];
    const counted = await service.query(CALLER, { item_ids: ['ntnx-1'], count: true });
    expect(counted.count).toBe(25);
    expect(counted.events).toBeUndefined();
    expect(ofKind('SELECT event_id')).toEqual([]);
  });

  it('an asked object whose kind declares no event table is named apart', async () => {
    const { service } = serviceWith();
    const data = await service.query(CALLER, { item_ids: ['vm-1'] });
    expect(data.sources).toEqual([]);
    expect(data.count).toBe(0);
    expect(data.without_table).toEqual([{ item_id: 'vm-1', label: 'vm01', class: 'virtualization', hw_type: 'vmware', subsystem: 'vm' }]);
    expect(calls).toEqual([]);
  });

  it('facets list the values of each declared column and say when more exist', async () => {
    answers.facet = Array.from({ length: 51 }, (_v, at) => ({ value: `v${at}`, count: 51 - at }));
    const { service } = serviceWith();
    const data = await service.query(CALLER, { item_ids: ['ntnx-1'], facets: true, count: true });
    const facets = data.sources[0].facets;
    expect(facets.map((one) => one.column)).toEqual(['Severity', 'Message']);
    expect(facets[0].values).toHaveLength(50);
    expect(facets[0].complete).toBe(false);
    expect(ofKind('AS value')[0].sql).toContain('data[1]');
    expect(ofKind('AS value')[1].sql).toContain('data[2]');
  });
});
