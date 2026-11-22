import { useAppGlobStore } from 'src/appGlobalStore';
import { RoutePath } from 'src/data/Routes';
import { MenuNode } from 'src/model/MenuNode';
import { GLOB } from 'src/util/Glob';
import type { AutoplayFolderKind } from './autoplayQueue';

/** The folder the open dashboard sits in, and how many dashboards of it would play. */
export interface AutoplayFolderContext {
  /** null is the dashboard tree root. */
  folderId: string | null;
  folderKind: AutoplayFolderKind;
  folderLabel: string;
  dashboardCount: number;
}

/** A playable dashboard row - dividers and the excluded built-ins never reach the queue. */
function isPlayable(node: MenuNode): boolean {
  return !!node.isLeaf && !node.divider && !MenuNode.isDashExcluded(node);
}

/** Walks the menu for the folder holding `dashboardId`, rather than trusting `.parent` back-links. */
function findFolderOf(node: MenuNode, dashboardId: string): MenuNode | undefined {
  if (!node.children) return;
  if (node.children.some(child => isPlayable(child) && child.itemId === dashboardId)) return node;

  for (const child of node.children) {
    const found = findFolderOf(child, dashboardId);
    if (found) return found;
  }
}

/**
 * Folder context of the dashboard on screen, or null when there is none to play from.
 *
 * Free of requests: `menu/getpath` answers every dashboard navigation with the full child list of
 * each ancestor folder, and it is merged into the left menu before the dashboard renders. The
 * `.parent` back-links are not: they are mapped a microtask later, so the walk starts at the root.
 */
export function readAutoplayFolderContext(dashboardId: string | null): AutoplayFolderContext | null {
  if (GLOB.selectedClass !== RoutePath.DASHBOARD || !dashboardId) return null;

  const root = useAppGlobStore.getState().leftMenu;
  const folder = root && findFolderOf(root, dashboardId);
  if (!folder) return null;

  return {
    folderId: folder.itemId ?? null,
    // only a shared group root carries its own group_id, and that id is not a folder id
    folderKind: folder.group_id == null ? 'folder' : 'user_group',
    folderLabel: folder.titleText ?? String(folder.title ?? ''),
    dashboardCount: folder.children.filter(isPlayable).length,
  };
}
