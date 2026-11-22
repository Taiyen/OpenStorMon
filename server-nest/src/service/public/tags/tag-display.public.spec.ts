const mockRepositories: Record<string, { find: jest.Mock }> = {};
jest.mock('../../tag/TagWrapper', () => ({ TagWrapper: { tagSearch: jest.fn() } }));
jest.mock('../../tag/tag.service', () => ({ TagService: class {} }));
jest.mock('../ApiKey', () => ({ ApiKey: {} }));
jest.mock('../../../config/dataSource', () => ({
  getDataSource: () => ({ getRepository: (entity: { name?: string }) => mockRepositories[entity?.name ?? ''] }),
}));
jest.mock('../../acl/ACLCheck', () => ({ ACLCheck: class {} }));
jest.mock('../../configuration/Audit', () => ({ Audit: {} }));
jest.mock('../../metrics/MetricsWrapper', () => ({ MetricsWrapper: {} }));
jest.mock('../../../entity/objectItem.entity', () => ({ ObjectItem: class {} }));
jest.mock('../../../entity/auditEvent.entity', () => ({ AuditEvent: class {}, auditEventId: jest.fn() }));
jest.mock('../../../entity/class.entity', () => ({ Class: class Class {} }));
jest.mock('../../../entity/hwType.entity', () => ({ HwType: class HwType {} }));
jest.mock('../../../entity/subsystem.entity', () => ({ Subsystem: class Subsystem {} }));
jest.mock('../../../entity/user.entity', () => ({ User: class User {} }));

import { TagWrapper } from '../../tag/TagWrapper';
import { TagPublicController } from './tag.public.controller';

const tagSearch = TagWrapper.tagSearch as jest.Mock;

beforeEach(() => {
  tagSearch.mockReset();
  mockRepositories.Class = { find: jest.fn(async () => [{ _class: 'virtualization', label: 'Server' }]) };
  mockRepositories.HwType = { find: jest.fn(async () => [{ hw_type: 'vmware', label: 'VMware', class: 'virtualization' }]) };
  mockRepositories.Subsystem = { find: jest.fn(async () => [{ hw_type: 'vmware', subsystem: 'vm', label: 'VM' }]) };
});

describe('tags/:tag_id/items', () => {
  it('the tag stays as it was; each object gains display names and its UI page', async () => {
    const items = [{ item_id: 'vm-1', label: 'app01', hw_type: 'vmware', subsystem: 'vm', created_at: 'c', updated_at: 'u' }];
    const tagService = { getTagsItemsByTagId: jest.fn(async () => ({ tag_id: 't-1', label: 'prod', category: null, items })) };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await new TagPublicController(tagService as any).getTagItemsByTagId('t-1');

    expect(answer.data).toEqual({
      tag_id: 't-1', label: 'prod', category: null,
      items: [{
        ...items[0],
        class: 'virtualization', class_label: 'Server', hw_type_label: 'VMware', subsystem_label: 'VM',
        ui_path: '/virtualization/vmware/vm?item_id=vm-1',
      }],
    });
  });
});

describe('tags/search-items', () => {
  it('keeps hw_type as the display name it always was, and describes the object from its platform key', async () => {
    tagSearch.mockResolvedValue([{
      item_id: 'vm-1', label: 'app01', hw_type: 'vmware', subsystem: 'vm',
      // deliberately different from hw_type, so a code path that mistakes it for the key would fail here
      hw_type_entity: { hw_type: 'vmware', label: 'VMware vSphere', class: 'virtualization' },
      createdAt: 'c', updatedAt: 'u',
    }]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const answer = await new TagPublicController({} as any).searchItems('prod', undefined) as { data: Record<string, unknown>[] };

    expect(answer.data[0]).toEqual({
      item_id: 'vm-1', label: 'app01', hw_type: 'VMware vSphere', hw_type_key: 'vmware', class: 'virtualization', subsystem: 'vm',
      created_at: 'c', updated_at: 'u',
      class_label: 'Server', hw_type_label: 'VMware', subsystem_label: 'VM', ui_path: '/virtualization/vmware/vm?item_id=vm-1',
    });
  });
});
