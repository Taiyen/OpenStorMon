const mockFind = jest.fn();
const mockDisplayFor = jest.fn();
jest.mock('../../../config/dataSource', () => ({ getDataSource: () => ({ getRepository: () => ({ find: (...args: unknown[]) => mockFind(...args) }) }) }));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: { for: (...args: unknown[]) => mockDisplayFor(...args) },
}));

import { pagesOfIds } from './object-pages-by-id';

type Keys = { item_id?: string; hw_type?: string; subsystem?: string };

beforeEach(() => {
  mockFind.mockReset();
  mockDisplayFor.mockReset();
  mockDisplayFor.mockImplementation(async () => ({
    displayOf: (keys: Keys) => ({ ui_path: keys.hw_type === 'vspg' ? `/storage/type/vspg/${keys.subsystem}?item_id=${keys.item_id}` : null }),
  }));
});

describe('pagesOfIds', () => {
  it('reads the keys of the named ids once and their pages once; an id NG keeps no object or page for maps to null', async () => {
    mockFind.mockResolvedValue([
      { item_id: 'dev-1', hw_type: 'vspg', subsystem: 'device' },
      { item_id: 'dev-2', hw_type: 'ibmts4500', subsystem: 'device' },
    ]);
    const pages = await pagesOfIds(['dev-1', 'dev-2', 'dev-1', 'gone', null, '']);

    expect([...pages.entries()]).toEqual([
      ['dev-1', '/storage/type/vspg/device?item_id=dev-1'],
      ['dev-2', null],
      ['gone', null],
    ]);
    expect(mockFind).toHaveBeenCalledTimes(1);
    expect(mockFind.mock.calls[0][0].where.item_id.value).toEqual(['dev-1', 'dev-2', 'gone']);
    expect(mockDisplayFor).toHaveBeenCalledTimes(1);
  });

  it('no id: nothing is read', async () => {
    expect((await pagesOfIds([null, undefined])).size).toBe(0);
    expect(mockFind).not.toHaveBeenCalled();
    expect(mockDisplayFor).not.toHaveBeenCalled();
  });
});
