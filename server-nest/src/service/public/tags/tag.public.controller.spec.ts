jest.mock('../../tag/TagWrapper', () => ({
  TagWrapper: { tagSearch: jest.fn() },
}));
jest.mock('../../tag/tag.service', () => ({ TagService: class {} }));
// unused by search, but the controller touches the db/licence at load time so these need mocking
jest.mock('../ApiKey', () => ({ ApiKey: {} }));
jest.mock('../../../config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: class {} }));
jest.mock('../../configuration/Audit', () => ({ Audit: {} }));
jest.mock('../../metrics/MetricsWrapper', () => ({ MetricsWrapper: {} }));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class {} }));
jest.mock('../../../entity/auditEvent.entity', () => ({ AuditEvent: class {}, auditEventId: jest.fn() }));

// display/UI-path logic is covered separately in object-display.public.spec.ts
jest.mock('../architecture/object-display.public', () => ({
  PublicObjectDisplay: { for: async () => ({ decorate: (row: object) => row, displayOf: () => ({}) }) },
}));
import { HttpStatus } from '@nestjs/common';
import { TagWrapper } from '../../tag/TagWrapper';
import { TagPublicController } from './tag.public.controller';

const tagSearch = TagWrapper.tagSearch as jest.Mock;

function item(overrides: Record<string, unknown> = {}) {
  return {
    item_id: 'i-1',
    label: 'hvehost7',
    hw_type: 'morpheus',
    hw_type_entity: { hw_type: 'morpheus', label: 'HPE Morpheus VME', class: 'virtualization' },
    subsystem: 'host',
    createdAt: '2026-07-21T08:45:06.486Z',
    updatedAt: '2026-09-23T13:41:05.928Z',
    ...overrides,
  };
}

describe('GET /tags/search-items — fields for existing clients stay, the platform key is added', () => {
  const controller = new TagPublicController({} as never);

  beforeEach(() => tagSearch.mockReset());

  it('keeps every field it returned before, with the same values', async () => {
    tagSearch.mockResolvedValue([item()]);
    const answer = await controller.searchItems('LukasMorphs', undefined);
    expect(answer.statusCode).toBe(HttpStatus.OK);
    expect(answer.data[0]).toMatchObject({
      item_id: 'i-1',
      label: 'hvehost7',
      hw_type: 'HPE Morpheus VME',
      subsystem: 'host',
      created_at: '2026-07-21T08:45:06.486Z',
      updated_at: '2026-09-23T13:41:05.928Z',
    });
  });

  it('adds the platform key and its class beside the display name', async () => {
    tagSearch.mockResolvedValue([item()]);
    const answer = await controller.searchItems('LukasMorphs', undefined);
    expect(answer.data[0].hw_type_key).toBe('morpheus');
    expect(answer.data[0].class).toBe('virtualization');
  });

  it('asks the tag search the same way as before (a tag alone, or a category with its value)', async () => {
    tagSearch.mockResolvedValue([]);
    await controller.searchItems('LukasMorphs', undefined);
    expect(tagSearch).toHaveBeenLastCalledWith('LukasMorphs', 'self');
    await controller.searchItems('prod', 'env');
    expect(tagSearch).toHaveBeenLastCalledWith('env', 'prod');
  });
});
