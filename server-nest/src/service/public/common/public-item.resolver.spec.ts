jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name: string }) => mockRepositories[entity.name] }),
}));
jest.mock('../../../entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../../../entity/subsystem.entity', () => ({ Subsystem: class Subsystem {} }));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: { filterItems: jest.fn() } }));
jest.mock('../../metrics/Definitions', () => ({
  ObjectItemToArchItem: (rows: Record<string, unknown>[]) => rows.map((row) => ({ ...row })),
  addRootParent: (items: Record<string, unknown>[]) => items,
}));

// Display names and the UI page are read from their own tables; their spec is object-display.public.spec.ts.
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: { for: async () => ({ decorate: (row: object) => row, displayOf: () => ({}) }) },
}));
import { HttpStatus } from '@nestjs/common';
import { XormonException } from '../../../exception/xormon.exception';
import { ACLCheck } from '../../acl/ACLCheck';
import { PublicItemResolver } from './public-item.resolver';

const mockRepositories: Record<string, { find?: jest.Mock; findOneBy?: jest.Mock }> = {
  ObjectItem: { find: jest.fn() },
  HwType: { findOneBy: jest.fn() },
  Subsystem: { find: jest.fn(), findOneBy: jest.fn() },
};

const filterItems = ACLCheck.filterItems as jest.Mock;
const find = mockRepositories.ObjectItem.find as jest.Mock;
const CALLER = { user_id: 1, group_ids: [5] };
const HOST = { item_id: 'host-1', label: '10.22.111.17', hw_type: 'vmware', subsystem: 'esxi' };
const HIDDEN = { item_id: 'host-hidden', label: '10.22.111.17', hw_type: 'vmware', subsystem: 'esxi' };

async function statusOf(promise: Promise<unknown>): Promise<number> {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(XormonException);
  return (error as XormonException).getStatus();
}

describe('PublicItemResolver (ACL stubbed: everything but host-hidden is visible)', () => {
  const resolver = new PublicItemResolver();

  beforeEach(() => {
    find.mockReset();
    filterItems.mockReset();
    filterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids.filter((id) => id !== 'host-hidden'));
  });

  it('ids: all visible → items; any hidden or unknown id → 403 (one code)', async () => {
    find.mockResolvedValueOnce([HOST]);
    expect(await resolver.requireVisibleByIds(CALLER, ['host-1'])).toEqual([HOST]);
    expect(filterItems).toHaveBeenCalledWith([5], ['host-1']);

    find.mockResolvedValueOnce([HOST, HIDDEN]);
    expect(await statusOf(resolver.requireVisibleByIds(CALLER, ['host-1', 'host-hidden']))).toBe(HttpStatus.FORBIDDEN);

    find.mockResolvedValueOnce([HOST]);
    expect(await statusOf(resolver.requireVisibleByIds(CALLER, ['host-1', 'no-such-id']))).toBe(HttpStatus.FORBIDDEN);
  });

  it('names: decided over the visible set — a hidden match is 404, one visible is the item, two visible is 409', async () => {
    find.mockResolvedValueOnce([HIDDEN]);
    expect(await statusOf(resolver.resolveNames(CALLER, ['10.22.111.17']))).toBe(HttpStatus.NOT_FOUND);

    find.mockResolvedValueOnce([HOST, HIDDEN]);
    expect(await resolver.resolveNames(CALLER, ['10.22.111.17'])).toEqual([HOST]);

    find.mockResolvedValueOnce([HOST, { ...HOST, item_id: 'host-2', subsystem: 'vm' }]);
    expect(await statusOf(resolver.resolveNames(CALLER, ['10.22.111.17']))).toBe(HttpStatus.CONFLICT);
  });

  it('names: the query matches label or alias and carries the subject narrowing', async () => {
    find.mockResolvedValueOnce([HOST]);
    await resolver.resolveNames(CALLER, ['10.22.111.17'], { hw_type: 'vmware', subsystem: 'esxi' });
    const where = find.mock.calls[0][0].where;
    expect(where).toEqual([
      { hw_type: 'vmware', subsystem: 'esxi', label: '10.22.111.17' },
      { hw_type: 'vmware', subsystem: 'esxi', alias: '10.22.111.17' },
    ]);
  });

  it('subject: every item of the kind, hidden ones dropped, empty kind is []', async () => {
    find.mockResolvedValueOnce([HOST, HIDDEN]);
    expect(await resolver.itemsOfSubject(CALLER, { hw_type: 'vmware', subsystem: 'esxi' })).toEqual([HOST]);
    find.mockResolvedValueOnce([]);
    expect(await resolver.itemsOfSubject(CALLER, { hw_type: 'ovirt', subsystem: 'host' })).toEqual([]);
    expect(filterItems).toHaveBeenCalledTimes(1);
  });

  it('a name inside a resolved set is narrowed in the DB for both label and alias', async () => {
    find.mockResolvedValueOnce([HOST]);
    expect(await resolver.resolveNames(CALLER, ['10.22.111.17'], { subsystem: 'esxi' }, ['host-1'])).toEqual([HOST]);
    const where = find.mock.calls[0][0].where;
    expect(where.map(row => row.item_id.value)).toEqual([['host-1'], ['host-1']]);
    expect(where[0].label).toBe('10.22.111.17');
    expect(where[1].alias).toBe('10.22.111.17');
    expect(filterItems).toHaveBeenCalledWith([5], ['host-1']);
  });

  it('validateSubject: unknown hw_type / class mismatch / unknown subsystem are 400; known ones come back lower-cased', async () => {
    const hwTypes = mockRepositories.HwType.findOneBy as jest.Mock;
    const subsystems = mockRepositories.Subsystem.find as jest.Mock;
    hwTypes.mockImplementation(async (where: { hw_type?: string; class?: string }) =>
      where.hw_type === 'vmware' || where.class === 'virtualization' ? { hw_type: 'vmware', class: 'virtualization' } : null,
    );
    subsystems.mockImplementation(async ({where}) => (where.subsystem.objectLiteralParameters.subsystem === 'esxi' ? [{ subsystem: 'esxi' }] : []));

    expect(await resolver.validateSubject({ hw_type: 'VMware', subsystem: 'ESXi' })).toEqual({ hw_type: 'vmware', subsystem: 'esxi' });
    expect(await statusOf(resolver.validateSubject({ hw_type: 'nope' }))).toBe(HttpStatus.BAD_REQUEST);
    expect(await statusOf(resolver.validateSubject({ class: 'storage', hw_type: 'vmware' }))).toBe(HttpStatus.BAD_REQUEST);
    expect(await statusOf(resolver.validateSubject({ hw_type: 'vmware', subsystem: 'nope' }))).toBe(HttpStatus.BAD_REQUEST);
  });
});

describe('canonical subsystem names', () => {
  const resolver = new PublicItemResolver();
  const subsystems = mockRepositories.Subsystem.find as jest.Mock;
  beforeEach(() => {
    subsystems.mockReset();
    (mockRepositories.Subsystem.findOneBy as jest.Mock).mockResolvedValue(null);
    (mockRepositories.HwType.findOneBy as jest.Mock).mockResolvedValue({hw_type: 'demo', class: 'virtualization'});
    filterItems.mockImplementation(async (_groups: number[], ids: string[]) => ids);
    find.mockReset();
  });
  it.each(['mixedPool', 'MIXEDPOOL', 'mixedpool'])('resolves %s to its stored key and uses it to select objects', async (word) => {
    subsystems.mockResolvedValue([{hw_type: 'demo', subsystem: 'mixedPool'}]);
    const subject = await resolver.validateSubject({hw_type: 'demo', subsystem: word});
    expect(subject).toEqual({hw_type: 'demo', subsystem: 'mixedPool'});
    find.mockResolvedValue([{...HOST, hw_type: 'demo', subsystem: 'mixedPool'}]);
    expect(await resolver.itemsOfSubject(CALLER, subject)).toHaveLength(1);
    expect(find.mock.calls[0][0].where).toEqual({hw_type: 'demo', subsystem: 'mixedPool'});
    const criterion = subsystems.mock.calls[0][0].where;
    expect(criterion.hw_type).toBe('demo');
    expect(criterion.subsystem.getSql('kind')).toBe('LOWER(kind) = :subsystem');
    expect(criterion.subsystem.objectLiteralParameters).toEqual({subsystem: 'mixedpool'});
  });
  it('preserves class narrowing and rejects a kind absent from that class', async () => {
    subsystems.mockResolvedValue([]);
    expect(await statusOf(resolver.validateSubject({class: 'virtualization', subsystem: 'mixedPool'}))).toBe(400);
    expect(subsystems.mock.calls[0][0].where.hw_type_entity).toEqual({class: 'virtualization'});
  });
  it('rejects different canonical keys instead of arbitrarily picking one platform', async () => {
    subsystems.mockResolvedValue([{hw_type: 'one', subsystem: 'mixedPool'}, {hw_type: 'two', subsystem: 'mixedpool'}]);
    expect(await statusOf(resolver.validateSubject({subsystem: 'mixedpool'}))).toBe(400);
    subsystems.mockResolvedValue([{hw_type: 'one', subsystem: 'mixedPool'}, {hw_type: 'two', subsystem: 'mixedPool'}]);
    expect(await resolver.validateSubject({subsystem: 'MIXEDPOOL'})).toEqual({subsystem: 'mixedPool'});
  });
  it('matches underscore and percent literally, never as SQL pattern wildcards', async () => {
    subsystems.mockResolvedValue([]);
    expect(await statusOf(resolver.validateSubject({subsystem: 'mixed_%'}))).toBe(400);
    expect(subsystems.mock.calls[0][0].where.subsystem.objectLiteralParameters).toEqual({subsystem: 'mixed_%'});
  });
});
