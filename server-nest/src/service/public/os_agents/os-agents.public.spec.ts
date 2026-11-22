const mockRepositories: Record<string, { find: jest.Mock }> = {};
const mockVisible = { ids: null as Set<string> | null, calls: [] as { groups: number[]; ids: string[] }[] };
const mockApiKeyUser = { value: { user_id: 7, groups: [{ group_id: 3 }, { group_id: 5 }] } as unknown };

jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name?: string }) => mockRepositories[entity?.name ?? ''] }),
}));
jest.mock('../../../entity/class.entity', () => ({ Class: class Class {} }));
jest.mock('../../../entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('../../../entity/subsystem.entity', () => ({ Subsystem: class Subsystem {} }));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../../configuration/configuration.service', () => ({ ConfigurationService: class ConfigurationService {} }));
jest.mock('../../configuration/configuration.module', () => ({ ConfigurationModule: class ConfigurationModule {} }));
jest.mock('../ApiKey', () => ({ ApiKey: { getUserByRequest: async () => mockApiKeyUser.value } }));
jest.mock('../../acl/ACLCheck', () => ({
  ACLCheck: {
    filterItems: async (groups: number[], ids: string[]) => {
      mockVisible.calls.push({ groups, ids });
      return mockVisible.ids ? ids.filter((id) => mockVisible.ids.has(id)) : ids;
    },
  },
}));

import 'reflect-metadata';
import { RequestMethod, UnauthorizedException } from '@nestjs/common';
import { MODULE_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Request } from 'express';
import { AgentStatus } from '@dto/osAgent.dto';
import { ConfigurationModule } from '../../configuration/configuration.module';
import { PublicObjectDisplay } from '../architecture/object-display.public';
import { OsAgentsPublicController } from './os-agents.public.controller';
import { OsAgentsPublicModule } from './os-agents.public.module';
import { OsAgentsPublicService } from './os-agents.public.service';

const REQUEST = { headers: { apikey: 'k' } } as unknown as Request;

const CLASSES = [
  { _class: 'virtualization', label: 'Server' },
];
const HW_TYPES = [
  { hw_type: 'linux', label: 'OS Agent', class: 'virtualization' },
  { hw_type: 'as400', label: 'OS Agent (IBM i)', class: 'virtualization' },
  { hw_type: 'windows', label: 'Windows / Hyper-V', class: 'virtualization' },
  { hw_type: 'solaris', label: 'Solaris', class: 'virtualization' },
  { hw_type: 'power', label: 'IBM Power', class: 'virtualization' },
];
const SUBSYSTEMS = [
  { hw_type: 'linux', subsystem: 'server', label: 'Server' },
  { hw_type: 'as400', subsystem: 'server', label: 'Server' },
  { hw_type: 'windows', subsystem: 'server', label: 'Server' },
  { hw_type: 'solaris', subsystem: 'osagent', label: 'OS Agent' },
  { hw_type: 'solaris', subsystem: 'cdom', label: 'CDOM' },
  { hw_type: 'power', subsystem: 'vm', label: 'LPAR' },
];

// a small copy of what NG's OS Agent list answered on .40, in its order
const OBJECTS = [
  { item_id: 'sol_AK00252588_ldom03', label: 'app-ldom03 (OS)', hw_type: 'solaris', subsystem: 'osagent' },
  { item_id: 'as400_S21A8B', label: 'IBMI-PROD', hw_type: 'as400', subsystem: 'server' },
  { item_id: 'lx_ci_001', label: 'jenkins-ci.corp.local', hw_type: 'linux', subsystem: 'server' },
  { item_id: 'power_lpar_aix71', label: 'aix71-db', hw_type: 'linux', subsystem: 'server' },
  { item_id: 'sol_AK00252588_cdom', label: 'sol-cdom01', hw_type: 'solaris', subsystem: 'cdom' },
  { item_id: 'win_hv01', label: 'WIN-HV01', hw_type: 'windows', subsystem: 'server' },
  { item_id: 'pw_vm_aix71', label: 'aix71-db', hw_type: 'power', subsystem: 'vm' },
  { item_id: 'lx_not_an_agent', label: 'not-listed-by-ng', hw_type: 'linux', subsystem: 'server' },
];

function statusRow(item_id: string, server: string, agent_type: string, page: string, extra: Partial<AgentStatus> = {}): AgentStatus {
  return {
    server, agent_type, version: 'xormon-agent 4.7.2', timestamp: 1790754660, ip_address: '10.50.10.14',
    url: `/api/menu/v1/page/${page}`, uuid: item_id, ...extra,
  };
}

const NG_LIST: AgentStatus[] = [
  statusRow('sol_AK00252588_ldom03', 'app-ldom03 (OS)', 'Solaris (LDOM)', 'solaris/standalone?item_id=sol_AK00252588_ldom03', { version: 'xormon-agent 4.7.0-sol' }),
  statusRow('as400_S21A8B', 'IBMI-PROD', 'IBM i', 'as400/server?item_id=as400_S21A8B', { timestamp: null, ip_address: ' ' }),
  statusRow('lx_ci_001', 'jenkins-ci.corp.local', '', 'linux/server?item_id=lx_ci_001', { version: ' ' }),
  statusRow('power_lpar_aix71', 'aix71-db', 'IBM Power', 'power/vm?item_id=pw_vm_aix71'),
  statusRow('sol_AK00252588_cdom', 'sol-cdom01', 'Solaris (CDOM)', 'solaris/cdom?item_id=sol_AK00252588_cdom'),
  statusRow('win_hv01', 'WIN-HV01', 'Windows / Hyper-V', 'windows/server?item_id=win_hv01'),
];

function objectsById(ids: string[]) {
  return OBJECTS.filter((row) => ids.includes(row.item_id)).map((row) => ({ ...row, hw_type_entity: { class: 'virtualization' } }));
}

let getOSAgentStatus: jest.Mock;

beforeEach(() => {
  mockVisible.ids = null;
  mockVisible.calls = [];
  mockApiKeyUser.value = { user_id: 7, groups: [{ group_id: 3 }, { group_id: 5 }] };
  mockRepositories.Class = { find: jest.fn(async () => CLASSES) };
  mockRepositories.HwType = { find: jest.fn(async () => HW_TYPES) };
  mockRepositories.Subsystem = { find: jest.fn(async () => SUBSYSTEMS) };
  mockRepositories.ObjectItem = { find: jest.fn(async (options: { where: { item_id: { value: string[] } } }) => objectsById(options.where.item_id.value)) };
  getOSAgentStatus = jest.fn(async () => NG_LIST);
});

function controller() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new OsAgentsPublicController(new OsAgentsPublicService({ getOSAgentStatus } as any));
}

async function displayOf(row: { item_id: string; hw_type: string; subsystem: string }) {
  return (await PublicObjectDisplay.for([row])).displayOf(row);
}

describe('GET api/public/v1/architecture/os_agents', () => {
  it('answers the objects NG\'s OS Agent list names, in its order, and reads that list from NG itself', async () => {
    const answer = await controller().list(REQUEST);

    expect(getOSAgentStatus).toHaveBeenCalledTimes(1);
    expect(getOSAgentStatus).toHaveBeenCalledWith(REQUEST, 'all');
    expect(answer.statusCode).toBe(200);
    expect(answer.data.items.map((row) => row.item_id)).toEqual(NG_LIST.map((row) => row.uuid));
    expect(answer.data.items.map((row) => row.item_id)).not.toContain('lx_not_an_agent');
    expect(answer.data.count).toBe(6);
  });

  it('each row carries the object\'s own kind and label, NG\'s agent columns, and the display fields of every public row', async () => {
    const rows = (await controller().list(REQUEST)).data.items;
    const solaris = rows.find((row) => row.item_id === 'sol_AK00252588_ldom03');

    expect(solaris).toEqual({
      item_id: 'sol_AK00252588_ldom03', label: 'app-ldom03 (OS)', class: 'virtualization', hw_type: 'solaris', subsystem: 'osagent',
      ...(await displayOf({ item_id: 'sol_AK00252588_ldom03', hw_type: 'solaris', subsystem: 'osagent' })),
      agent_type: 'Solaris (LDOM)', agent_version: 'xormon-agent 4.7.0-sol', last_data: '2026-09-30T07:51:00.000Z', ip_address: '10.50.10.14',
      mapped_to: null,
    });
    expect(solaris.subsystem_label).toBe('OS Agent');
    expect(solaris.ui_path).toBe('/virtualization/solaris/standalone?item_id=sol_AK00252588_ldom03');
    expect(rows.find((row) => row.item_id === 'win_hv01')).toMatchObject({ hw_type: 'windows', subsystem: 'server', hw_type_label: 'Windows / Hyper-V' });
    expect(rows.find((row) => row.item_id === 'sol_AK00252588_cdom')).toMatchObject({ hw_type: 'solaris', subsystem: 'cdom', agent_type: 'Solaris (CDOM)' });
    for (const row of rows) {
      expect(row).not.toHaveProperty('url');
      expect(row).not.toHaveProperty('uuid');
    }
  });

  it('blanks NG writes for a missing value come back null, never a space or a made-up word', async () => {
    const rows = (await controller().list(REQUEST)).data.items;

    expect(rows.find((row) => row.item_id === 'lx_ci_001')).toMatchObject({ agent_type: null, agent_version: null });
    expect(rows.find((row) => row.item_id === 'as400_S21A8B')).toMatchObject({ last_data: null, ip_address: null, agent_type: 'IBM i' });
  });

  it('an agent NG\'s page links to the object it runs on names that object in mapped_to', async () => {
    const rows = (await controller().list(REQUEST)).data.items;
    const aix = rows.find((row) => row.item_id === 'power_lpar_aix71');

    expect(aix).toMatchObject({ hw_type: 'linux', subsystem: 'server', agent_type: 'IBM Power' });
    expect(aix.mapped_to).toEqual({
      item_id: 'pw_vm_aix71', label: 'aix71-db', class: 'virtualization', hw_type: 'power', subsystem: 'vm',
      ...(await displayOf({ item_id: 'pw_vm_aix71', hw_type: 'power', subsystem: 'vm' })),
    });
    expect(rows.filter((row) => row.mapped_to).map((row) => row.item_id)).toEqual(['power_lpar_aix71']);
    expect(aix.ui_path).toBe('/virtualization/linux/server?item_id=power_lpar_aix71');
    expect(aix.mapped_to.ui_path).toBe('/virtualization/power/vm?item_id=pw_vm_aix71');
  });

  it('the ACL of the caller\'s groups hides objects, and the count is the rows it shows', async () => {
    mockVisible.ids = new Set(['sol_AK00252588_ldom03', 'win_hv01', 'power_lpar_aix71']);
    const answer = await controller().list(REQUEST);

    expect(answer.data.items.map((row) => row.item_id)).toEqual(['sol_AK00252588_ldom03', 'power_lpar_aix71', 'win_hv01']);
    expect(answer.data.count).toBe(answer.data.items.length);
    expect(mockVisible.calls.every((call) => call.groups.join() === '3,5')).toBe(true);
    const asked = new Set(mockVisible.calls.flatMap((call) => call.ids));
    expect(NG_LIST.every((row) => asked.has(row.uuid))).toBe(true);
    // the object an agent runs on is read only when the ACL shows it too
    expect(answer.data.items.find((row) => row.item_id === 'power_lpar_aix71').mapped_to).toBeNull();
  });

  it('a hidden agent stays hidden even when the object it runs on is visible', async () => {
    mockVisible.ids = new Set(['pw_vm_aix71', 'win_hv01']);
    const answer = await controller().list(REQUEST);

    expect(answer.data.items.map((row) => row.item_id)).toEqual(['win_hv01']);
    expect(answer.data.count).toBe(1);
    expect(JSON.stringify(answer.data)).not.toContain('aix71');
  });

  it('a caller the ACL shows nothing gets an empty list with count 0 and no object is read', async () => {
    mockVisible.ids = new Set();
    const answer = await controller().list(REQUEST);

    expect(answer.data).toEqual({ count: 0, items: [] });
    expect(mockRepositories.ObjectItem.find).not.toHaveBeenCalled();
  });

  it('an object NG lists but no longer keeps is left out and not counted', async () => {
    getOSAgentStatus.mockResolvedValue([...NG_LIST, statusRow('linux_gone', 'gone-host', 'Linux', 'linux/server?item_id=linux_gone')]);
    const answer = await controller().list(REQUEST);

    expect(answer.data.items.map((row) => row.item_id)).not.toContain('linux_gone');
    expect(answer.data.count).toBe(6);
  });

  it('an unauthenticated call is refused before NG\'s list is read', async () => {
    mockApiKeyUser.value = undefined;

    await expect(controller().list(REQUEST)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(getOSAgentStatus).not.toHaveBeenCalled();
  });

  it('is a GET at api/public/v1/architecture/os_agents, served by a module that brings NG\'s configuration service', () => {
    expect(Reflect.getMetadata(PATH_METADATA, OsAgentsPublicController)).toBe('api/public/v1/architecture');
    const handler = OsAgentsPublicController.prototype.list;
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('os_agents');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
    expect(Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, OsAgentsPublicModule)).toEqual([OsAgentsPublicController]);
    expect(Reflect.getMetadata(MODULE_METADATA.PROVIDERS, OsAgentsPublicModule)).toEqual([OsAgentsPublicService]);
    expect(Reflect.getMetadata(MODULE_METADATA.IMPORTS, OsAgentsPublicModule)).toEqual([ConfigurationModule]);
  });
});
