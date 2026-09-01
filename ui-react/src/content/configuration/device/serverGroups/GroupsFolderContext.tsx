import { ContextState, FolderContextMenuBase, MenuDataNode } from "src/content/configuration/FolderContextMenuBase";
import { API_URL } from "src/data/Api";
import { RoutePath } from "src/data/Routes";
export type { ContextState, MenuDataNode };

export class GroupsFolderContextMenu extends FolderContextMenuBase {

  constructor(
    getState: () => ContextState,
    setState: (state: ContextState) => void,
    onDelete?: (item: MenuDataNode) => void,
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
      reload: () => { /* empty */ },
      deleteContentLabel: 'storage groups',
      linkRoute: RoutePath.SETTINGS + RoutePath.CONFIGURATION + RoutePath.SET_SG,
    });
  }
}