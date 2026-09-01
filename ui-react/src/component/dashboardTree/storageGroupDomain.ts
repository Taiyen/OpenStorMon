import { API_URL } from 'src/data/Api';
import { GLOB } from 'src/util/Glob';
import { folderCreatePayload, HierarchyAction, HierarchyDomain } from './hierarchyTypes';

// Storage-group folder hierarchy: POST/PUT/DELETE /api/storage_group/v1/folder.
export const storageGroupDomain: HierarchyDomain = {
  createUrl: () => API_URL.STORAGE_GROUPS_FOLDER,
  buildCreatePayload: folderCreatePayload,
  parseCreated: (data) => ({ id: String(data.storage_group_folder_id ?? ''), label: data.label ?? '' }),
  modifyUrl: (_type, id) => `${API_URL.STORAGE_GROUPS_FOLDER}/${id}`,
  childUrl: (_type, id) => `${API_URL.STORAGE_GROUPS_FOLDER}/menu/folder/${id}`,
  reload: () => GLOB.menuService.reloadStorageGroups(),
  actions: [HierarchyAction.FOLDER, HierarchyAction.RENAME, HierarchyAction.DELETE],
};
