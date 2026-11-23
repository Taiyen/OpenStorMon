import { classPageMaps, ClassPageDeps, forgetClassPageMaps, PageMap, TopologyCatalog, topologiesForSubject, topologyTypeRows, topologyTypesFromCatalog, withPageMaps } from './topology-types.public';

/** A small catalog shaped like the real one: two maps on the storage class, one of its own on one platform. */
const CLASS_LEVEL: TopologyCatalog = {
  'switch-storage': { label: 'Storage - SAN Switch', subsystems: ['device'], excludeHwType: ['truenas'] },
  'storage-vm-topology': { label: 'Storage - Server/VM', subsystems: ['device', 'volume'] },
};
const lookup = (className: string, hwType?: string, subsystem?: string): TopologyCatalog => {
  if (className !== 'storage') return {};
  if (subsystem) return subsystem === 'device' ? CLASS_LEVEL : {};
  if (hwType) return hwType === 'unity' ? { 'unity-own': 'Unity - Own map' } : {};
  return CLASS_LEVEL;
};

describe('public topology types list', () => {
  it('keeps the storage-volume type the UI already names', () => {
    const rows = topologyTypesFromCatalog({ 'storage-vm-topology': { label: 'Storage - Server/VM' } });
    expect(rows).toEqual([{ type: 'storage-vm-topology', label: 'Storage - Server/VM' }]);
  });

  it('empty catalog is []', () => {
    expect(topologyTypesFromCatalog({})).toEqual([]);
  });

  it('naming a platform does not hide the maps of its class', () => {
    expect(Object.keys(topologiesForSubject(lookup, 'storage', 'netapp'))).toEqual(['switch-storage', 'storage-vm-topology']);
  });

  it('a platform adds its own maps to the class ones', () => {
    expect(Object.keys(topologiesForSubject(lookup, 'storage', 'unity'))).toEqual(['switch-storage', 'storage-vm-topology', 'unity-own']);
  });

  it('leaves out a class map for a platform the map says it skips', () => {
    expect(Object.keys(topologiesForSubject(lookup, 'storage', 'truenas'))).toEqual(['storage-vm-topology']);
  });

  it('asks the catalog as before when a subsystem is named or no platform is', () => {
    expect(topologiesForSubject(lookup, 'storage', 'netapp', 'device')).toBe(CLASS_LEVEL);
    expect(topologiesForSubject(lookup, 'storage')).toBe(CLASS_LEVEL);
    expect(topologiesForSubject(lookup, 'tape', 'ibmts4500')).toEqual({});
  });
});

/** Class definitions shaped like NG's: LAN and SAN have a root topology page, tape has none. */
const DEFINITIONS: Record<string, { topology?: { isRootLevel?: boolean; menuItem?: { url?: string } } }> = {
  lan: { topology: { isRootLevel: true, menuItem: { url: '/api/menu/v1/page/lan/topology' } } },
  san: { topology: { isRootLevel: true, menuItem: { url: '/api/menu/v1/page/san/santopology' } } },
  tape: {},
};
const SAN_CATALOG: PageMap[] = [
  { type: 'switch-storage', label: 'SAN Switch - Storage' },
  { type: 'switch-server', label: 'SAN Switch - Server' },
  { type: 'switch-switch', label: 'SAN Switch - SAN Switch' },
];
const PAGES: Record<string, unknown> = {
  'lan/topology': {
    title: 'LAN Topology',
    tabs: [
      { title: 'Table', content: [{ type: 'TableBox', rows: [] }] },
      { title: 'Topology', content: [{ type: 'TopologyRequestBox', topologies: [
        { label: 'LAN', type: 'lan' },
        { label: 'FortiGate', type: 'fortigate', hw_type: 'fortigate' },
      ] }] },
    ],
  },
  'san/santopology': {
    title: 'SAN Topology',
    tabs: [{ title: 'SAN Topology', lazyContent: '/api/menu/v1/page/san/santopology/topology' }],
  },
};
const SAN_TAB = {
  title: 'SAN Topology',
  content: [{ type: 'TopologyRequestBox', topologies: [
    ...SAN_CATALOG,
    { label: 'SAN Switch - Tape', type: 'switch-tape' },
    { label: 'Fabric: fab-a', type: 'fabric', item_id: 'fab-a' },
    { label: 'Fabric: fab-b', type: 'fabric', item_id: 'fab-b' },
  ] }],
};

function deps(overrides: Partial<ClassPageDeps> = {}): ClassPageDeps & { page: jest.Mock; visible: jest.Mock } {
  return {
    definition: (className) => DEFINITIONS[className],
    page: jest.fn(async (handler: string, pageType: string) => {
      const page = PAGES[`${handler}/${pageType}`];
      if (!page) throw new Error('no page');
      return page;
    }),
    tab: jest.fn(async () => SAN_TAB),
    visible: jest.fn(async (ids: string[]) => ids),
    ...overrides,
  } as ClassPageDeps & { page: jest.Mock; visible: jest.Mock };
}

describe('maps of a class topology page', () => {
  beforeEach(() => forgetClassPageMaps());

  it('LAN lists the LAN and FortiGate maps its page draws', async () => {
    const maps = await classPageMaps('lan', deps());
    expect(maps).toEqual([{ type: 'lan', label: 'LAN' }, { type: 'fortigate', label: 'FortiGate', hw_type: 'fortigate' }]);
    expect(withPageMaps([], maps)).toEqual(maps);
    // a question about another LAN platform is not offered the FortiGate-only map
    expect(withPageMaps([], maps, { hwType: 'cisco' })).toEqual([{ type: 'lan', label: 'LAN' }]);
  });

  it('SAN adds the tape map and one row per fabric, with its id, to the catalog three', async () => {
    const reads = deps();
    const rows = withPageMaps(SAN_CATALOG, await classPageMaps('san', reads));
    expect(rows).toEqual([
      ...SAN_CATALOG,
      { type: 'switch-tape', label: 'SAN Switch - Tape' },
      { type: 'fabric', label: 'Fabric: fab-a', item_id: 'fab-a' },
      { type: 'fabric', label: 'Fabric: fab-b', item_id: 'fab-b' },
    ]);
    expect(reads.tab).toHaveBeenCalledWith('san', 'santopology', null, 'topology');
  });

  it('a fabric the caller cannot see is dropped, after the cache', async () => {
    await classPageMaps('san', deps());
    const hidden = deps({ visible: jest.fn(async (ids: string[]) => ids.filter((id) => id !== 'fab-b')) });
    const maps = await classPageMaps('san', hidden);
    expect(hidden.page).not.toHaveBeenCalled();
    expect(maps.filter((one) => one.type === 'fabric').map((one) => one.item_id)).toEqual(['fab-a']);
  });

  it('the page is read again once its minute has passed', async () => {
    let now = 1_000;
    const reads = deps({ now: () => now });
    await classPageMaps('lan', reads);
    now += 30_000;
    await classPageMaps('lan', reads);
    now += 60_000;
    await classPageMaps('lan', reads);
    expect(reads.page).toHaveBeenCalledTimes(2);
  });

  it('a page that throws, or a class without a root page, leaves the catalog rows alone', async () => {
    const broken = deps({ page: jest.fn(async () => { throw new Error('page failed'); }) });
    expect(withPageMaps(SAN_CATALOG, await classPageMaps('san', broken))).toEqual(SAN_CATALOG);
    const tape = deps();
    expect(await classPageMaps('tape', tape)).toEqual([]);
    expect(tape.page).not.toHaveBeenCalled();
    const hiddenFails = deps({ visible: jest.fn(async () => { throw new Error('acl failed'); }) });
    expect(await classPageMaps('san', hiddenFails)).toEqual([]);
  });

  it('a subsystem ask lists the catalog rows as before and reads no page', async () => {
    const readMaps = jest.fn(async () => [{ type: 'switch-tape', label: 'SAN Switch - Tape' }]);
    expect(await topologyTypeRows(SAN_CATALOG, { class: 'san', subsystem: 'port' }, readMaps)).toEqual(SAN_CATALOG);
    expect(readMaps).not.toHaveBeenCalled();
    expect(await topologyTypeRows(SAN_CATALOG, { class: 'san', hw_type: 'sanbrcd' }, readMaps))
      .toEqual([...SAN_CATALOG, { type: 'switch-tape', label: 'SAN Switch - Tape' }]);
    expect(readMaps).toHaveBeenCalledWith('san');
  });

  it('a map the catalog already names is listed once', () => {
    expect(withPageMaps(SAN_CATALOG, [SAN_CATALOG[0], { type: 'switch-tape', label: 'SAN Switch - Tape' }]))
      .toEqual([...SAN_CATALOG, { type: 'switch-tape', label: 'SAN Switch - Tape' }]);
  });

  it('a catalog map the catalog left out for a platform stays out', async () => {
    // the storage page draws the class catalog; the catalog skips switch-storage for truenas
    const page = [{ type: 'switch-storage', label: 'Storage - SAN Switch' }, { type: 'storage-vm-topology', label: 'Storage - Server/VM' }];
    const rows = topologyTypesFromCatalog(topologiesForSubject(lookup, 'storage', 'truenas'));
    expect(await topologyTypeRows(rows, { class: 'storage', hw_type: 'truenas' }, async () => page, Object.keys(CLASS_LEVEL)))
      .toEqual([{ type: 'storage-vm-topology', label: 'Storage - Server/VM' }]);
  });
});
