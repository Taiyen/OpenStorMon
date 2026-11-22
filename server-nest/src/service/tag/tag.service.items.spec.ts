jest.mock('@xormon/config/dataSource', () => ({getDataSource: jest.fn()}));
jest.mock('./TagWrapper', () => ({TagWrapper: {}}));
jest.mock('@xormon/service/configuration/Audit', () => ({Audit: {}}));
jest.mock('@xormon/service/acl/ACLCheck', () => ({ACLCheck: {}}));
jest.mock('@entity/tag.entity', () => ({Tag: class {}}));
jest.mock('@entity/tagValue.entity', () => ({TagValue: class {}}));
jest.mock('@entity/tagValueItem.entity', () => ({TagValueItem: class {}}));
jest.mock('@entity/objectItem.entity', () => ({ObjectItem: class {}}));
jest.mock('@entity/auditEvent.entity', () => ({AuditEvent: class {}, auditEventId: jest.fn()}));
import {TagService} from './tag.service';
const findOne = jest.fn();
const service = new TagService({} as never, {findOne} as never, {} as never);
const item = {item_id: 'live', label: 'host', hw_type: 'demo', subsystem: 'host', createdAt: 'created', updatedAt: 'updated'};
const tag = (members: unknown[]) => ({tag_value_id: 't', value: 'production', tagLabel: {label: 'stage', include_self: false}, tag_items: members});
it('keeps live members while ignoring a missing or soft-deleted relation', async () => {
  findOne.mockResolvedValue(tag([{_item: null}, {_item: item}, {_item: {...item, item_id: 'deleted', deletedAt: new Date()}}]));
  expect(await service.getTagsItemsByTagId('t')).toEqual({tag_id: 't', label: 'production', category: 'stage',
    items: [{item_id: 'live', label: 'host', hw_type: 'demo', subsystem: 'host', created_at: 'created', updated_at: 'updated'}]});
});
it.each([{members: []}, {members: [{_item: null}]}])('an existing tag with no active members remains an empty tag', async ({members}) => {
  findOne.mockResolvedValue(tag(members));
  expect((await service.getTagsItemsByTagId('t')).items).toEqual([]);
});
it('an unknown tag still returns 404', async () => {
  findOne.mockResolvedValue(null);
  await expect(service.getTagsItemsByTagId('missing')).rejects.toMatchObject({status: 404});
});
