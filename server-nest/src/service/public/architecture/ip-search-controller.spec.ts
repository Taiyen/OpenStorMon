jest.mock('../../architecture/architecture.service', () => ({ ArchitectureService: class {} }));
jest.mock('../../../interceptor/architecture.interceptor', () => ({ ArchitectureInterceptor: class { intercept() {} } }));
jest.mock('../../metrics/MetricsWrapper', () => ({ MetricsWrapper: {} }));
jest.mock('../ApiKey', () => ({ ApiKey: { getUserByRequest: async () => ({ groups: [{ group_id: 5 }] }) } }));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: { filterItems: (_groups, ids) => Promise.resolve(ids.filter(id => id !== 'hidden')) } }));
jest.mock('../../configuration/Item', () => ({ Item: { search: (...args) => mockLegacy(...args) } }));
jest.mock('./items.public.service', () => ({ ItemsPublicService: class {} }));
jest.mock('./relations.public.service', () => ({ RelationsPublicService: class {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: jest.fn() }));
jest.mock('../../../config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('../../../entity/itemIp.entity', () => ({ ItemIp: class {} }));
jest.mock('./ip-search', () => ({ ...jest.requireActual('./ip-search'), searchIpAddresses: (...args) => mockIp(...args) }));
// Display names have their own spec; here they pass rows through so the IP filter is tested alone.
jest.mock('./object-display.public', () => ({ PublicObjectDisplay: { for: async () => ({ decorate: (row) => row }) } }));
import { ArchitecturePublicController } from './architecture.public.controller';
const mockLegacy = jest.fn();
const mockIp = jest.fn();
const rows = ['port-a', 'hidden', 'port-b', 'outside'].map((id, n) => ({ item_id: id, label: `port${n}`, hw_type: 'sanbrcd', subsystem: 'sanport', hw_type_entity: { class: 'san' } }));
function setup() {
  const architecture = { getItems: jest.fn(async () => rows) };
  const relations = { fillParents: jest.fn() };
  const controller = new ArchitecturePublicController(architecture as any, {} as any, relations as any);
  const query = (extra: Record<string, unknown> = {}) => controller.search({} as any,
    'sanport', 'sanbrcd', 'san', ['switch-a'], undefined,
    (extra.ip ?? '10.22') as string, undefined, undefined, undefined, undefined, undefined, undefined,
    extra.page as number, (extra.limit ?? 1) as number, false, false,
    extra.ip_op as string, extra.ip_from as string, extra.ip_to as string, extra.ip_cidr as string);
  return { query, architecture };
}
beforeEach(() => {
  mockLegacy.mockReset().mockResolvedValue(rows);
  mockIp.mockReset().mockResolvedValue(new Map([['port-a', ['10.22.111.22', '10.22.111.23']], ['hidden', ['10.22.111.24']], ['port-b', ['10.22.111.55']]]));
});
it('legacy ip keeps the original lookup, payload and pagination fields', async () => {
  const { query } = setup();const r = await query();
  expect(mockLegacy).toHaveBeenCalledWith({ ip: '10.22', hwType: 'sanbrcd', className: 'san', subsystem: 'sanport' });
  expect(mockIp).not.toHaveBeenCalled();
  expect(r.data.metadata).toEqual({ start: 0, end: 0, max: 2, page: 0 });
  expect(r.data.items[0]).not.toHaveProperty('matched_ips');
});
it('typed filter intersects subject and ACL before count and page, returning only matching addresses', async () => {
  const { query, architecture } = setup();
  const first = await query({ ip_op: 'range', ip_from: '10.22.111.22', ip_to: '10.22.111.55' });
  const second = await query({ ip_op: 'range', ip_from: '10.22.111.22', ip_to: '10.22.111.55', page: 1 });
  expect(mockLegacy).not.toHaveBeenCalled();
  expect(architecture.getItems).toHaveBeenCalledWith(expect.objectContaining({ parents: ['switch-a'], subsystem: 'sanport', hw_type: 'sanbrcd' }));
  expect(first.data.metadata.total).toBe(2);
  expect(first.data.items.map(r => r.item_id)).toEqual(['port-a']);
  expect(first.data.items[0].matched_ips).toEqual(['10.22.111.22', '10.22.111.23']);
  expect(first.data.items[0]).not.toHaveProperty('ips');
  expect(second.data.items.map(r => r.item_id)).toEqual(['port-b']);
  expect(second.data.metadata.ip_filter).toMatchObject({ version: 1, op: 'range', from: '10.22.111.22', to: '10.22.111.55' });
});
it('a typed empty result is distinguishable from an unsupported operation', async () => {
  mockIp.mockResolvedValue(new Map());
  const r = await setup().query({ ip_op: 'prefix' });
  expect(r.data.items).toEqual([]);
  expect(r.data.metadata).toMatchObject({ total: 0, ip_filter: { version: 1, op: 'prefix' } });
});
it('same-named objects have stable pages even when the inventory order changes', async () => {
  const { query, architecture } = setup();
  const twins = rows.filter(r => ['port-a', 'port-b'].includes(r.item_id)).map(r => ({ ...r, label: 'same-name' }));
  architecture.getItems.mockResolvedValueOnce([...twins].reverse()).mockResolvedValueOnce(twins);
  const first = await query({ ip_op: 'prefix' });
  const second = await query({ ip_op: 'prefix', page: 1 });
  expect(first.data.items.map(r => r.item_id)).toEqual(['port-a']);
  expect(second.data.items.map(r => r.item_id)).toEqual(['port-b']);
});
