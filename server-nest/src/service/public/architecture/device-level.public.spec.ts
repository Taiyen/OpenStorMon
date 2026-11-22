jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: () => ({ find: (...args: unknown[]) => mockFind(...args) }) }),
}));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));

import { deviceLevelItems, isDeviceLevel } from './device-level.public';

const mockFind = jest.fn();

type Row = { item_id: string; label: string; hw_type: string; subsystem: string; class: string; parents?: Row[] };

function entity(row: Row) {
  return {
    item_id: row.item_id,
    label: row.label,
    hw_type: row.hw_type,
    subsystem: row.subsystem,
    hw_type_entity: { hw_type: row.hw_type, class: row.class, label: row.hw_type },
    parents: (row.parents ?? []).map((parent) => ({ parent: parent.item_id, child: row.item_id, _parent: entity(parent) })),
  };
}

const TAPE_GROUP = { item_id: 'grp-1', label: 'tapea', hw_type: 'ibmts4300', subsystem: 'group', class: 'tape' };
const TAPE = { item_id: 'tape-1', label: 'ts4500-a', hw_type: 'ibmts4500', subsystem: 'device', class: 'tape', parents: [TAPE_GROUP] };
const VEEAM_MANAGER = { item_id: 'mgr-1', label: 'veeamone', hw_type: 'veeambr', subsystem: 'manager', class: 'backup' };
const VEEAM = { item_id: 'vbr-1', label: 'Primary-VBR', hw_type: 'veeambr', subsystem: 'device', class: 'backup', parents: [VEEAM_MANAGER] };
const LAN_TOP = { item_id: 'lan-1', label: 'core-sw', hw_type: 'cisco', subsystem: 'device', class: 'lan' };
const LAN_UNDER = { item_id: 'lan-2', label: 'edge-sw', hw_type: 'cisco', subsystem: 'device', class: 'lan', parents: [LAN_TOP] };
const CLUSTER = { item_id: 'cl-1', label: 'prod', hw_type: 'vmware', subsystem: 'cluster', class: 'virtualization' };
const HOST = { item_id: 'esx-1', label: 'esx-01', hw_type: 'vmware', subsystem: 'host', class: 'virtualization', parents: [CLUSTER] };
const NG_DB = { item_id: 'tsdb-1', label: 'xormon', hw_type: 'timescaledb', subsystem: 'db', class: 'database' };
const CV_DEVICE = { item_id: 'cv-1', label: 'commserve', hw_type: 'commvault', subsystem: 'device', class: 'backup' };
const CV_LIBRARY = { item_id: 'lib-1', label: 'lib-a', hw_type: 'commvault', subsystem: 'library', class: 'backup', parents: [CV_DEVICE] };
const LEGACY_ROOT = { item_id: 'legacy-1', label: 'db-host', hw_type: 'oracledb', subsystem: 'db', class: 'database' };

const EVERYTHING = [TAPE_GROUP, TAPE, VEEAM_MANAGER, VEEAM, LAN_TOP, LAN_UNDER, CLUSTER, HOST, NG_DB, CV_DEVICE, CV_LIBRARY, LEGACY_ROOT];

function withRepository(rows: Row[]) {
  mockFind.mockImplementation(async (options: { where: { item_id?: { value: string[] } } }) => {
    const ids = options.where.item_id?.value;
    return (ids ? rows.filter((row) => ids.includes(row.item_id)) : rows).map(entity);
  });
}

function architectureWith(roots: Row[]) {
  return { getRootItems: jest.fn(async () => roots.map((row) => ({ ...entity(row), parents: [] }))) };
}

describe('device-level objects', () => {
  beforeEach(() => {
    mockFind.mockReset();
    withRepository(EVERYTHING);
  });

  it('lists a device under a group or a manager once, and every getRootItems row', async () => {
    const architecture = architectureWith([LAN_TOP, LAN_UNDER, LEGACY_ROOT]);
    const rows = await deviceLevelItems(architecture as never);
    const ids = rows.map((row) => row.item_id).sort();
    expect(ids).toEqual(['cv-1', 'lan-1', 'lan-2', 'legacy-1', 'tape-1', 'vbr-1']);
    expect(new Set(ids).size).toBe(ids.length);
    // a device kept only by the legacy rule still names the device above it
    expect(rows.find((row) => row.item_id === 'lan-2').root_parent).toEqual(expect.objectContaining({ item_id: 'lan-1' }));
    expect(rows.find((row) => row.item_id === 'tape-1').root_parent).toBeUndefined();
  });

  it('leaves out kinds below a root and NG own database', async () => {
    const rows = await deviceLevelItems(architectureWith([]) as never);
    const ids = rows.map((row) => row.item_id);
    for (const hidden of ['esx-1', 'tsdb-1', 'lib-1', 'grp-1', 'mgr-1']) {
      expect(ids).not.toContain(hidden);
    }
  });

  it('narrows by class, platform and kind', async () => {
    const architecture = architectureWith([LAN_TOP, LAN_UNDER]);
    expect((await deviceLevelItems(architecture as never, { class: 'tape' })).map((row) => row.item_id)).toEqual(['tape-1']);
    expect((await deviceLevelItems(architecture as never, { class: 'backup', hw_type: 'veeambr' })).map((row) => row.item_id)).toEqual(['vbr-1']);
    expect((await deviceLevelItems(architecture as never, { class: 'lan' })).map((row) => row.item_id).sort()).toEqual(['lan-1', 'lan-2']);
    expect(await deviceLevelItems(architecture as never, { subsystem: 'cluster' })).toEqual([]);
  });

  it('asks the database for root kinds only, with the platform and class it was given', async () => {
    await deviceLevelItems(architectureWith([]) as never, { class: 'tape', hw_type: 'ibmts4500' });
    const where = mockFind.mock.calls[0][0].where;
    expect(where.subsystem.value).toEqual(expect.arrayContaining(['device', 'vcenter', 'odbfolder']));
    expect(where.hw_type).toBe('ibmts4500');
    expect(where.hw_type_entity).toEqual({ class: 'tape' });
  });

  it('the root rule is NG own isRootSubsystem', () => {
    expect(isDeviceLevel(entity(TAPE) as never)).toBe(true);
    expect(isDeviceLevel(entity(LAN_UNDER) as never)).toBe(false);
    expect(isDeviceLevel(entity(CLUSTER) as never)).toBe(false);
  });
});
