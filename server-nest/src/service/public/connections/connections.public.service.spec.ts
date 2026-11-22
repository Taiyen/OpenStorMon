jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name: string }) => mockRepositories[entity.name] }),
}));
jest.mock('../../../entity/class.entity', () => ({ Class: class Class {} }));
jest.mock('../../../entity/healthStatusHistory.entity', () => ({ HealthStatusHistory: class HealthStatusHistory {} }));
jest.mock('../../../entity/hostcfg.entity', () => ({ HostCfg: class HostCfg {} }));
jest.mock('../../../entity/hostcfgRelation.entity', () => ({ HostcfgRelation: class HostcfgRelation {} }));
jest.mock('../../health_status/healthStatus.service', () => ({ HealthStatusService: class HealthStatusService {} }));
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: {
    filterItems: (...args: unknown[]) => mockFilterItems(...args),
    getHwTypeStatus: (...args: unknown[]) => mockHwTypeStatus(...args),
  },
}));
jest.mock('../../metrics/Definitions', () => ({
  isRootSubsystem: (hwType: string, subsystem: string) => subsystem === 'device' || (hwType === 'vmware' && subsystem === 'vcenter'),
}));
jest.mock('@xormon/service/configuration/Crypto', () => ({
  Crypto: { decrypt: (text: string) => mockDecrypt(text) },
}));
jest.mock('@xormon/service/configuration/Item', () => ({ Item: class Item {} }));
jest.mock('@xormon/service/microservices/Microservice', () => ({ Microservice: class Microservice {} }));
jest.mock('../../../subscriber/CustomHostcfgCheck', () => ({ CustomHostcfgCheck: class CustomHostcfgCheck {} }));

import { ITEM_STATUS } from '@const/aclResponse.constants';
import { HostCfgSubscriber } from '../../../subscriber/hostcfg.subscriber';
import { ObjectItemsSubscriber } from '../../../subscriber/objectItems.subscriber';
import { ConnectionsPublicService } from './connections.public.service';

const mockFilterItems = jest.fn();
const mockHwTypeStatus = jest.fn();
const mockDecrypt = jest.fn(async (sealed: string) => Buffer.from(sealed, 'base64').toString());
const mockRepositories: Record<string, { find: jest.Mock }> = {};
const sealed = (plain: string) => Buffer.from(plain).toString('base64');

const ADMIN = { user_id: 1, group_ids: [1] };
const USER = { user_id: 7, group_ids: [5] };

// each connection's configuration as NG stores it, its secrets sealed
const MORPHEUS = {
  hostcfg_id: 'hc-morph', label: 'Morphverze3', hw_type: 'morpheus', disabled: false,
  data_updated_at: null, status: null,
  hw_type_entity: { hw_type: 'morpheus', class: 'virtualization', label: 'HPE Morpheus VME' },
  data: { password: sealed('secret'), host: '10.0.0.1', username: 'morph-admin' },
};
const TSM = {
  hostcfg_id: 'hc-tsm', label: 'Tsmko', hw_type: 'ibmtsm', disabled: true,
  data_updated_at: new Date('2026-09-20T08:00:00Z'), status: null,
  hw_type_entity: { hw_type: 'ibmtsm', class: 'backup', label: 'IBM Spectrum Protect' },
  data: { dsmadmcPassword: sealed('tsm-pass'), server: 'tsm01.lab.local', ssh: { sshPassword: sealed('ssh-pass'), sshUser: 'tsmadm' } },
};
const VCENTER = {
  hostcfg_id: 'hc-vc', label: 'vc-prod', hw_type: 'vmware', disabled: false,
  data_updated_at: new Date('2026-09-29T07:00:00Z'),
  status: { hostcfg_id: 'hc-vc', connection: true, data: true, lastData: new Date(), updatedAt: new Date() },
  hw_type_entity: { hw_type: 'vmware', class: 'virtualization', label: 'VMware' },
  data: {},
};
const PLAIN_SECRETS = ['secret', 'tsm-pass', 'ssh-pass'];
const RELATIONS = [
  { hostcfg_id: 'hc-vc', item_id: 'vc-1', _item: { item_id: 'vc-1', label: 'vcenter-01', alias: null, hw_type: 'vmware', subsystem: 'vcenter' } },
  { hostcfg_id: 'hc-vc', item_id: 'vm-1', _item: { item_id: 'vm-1', label: 'app-01', alias: null, hw_type: 'vmware', subsystem: 'vm' } },
  { hostcfg_id: 'hc-vc', item_id: 'gone', _item: null },
];
// a connection holding several root objects, one of them renamed in NG
const SEVERAL_ROOTS = [
  ...RELATIONS,
  { hostcfg_id: 'hc-vc', item_id: 'vc-2', _item: { item_id: 'vc-2', label: 'vcenter-02', alias: 'Prague DR', hw_type: 'vmware', subsystem: 'vcenter' } },
  { hostcfg_id: 'hc-vc', item_id: 'vc-3', _item: { item_id: 'vc-3', label: 'vcenter-10', alias: null, hw_type: 'vmware', subsystem: 'vcenter' } },
];
const PROBLEMS = [
  { item_id: 'hc-morph', type: 'connection', status: 'error', reason: 'TCP connection to 10.22.111.89:443 failed', createdAt: new Date('2026-09-24T19:46:05Z') },
];

// a stored row as the database hands it back: only the selected columns and relations
function selected(row: Record<string, unknown>, select: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, wanted] of Object.entries(select)) {
    const value = row[key];
    out[key] = wanted === true || value === null || value === undefined ? value : selected(value as Record<string, unknown>, wanted as Record<string, unknown>);
  }
  return out;
}

// a find as TypeORM runs it: the selected columns, then NG's own load subscribers over every row and related item
function withData(hostcfgs = [MORPHEUS, TSM, VCENTER], relations = RELATIONS) {
  const subscriber = new HostCfgSubscriber();
  const itemSubscriber = new ObjectItemsSubscriber();
  mockRepositories.HostCfg = {
    find: jest.fn(async (options: { select: Record<string, unknown> }) => Promise.all(hostcfgs.map(async (one) => {
      const entity = selected(structuredClone(one), options.select);
      await subscriber.afterLoad(entity);
      return entity;
    }))),
  };
  mockRepositories.HostcfgRelation = {
    find: jest.fn(async (options: { select: Record<string, unknown>; where: { hostcfg_id: { value: string[] } } }) =>
      relations.filter((one) => options.where.hostcfg_id.value.includes(one.hostcfg_id)).map((one) => {
        const relation = selected(structuredClone(one), options.select);
        if (relation._item) {
          itemSubscriber.afterLoad(relation._item as never);
        }
        return relation;
      })),
  };
  mockRepositories.HealthStatusHistory = {
    find: jest.fn(async (options: { where: { item_id: { value: string[] } } }) =>
      PROBLEMS.filter((one) => options.where.item_id.value.includes(one.item_id))),
  };
  mockRepositories.Class = { find: jest.fn(async () => [{ _class: 'virtualization', label: 'Server' }, { _class: 'backup', label: 'Backup' }]) };
}

function service() {
  const health = { getStatus: jest.fn((_hostcfg: unknown, type: string) => ({ status: type === 'data' ? 'ok' : 'error' })) };
  return { connections: new ConnectionsPublicService(health as never), health };
}

describe('public connections', () => {
  beforeEach(() => {
    mockFilterItems.mockReset();
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    mockHwTypeStatus.mockReset();
    mockHwTypeStatus.mockResolvedValue(ITEM_STATUS.granted);
    withData();
  });

  it('reads the configuration only for NG own load step and never answers it', async () => {
    const rows = await service().connections.list(ADMIN, {});
    const select = mockRepositories.HostCfg.find.mock.calls[0][0].select;
    expect(select).toHaveProperty('data', true);
    for (const row of rows) {
      expect(JSON.stringify(row)).not.toContain('secret');
      expect(row).not.toHaveProperty('data');
      expect(row).not.toHaveProperty('config');
    }
  });

  it('the list reads through NG own load step, which fails on a row read without its configuration', async () => {
    await expect(new HostCfgSubscriber().afterLoad({ hostcfg_id: 'hc-morph', label: 'Morphverze3' }))
      .rejects.toThrow('Cannot convert undefined or null to object');

    await expect(service().connections.list(ADMIN, {})).resolves.toHaveLength(3);
    await expect(service().connections.list(USER, {})).resolves.toHaveLength(3);
    // the subscriber really opened the secrets, so these rows were built over live credentials
    expect(mockDecrypt).toHaveBeenCalledWith(sealed('secret'));
    expect(mockDecrypt).toHaveBeenCalledWith(sealed('ssh-pass'));
  });

  it('no answer row carries the configuration, its keys or its values, for any caller', async () => {
    const stored = [MORPHEUS, TSM, VCENTER];
    const keys = new Set<string>();
    const values = new Set<string>(PLAIN_SECRETS);
    const walk = (value: unknown) => {
      if (value && typeof value === 'object') {
        for (const [key, inner] of Object.entries(value)) {
          keys.add(key);
          walk(inner);
        }
      } else if (typeof value === 'string') {
        values.add(value);
      }
    };
    stored.forEach((one) => walk(one.data));

    const answered = [
      ...await service().connections.list(ADMIN, {}),
      ...await service().connections.list(USER, {}),
      ...await service().connections.list(ADMIN, { name: 'Tsmko' }),
    ];
    expect(answered.length).toBeGreaterThan(0);
    const seen = (value: unknown) => {
      if (value && typeof value === 'object') {
        for (const [key, inner] of Object.entries(value)) {
          expect(keys.has(key) ? key : null).toBeNull();
          seen(inner);
        }
      } else if (typeof value === 'string') {
        expect(values.has(value) ? value : null).toBeNull();
      }
    };
    answered.forEach(seen);
    for (const secret of [...values].filter((one) => one.length > 3)) {
      expect(JSON.stringify(answered)).not.toContain(secret);
    }
  });

  it('the opened configuration is dropped before NG own state reading sees the connection', async () => {
    const { connections, health } = service();
    await connections.list(ADMIN, {});
    expect(health.getStatus).toHaveBeenCalled();
    for (const [entity] of health.getStatus.mock.calls) {
      expect(entity).not.toHaveProperty('data');
    }
  });

  it('the admin group sees every connection, with its platform, class and objects', async () => {
    const rows = await service().connections.list(ADMIN, {});
    expect(rows.map((row) => row.name)).toEqual(['Morphverze3', 'Tsmko', 'vc-prod']);
    expect(mockFilterItems).not.toHaveBeenCalled();
    const [morph, tsm, vc] = rows;
    expect(morph).toEqual(expect.objectContaining({
      connection_id: 'hc-morph', platform: 'morpheus', platform_label: 'HPE Morpheus VME', class: 'virtualization',
      class_label: 'Server', enabled: true, last_data_at: null, status: null, objects: { count: 0, devices: [] },
    }));
    expect(tsm).toEqual(expect.objectContaining({ enabled: false, last_data_at: '2026-09-20T08:00:00.000Z' }));
    // an item deleted since is no object; only root kinds are listed as devices
    expect(vc.objects).toEqual({ count: 2, devices: [{ item_id: 'vc-1', label: 'vcenter-01' }] });
  });

  it('a connection with several root objects lists them all, each under the name NG shows', async () => {
    withData([MORPHEUS, TSM, VCENTER], SEVERAL_ROOTS);
    const rows = await service().connections.list(ADMIN, {});
    expect(rows.map((row) => row.name)).toEqual(['Morphverze3', 'Tsmko', 'vc-prod']);
    expect(rows[2].objects).toEqual({
      count: 4,
      devices: [
        { item_id: 'vc-2', label: 'Prague DR' },
        { item_id: 'vc-1', label: 'vcenter-01' },
        { item_id: 'vc-3', label: 'vcenter-10' },
      ],
    });

    withData([VCENTER], SEVERAL_ROOTS);
    const [narrowed] = await service().connections.list(ADMIN, { class: 'virtualization' });
    expect(narrowed.objects.devices.map((device) => device.label)).toEqual(['Prague DR', 'vcenter-01', 'vcenter-10']);

    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'vc-1'));
    const [seenByUser] = await service().connections.list(USER, {});
    expect(seenByUser.objects).toEqual({ count: 3, devices: [{ item_id: 'vc-2', label: 'Prague DR' }, { item_id: 'vc-3', label: 'vcenter-10' }] });
  });

  it('a user sees a connection through an object it may see, or through its platform when it has none', async () => {
    mockFilterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids.filter((id) => id === 'vm-1'));
    mockHwTypeStatus.mockImplementation(async (_groups: number[], hwType: string) => hwType === 'morpheus' ? ITEM_STATUS.granted : ITEM_STATUS.denied);
    const rows = await service().connections.list(USER, {});
    expect(rows.map((row) => row.name)).toEqual(['Morphverze3', 'vc-prod']);
    expect(rows[1].objects).toEqual({ count: 1, devices: [] });

    mockFilterItems.mockResolvedValue([]);
    mockHwTypeStatus.mockResolvedValue(ITEM_STATUS.granted);
    // objects exist but none is visible: the platform grant does not open it
    expect((await service().connections.list(USER, {})).map((row) => row.name)).toEqual(['Morphverze3', 'Tsmko']);
  });

  it('an open problem NG recorded on the connection is said with its reason and since when', async () => {
    const [morph] = await service().connections.list(ADMIN, { name: 'Morphverze3' });
    expect(morph.open_problems).toEqual([{
      type: 'connection', status: 'error', reason: 'TCP connection to 10.22.111.89:443 failed', since: '2026-09-24T19:46:05.000Z',
    }]);
    const where = mockRepositories.HealthStatusHistory.find.mock.calls[0][0].where;
    expect(where.silent).toBe(false);
    expect(where.endedAt).toBeDefined();
  });

  it('the state is NG own reading, and null when NG recorded none', async () => {
    const { connections, health } = service();
    const rows = await connections.list(ADMIN, {});
    expect(rows.find((row) => row.name === 'vc-prod').status).toEqual({ data: 'ok', connection: 'error' });
    expect(rows.find((row) => row.name === 'Tsmko').status).toBeNull();
    expect(health.getStatus).toHaveBeenCalledTimes(2);
  });

  it('a name matches whole by default, case aside and literally', async () => {
    const { connections } = service();
    expect((await connections.list(ADMIN, { name: 'morphverze3' })).map((row) => row.name)).toEqual(['Morphverze3']);
    expect((await connections.list(ADMIN, { name: 'TSMKO' })).map((row) => row.name)).toEqual(['Tsmko']);
    expect(await connections.list(ADMIN, { name: 'Morph' })).toEqual([]);
    expect(await connections.list(ADMIN, { name: 'Morph%' , name_op: 'contains' })).toEqual([]);
    expect((await connections.list(ADMIN, { name: 'verze', name_op: 'contains' })).map((row) => row.name)).toEqual(['Morphverze3']);
  });

  it('the class and platform narrow the read', async () => {
    await service().connections.list(ADMIN, { class: 'Backup', hw_type: 'IBMTSM' });
    expect(mockRepositories.HostCfg.find.mock.calls[0][0].where).toEqual({ hw_type: 'ibmtsm', hw_type_entity: { class: 'backup' } });
  });
});
