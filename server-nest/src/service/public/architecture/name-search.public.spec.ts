// name_op in architecture/search: prefix/suffix/contains/eq on names, like ip_op for addresses; legacy behavior without it
jest.mock('../../architecture/architecture.service', () => ({ ArchitectureService: class {} }));
jest.mock('../../../interceptor/architecture.interceptor', () => ({ ArchitectureInterceptor: class { intercept() {} } }));
jest.mock('../../metrics/MetricsWrapper', () => ({ MetricsWrapper: {} }));
jest.mock('../../metrics/MetadataRegistry', () => ({ MetadataRegistry: {} }));
jest.mock('../ApiKey', () => ({ ApiKey: { getUserByRequest: async () => ({ groups: [{ group_id: 5 }] }) } }));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: { filterItems: async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'hidden') } }));
jest.mock('../../configuration/Item', () => ({ Item: { search: jest.fn() } }));
jest.mock('./items.public.service', () => ({ ItemsPublicService: class {} }));
jest.mock('./relations.public.service', () => ({ RelationsPublicService: class {} }));
jest.mock('../common/public-caller', () => ({ requirePublicCaller: jest.fn() }));
jest.mock('../../../config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('../../../entity/itemIp.entity', () => ({ ItemIp: class {} }));
jest.mock('./object-display.public', () => ({ PublicObjectDisplay: { for: async () => ({ decorate: (row: object) => row }) } }));

import { BadRequestException } from '@nestjs/common';
import { PUBLIC_NAME_OPS } from '@dto/architecture.dto';
import { ArchitecturePublicController } from './architecture.public.controller';
import { literalContains, matchesName, parseNameSearch } from './name-search';

/** Objects in the order the database returns them; the last one the caller may not see. */
const OBJECTS = [
  { item_id: 'id-1', label: 'ASIM' },
  { item_id: 'id-2', label: 'SIM - kubernetes' },
  { item_id: 'id-3', label: 'SIM-prod' },
  { item_id: 'id-4', label: 'sim' },
  { item_id: 'id-5', label: 'prod-SIM' },
  { item_id: 'hidden', label: 'SIM hidden' },
];

/** What the database's "contains" returns for a search: the objects whose name contains it (escapes removed). */
function rowsContaining(pattern: string | undefined) {
  const literal = (pattern ?? '').split('\\').join('');
  return OBJECTS
    .filter((object) => !pattern || object.label.toLowerCase().includes(literal.toLowerCase()))
    .map((object) => ({ ...object, hw_type: 'kubernetes', subsystem: 'container', hw_type_entity: { class: 'container' } }));
}

function setup() {
  const architecture = { getItems: jest.fn(async (attributes: { search?: string }) => rowsContaining(attributes.search)) };
  const relations = { fillParents: jest.fn() };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const controller = new ArchitecturePublicController(architecture as any, {} as any, relations as any);
  const search = (text: string | undefined, nameOp?: string) => controller.search(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    {} as any, 'container', 'kubernetes', undefined, undefined, text,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, false, false, undefined, undefined, undefined, undefined, nameOp);
  return { search, architecture };
}

describe('parsing name_op', () => {
  it('knows the four operations, in any case, and keeps the name', () => {
    expect([...PUBLIC_NAME_OPS]).toEqual(['eq', 'prefix', 'suffix', 'contains']);
    expect(parseNameSearch({ search: ' SIM ', name_op: 'PREFIX' })).toEqual({ op: 'prefix', value: 'SIM' });
    expect(parseNameSearch({ search: 'SIM', name_op: 'eq' })).toEqual({ op: 'eq', value: 'SIM' });
  });

  it('without name_op there is no name operation: the legacy search', () => {
    expect(parseNameSearch({ search: 'SIM' })).toBeUndefined();
  });

  it('refuses with 400 what it cannot run, never falling back to "contains"', () => {
    for (const input of [
      { search: 'SIM', name_op: 'startswith' },
      { search: 'SIM', name_op: 'regex' },
      { name_op: 'prefix' },
      { search: '   ', name_op: 'prefix' },
      { search: ['a', 'b'], name_op: 'prefix' },
      { search: 'SIM', name_op: ['prefix'] },
    ]) {
      expect(() => parseNameSearch(input)).toThrow(BadRequestException);
    }
  });
});

describe('matching names', () => {
  it('prefix, suffix, contains and eq, ignoring case', () => {
    expect(matchesName('SIM - kubernetes', { op: 'prefix', value: 'sim' })).toBe(true);
    expect(matchesName('ASIM', { op: 'prefix', value: 'SIM' })).toBe(false);
    expect(matchesName('prod-SIM', { op: 'suffix', value: 'sim' })).toBe(true);
    expect(matchesName('SIM-prod', { op: 'suffix', value: 'SIM' })).toBe(false);
    expect(matchesName('ASIM', { op: 'contains', value: 'sim' })).toBe(true);
    expect(matchesName('sim', { op: 'eq', value: 'SIM' })).toBe(true);
    expect(matchesName('SIM-prod', { op: 'eq', value: 'SIM' })).toBe(false);
    expect(matchesName(undefined, { op: 'contains', value: 'SIM' })).toBe(false);
  });

  it('the name is literal: LIKE wildcards are escaped for the database', () => {
    expect(literalContains('SIM_1')).toBe('SIM\\_1');
    expect(literalContains('50%')).toBe('50\\%');
    expect(literalContains('a\\b')).toBe('a\\\\b');
    expect(literalContains('SIM - kubernetes')).toBe('SIM - kubernetes');
  });
});

describe('architecture/search with name_op', () => {
  it('prefix finds the names that start with it, not the ones that only contain it, and says what it applied', async () => {
    const { search, architecture } = setup();

    const answer = await search('SIM', 'prefix');

    expect(architecture.getItems).toHaveBeenCalledWith(expect.objectContaining({ search: 'SIM', subsystem: 'container', hw_type: 'kubernetes' }));
    expect(answer.data.items.map((row) => row.label)).toEqual(['SIM - kubernetes', 'SIM-prod', 'sim']);
    expect(answer.data.metadata).toMatchObject({ total: 3, name_filter: { version: 1, op: 'prefix', value: 'SIM' } });
  });

  it('the caller\'s ACL still applies: a hidden object that starts with the name is not listed or counted', async () => {
    const { search } = setup();
    const answer = await search('SIM', 'prefix');
    expect(answer.data.items.map((row) => row.item_id)).not.toContain('hidden');
    expect(answer.data.metadata.total).toBe(3);
  });

  it('eq and suffix', async () => {
    const { search } = setup();
    expect((await search('sim', 'eq')).data.items.map((row) => row.label)).toEqual(['sim']);
    expect((await search('SIM', 'suffix')).data.items.map((row) => row.label)).toEqual(['ASIM', 'sim', 'prod-SIM']);
  });

  it('an empty match is an answer with its operation, not an error', async () => {
    const { search } = setup();
    const answer = await search('nothing-like-this', 'prefix');
    expect(answer.data.items).toEqual([]);
    expect(answer.data.metadata).toMatchObject({ total: 0, name_filter: { version: 1, op: 'prefix', value: 'nothing-like-this' } });
  });

  it('the database gets the name literally: a wildcard in the name is escaped', async () => {
    const { search, architecture } = setup();
    await search('SIM_1', 'prefix');
    expect(architecture.getItems).toHaveBeenCalledWith(expect.objectContaining({ search: 'SIM\\_1' }));
  });

  it('counterexample: without name_op the search is the legacy "contains", with the same request and metadata as before', async () => {
    const { search, architecture } = setup();

    const answer = await search('SIM');

    expect(architecture.getItems).toHaveBeenCalledWith(expect.objectContaining({ search: 'SIM' }));
    expect(answer.data.items.map((row) => row.label)).toEqual(['ASIM', 'SIM - kubernetes', 'SIM-prod', 'sim', 'prod-SIM']);
    expect(answer.data.metadata).toEqual({ start: 0, end: 49, max: 4, page: 0 });
  });

  it('an unknown operation is a 400, and nothing is searched', async () => {
    const { search, architecture } = setup();
    await expect(search('SIM', 'starts')).rejects.toThrow(BadRequestException);
    expect(architecture.getItems).not.toHaveBeenCalled();
  });
});
