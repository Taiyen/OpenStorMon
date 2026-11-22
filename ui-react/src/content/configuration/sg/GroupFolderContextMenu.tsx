import { GroupFolderTree } from "@dto/storageGroups.dto";
import React, { Key } from "react";
import { RoutePath } from "src/data/Routes";
import { API_URL } from "../../../data/Api";
import { GLOB } from "../../../util/Glob";
import { buildFolderPath, ContextState, FolderContextMenuBase, MenuDataNode } from '../FolderContextMenuBase';
import { SafeKey } from "antd/es/table/interface";

export type { ContextState, MenuDataNode };

export class GroupFolderContextMenu extends FolderContextMenuBase {

  constructor(
    getState: () => ContextState,
    setState: (state: ContextState) => void,
    onDelete?: (item: MenuDataNode) => void,
    createBody: Record<string, any> = {},
    isNavMenu = false
  ) {
    super({
      getState,
      setState,
      onDelete,
      isNavMenu,
      createUrl: API_URL.GROUPS_FOLDER,
      getIdFromResponse: d => d.group_folder_id,
      getItemDataUrl: id => `${API_URL.GROUPS_FOLDER}/${id}`,
      getItemMenuUrl: id => `${API_URL.GROUPS_FOLDER}/menu/folder/${id}`,
      renameUrl: id => `${API_URL.GROUPS_FOLDER}/${id}`,
      deleteUrl: id => `${API_URL.GROUPS_FOLDER}/${id}`,
      reload: () => GLOB.menuService.reloadStorageGroups(),
      deleteContentLabel: 'groups',
      linkRoute: RoutePath.SETTINGS + RoutePath.CONFIGURATION + RoutePath.SET_SG,
      createBody: createBody
    });
  }
}

export const foldersToDataNodes = (folders: GroupFolderTree[], parentLabel: string, context: React.RefObject<GroupFolderContextMenu>): MenuDataNode[] => {
  if (!folders)
    return [];

  return folders.map(sgft => {
    const isRoot = sgft.group_folder_id === GroupFolderContextMenu.ROOT;
    const fullPath = isRoot ? '/' : buildFolderPath(parentLabel, sgft.label);
    const mdn: MenuDataNode = {
      ...sgft, label: null, key: sgft.group_folder_id, itemId: sgft.group_folder_id, value: sgft.group_folder_id,
      titleText: sgft.label,
      fullPath,
      isLeaf: !sgft.children?.length, children: foldersToDataNodes(sgft.children, fullPath, context)
    };
    mdn.title = context.current.createLabel(mdn);
    return mdn;
  });
};

export const getInitialExpandedFolderKeys = (folders: MenuDataNode[], uniGroup: { group_folder_id?: string; }): [SafeKey[], boolean] => {
  const { group_folder_id } = uniGroup || {};
  if (!group_folder_id || !folders) return [[GroupFolderContextMenu.ROOT], false];

  const recursiveSearch = (folders: MenuDataNode[], id: string, currentIds: SafeKey[]): [SafeKey[], boolean] => {
    for (const folder of folders ?? []) {
      if (folder.itemId === id) {
        currentIds.push(folder.itemId);
        return [currentIds, true];
      }
      if (folder.children) {
        const [found, b] = recursiveSearch(folder.children, id, [...currentIds, folder.itemId]);
        if (b) return [found, true];
      }
    }
    return [currentIds, false];
  };
  return recursiveSearch(folders, group_folder_id, [GroupFolderContextMenu.ROOT]);
};