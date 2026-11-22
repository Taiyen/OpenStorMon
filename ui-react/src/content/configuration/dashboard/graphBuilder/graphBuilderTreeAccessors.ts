import { HierarchyAccessors, HierarchyAction } from 'src/component/dashboardTree/hierarchyTypes';
import type { GbTreeNode as TreeNode } from './graphBuilderTypes';

const idOf = (key: string): string =>
  key.startsWith('folder:') ? key.slice(7)
    : key.startsWith('dash:') ? key.slice(5)
      : key;

export const graphBuilderTreeAccessors: HierarchyAccessors<TreeNode> = {
  getId: node => idOf(String(node.key)),
  getLabel: node => (typeof node.label === 'string' ? node.label : ''),
  getChildren: node => node.children,
  isLeaf: node => Boolean(node.isLeaf),
  isRoot: () => false,
  isDashboard: node => String(node.key).startsWith('dash:'),
  isGroup: node => Boolean(node.selectable && node.isLeaf),
  getGroupId: node => node.group_id,
  // buildDashGroupTree marks the branch root; descendants only inherit group_id.
  isGroupRoot: node => Boolean(node.group_root),
  equals: (a, b) => a?.key != null && a.key === b?.key,
  makeChild: (created, type, parent, _childUrl) => {
    const groupId = parent.group_id;
    if (type === HierarchyAction.GROUP) {
      return { key: created.id, value: created.id, title: created.label, label: created.label, selectable: true, isLeaf: true };
    }
    const prefix = type === HierarchyAction.DASHBOARD ? 'dash:' : 'folder:';
    return {
      key: `${prefix}${created.id}`, value: `${prefix}${created.id}`,
      title: created.label, label: created.label, selectable: false, isLeaf: false, children: [],
      ...(groupId == null ? {} : { group_id: groupId }),
    };
  },
  insertChild: (parent, child) => {
    const p = parent as TreeNode & { children?: TreeNode[] };
    if (!p.children) p.children = [];
    p.children.push(child);
  },
};
