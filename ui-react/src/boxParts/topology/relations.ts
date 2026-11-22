import { TopologyBox, TopologyGroup, TopologyItem } from '@dto/pageResponse.dto';
import { TreeDataNode } from './store/slice/sideMenu';
import { isGroupGuard, isLeaf, nodeKey, Relation } from './store/types';
import { LayoutData } from './store/slice/topology';

/**
 * Index over the relations (edges) of the base layout: the flat list, the same list split by
 * section, and the per-node counts the tree needs to tell a fully checked node from a half checked
 * one. Built once per topology, see {@link getRelationsHelper}.
 */
export interface RelationHelper {
  items: Relation[],
  itemsBySection: Relation[][],
  count: {
    func: (countLeafs: Record<string, number>) => Record<string, number>,
    items: Record<string, number>;
  },
}

/**
 * Narrows the API data down to the selected relations. Only filters — the redraw happens when the
 * result is handed to `rebuildSnapshot`. Returns 'reset' when the selection leaves nothing to draw.
 */
export const filterToSelection = (apiData: TopologyBox, selectedRelations: Relation[][]) => {
  const leafKey = (type: string, id: string) => `${type}&${id}`;
  const pairKey = (fromType: string, fromId: string, toType: string, toId: string) =>
    `${leafKey(fromType, fromId)}|${leafKey(toType, toId)}`;

  const selectedPairs = new Set<string>();
  selectedRelations.forEach(section => {
    section.forEach(({ source, target }) => {
      const [sourceType, targetType] = [source.type[source.type.length - 1], target.type[target.type.length - 1]];
      selectedPairs.add(pairKey(sourceType, source.id, targetType, target.id));
      selectedPairs.add(pairKey(targetType, target.id, sourceType, source.id));
    });
  });

  const activeLeafKeys = new Set<string>();
  const apiRelations = apiData.connections.filter(conn => {
    if (!selectedPairs.has(pairKey(conn.sourceType, conn.sourceId, conn.destinationType, conn.destinationId)))
      return false;

    activeLeafKeys.add(leafKey(conn.sourceType, conn.sourceId));
    activeLeafKeys.add(leafKey(conn.destinationType, conn.destinationId));

    return true;
  });

  if (!activeLeafKeys.size)
    return 'reset';

  function filterApi(obj: TopologyGroup | TopologyItem, type: string): TopologyGroup | TopologyItem {
    if (isLeaf(obj) && 'id' in obj)
      return activeLeafKeys.has(leafKey(type, obj.id)) ? obj : undefined;

    if ('children' in obj) {
      const newChildren = [];
      obj.children.forEach(child => {
        const newChild = filterApi(child, isGroupGuard(obj) ? obj.type : type);
        if (newChild)
          newChildren.push(newChild);
      });

      if (newChildren.length) {
        return {
          ...obj,
          children: newChildren
        };
      }

      return undefined;
    }

    if ('groups' in obj) {
      const newGroups = [];
      obj.groups.forEach(group => {
        const newChild = filterApi(group, type);
        if (newChild)
          newGroups.push(newChild);
      });

      if (newGroups.length) {
        return {
          ...obj,
          groups: newGroups
        };
      }

      return undefined;
    }

    return obj;
  }

  const apiGroups: TopologyGroup[] = [];
  apiData.groups.forEach(group => {
    const tmp = filterApi(group, group.type);
    if (tmp)
      apiGroups.push(tmp as TopologyGroup); // TODO: type assertion
  });

  const { ...restFromApiData } = apiData;
  // if (!order) {
  let order = [];
  apiGroups.forEach(group => {
    order.push([group.type]);
  });
  // }

  const groupTypes = new Set(apiGroups.map(group => group.type.toString()));
  order = order.filter(col => col.some(t => groupTypes.has(t)));

  return {
    data: {
      ...restFromApiData,
      order,
      groups: apiGroups,
      connections: apiRelations
    },
    selectedRelations: selectedRelations,
  };
};

export const getRelationsHelper = (baseLayout: LayoutData, isFabric: TreeDataNode[] | undefined): RelationHelper => {
  const relations: RelationHelper = { items: [], count: undefined, itemsBySection: [] };
  baseLayout.sectionOrigin.forEach(section => {
    const relationsOfSection = section.source.edges.filter(r => r).map(r => ({
      source: r.source,
      target: r.target
    }));

    relations.items.push(...relationsOfSection);
    relations.itemsBySection.push(relationsOfSection);
  });

  const countLeafs = countRelations(relations.items);
  function structureCountByNode(countLeafs: Record<string, number>) {
    const allNodes = { ...countLeafs };
    function shouldCheckNode(node: TreeDataNode): number {
      const id = node.type?.join('&') + `&${node.key}`;
      if (!('children' in node))
        return countLeafs[id] || 0;

      allNodes[id] = 0;
      node.children.forEach(node => {
        allNodes[id] += shouldCheckNode(node);
      });

      return allNodes[id];
    }

    const nodes = isFabric || baseLayout.treeData.data;
    nodes.forEach(shouldCheckNode);

    return allNodes;
  }

  relations.count = {
    func: structureCountByNode,
    items: structureCountByNode(countLeafs)
  };

  return relations;
};

/** Turns per-node relation counts into the checked / half checked key sets of the sidebar tree. */
export const checkTreeKeys = (treeData: TreeDataNode[], relationHelper: RelationHelper, activeCount: Record<string, number>) => {
  type CheckState = 'yes' | 'halfCheck' | 'no';
  const checkedKeys: string[] = [];
  const halfCheckedKeys: string[] = [];
  function shouldCheckNode(node: TreeDataNode): CheckState {
    const id = node.type?.join('&') + `&${node.key}`;
    node.children?.forEach(shouldCheckNode);

    if (activeCount[id] && activeCount[id] == relationHelper.count.items[id]) {
      checkedKeys.push(node.key);
      return 'yes';
    }

    if (activeCount[id] && activeCount[id] > 0) {
      halfCheckedKeys.push(node.key);
      return 'halfCheck';
    }

    return 'no';
  }

  treeData.forEach(shouldCheckNode);

  return { checked: checkedKeys, halfChecked: halfCheckedKeys };
};

/** How many relations touch each node, keyed by `type&id`. */
export function countRelations(items: Relation[]): Record<string, number> {
  const count: Record<string, number> = {};
  items.forEach(row => {
    (['source', 'target'] as const).forEach(key => {
      const id = nodeKey(row[key]);
      if (count[id]) {
        count[id]++;
        return;
      }

      count[id] = 1;
    });
  });

  return count;
}
