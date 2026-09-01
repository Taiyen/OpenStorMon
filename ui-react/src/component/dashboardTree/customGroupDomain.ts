import { API_URL } from 'src/data/Api';
import { GLOB } from 'src/util/Glob';
import { folderCreatePayload, HierarchyAction, HierarchyDomain } from './hierarchyTypes';

// Custom-group folder hierarchy: POST/PUT/DELETE /api/custom_group/v1/folders.
export const customGroupDomain: HierarchyDomain = {
  createUrl: () => `${API_URL.CUSTOM_GROUP}/folders`,
  buildCreatePayload: folderCreatePayload,
  parseCreated: (data) => ({ id: String(data.custom_group_folder_id ?? ''), label: data.label ?? '' }),
  modifyUrl: (_type, id) => `${API_URL.CUSTOM_GROUP}/folders/${id}`,
  childUrl: (_type, id) => `${API_URL.CUSTOM_GROUP}/menu/folder/${id}`,
  reload: () => GLOB.menuService.reloadCustomGroups(),
  actions: [HierarchyAction.FOLDER, HierarchyAction.RENAME, HierarchyAction.DELETE],
};
