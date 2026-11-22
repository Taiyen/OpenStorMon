import { SizedObject } from "./types";
import isEqual from "lodash-es/isEqual";
import { location, Location } from "../constants";
import { TopologyState } from "./store";
import { ActiveNode, BASE_LAYOUT, ConnectionPoint, EdgeMap, nodeKey, Section, withoutHandle } from "./types";
import { TreeDataNode } from "./slice/sideMenu";

export function buildActiveTreeData(treeData: TreeDataNode[], activeNodes: ActiveNode[]): { treeData: TreeDataNode[], expandedKeys: string[]; } {
  const newTreeData: TreeDataNode[] = [];
  const expandedKeys: string[] = [];
  const activeKeys = activeNodeKeys(activeNodes);
  treeData.forEach(branch => {
    const [, node, expand] = activeTreeNodeClassName(branch, activeKeys);
    newTreeData.push(node);
    expandedKeys.push(...expand);
  });
  return { treeData: newTreeData, expandedKeys };
}

export function activeNodeKeys(activeNodes: ActiveNode[]): Set<string> {
  const keys = new Set<string>();
  activeNodes.forEach(({ id, type }) => {
    keys.add(nodeKey({ id, type }));
    keys.add(nodeKey({ id, type: type.slice(0, -1) }));
  });

  return keys;
}

export function activeTreeNodeClassName(node: TreeDataNode, activeKeys: Set<string>): [active: boolean, node: TreeDataNode, expand: string[]] {
  if (node.children) {
    const children: TreeDataNode[] = [];
    let atLeastOneActive = false;
    const expandParent: string[] = [];
    node.children.forEach(child => {
      const [active, node, expand] = activeTreeNodeClassName(child, activeKeys);
      expandParent.push(...expand);
      if (active)
        atLeastOneActive = true;

      children.push(node);
    });
    const className = getNodeClassName(node.className, atLeastOneActive);
    if (atLeastOneActive) {
      expandParent.push(node.key);
    }

    return [atLeastOneActive, {
      ...node,
      children,
      className
    }, expandParent];
  }

  const isNodeActive = activeKeys.has(nodeKey({ id: node.key, type: node.type }));
  const className = getNodeClassName(node.className, isNodeActive);
  if (isNodeActive) {
    return [true, {
      ...node,
      className
    }, [node.key]];
  }

  return [false, {
    ...node,
    className
  }, []];
}

const INACTIVE_NODE_CLASS = 'xm-inactive-node' as const;

export function resetTreeNodeActiveClass(node: TreeDataNode): TreeDataNode {
  if (node.children) {
    const children = node.children.map(resetTreeNodeActiveClass);

    return {
      ...node,
      children,
      className: removeClassName(node.className, INACTIVE_NODE_CLASS)
    };
  }

  return {
    ...node,
    className: removeClassName(node.className, INACTIVE_NODE_CLASS)
  };
}

const getNodeClassName = (cls: string | undefined, active: boolean) => {
  let className = removeClassName(cls, INACTIVE_NODE_CLASS);
  if (!active)
    className = className ? `${className} ${INACTIVE_NODE_CLASS}` : INACTIVE_NODE_CLASS;

  return className;
};

const removeClassName = (cls: string, remove: string) => cls?.split(' ').filter(c => c !== remove).join(' ') || undefined;

export const getBaseNestType = (state: TopologyState, id: string, type: string[]): string[] => {
  if (!state.isFabric) //!HOTFIX Fabric: the merged fabric tree doesn't carry the nest of the base layout
    return type;

  const { nodes } = state.getLayout(BASE_LAYOUT);
  const [, nestType] = getFabricTypeOfDevice(id, { ...nodes[0], type: undefined, children: nodes }, []);

  return nestType;
};

export function getFabricTypeOfDevice(key: string, node: SizedObject, type: string[]): [hasId: boolean, type: string[]] {
  if (!('children' in node)) {
    if (node.id == key)
      return [true, type];

    return [false, undefined];
  }

  const newType = [...type];
  if (node.type)
    newType.push(node.type);

  if (node.id == key)
    return [true, newType];

  for (const child of node.children) {
    const [hasId, t] = getFabricTypeOfDevice(key, child, newType);
    if (hasId)
      return [true, t];
  }

  return [false, undefined];
}

export const getActiveNodesFormNode = (state: TopologyState, id: string, type: string[]): ActiveNode[] => {
  const { nodes, sectionOrigin } = state.getLayout(BASE_LAYOUT);

  return findRelatedNodes(id, getBaseNestType(state, id, type), nodes, sectionOrigin);
};

export const getEdgeWalkOrigin = (state: TopologyState, source: ConnectionPoint, target: ConnectionPoint, activeSectionIndex: number) => {
  const { sectionOrigin: baseSections, nodes } = state.getLayout(BASE_LAYOUT);
  const sourceLeafIds = new Set(getLeafNodes(nodes, source.id, source.type).map(leaf => leaf.id));
  const targetLeafIds = new Set(getLeafNodes(nodes, target.id, target.type).map(leaf => leaf.id));
  const isSelectedEdge = (row: EdgeMap) => !!row && sourceLeafIds.has(row.source.id) && targetLeafIds.has(row.target.id);

  const baseSectionIndex = baseSections.findIndex(section => section.source.edges.some(isSelectedEdge));
  if (baseSectionIndex < 0)
    return { sections: state.snapshot.layoutData.sectionOrigin, activeSectionIndex, isSelectedEdge: (row: EdgeMap) => isEqual(row.source, source) && isEqual(row.target, target) };

  return { sections: baseSections, activeSectionIndex: baseSectionIndex, isSelectedEdge };
};

export const getActiveNodesFormEdge = (state: TopologyState, source: ConnectionPoint, target: ConnectionPoint, activeSectionIndex: number) => {
  const { sections, activeSectionIndex: selectedSectionIndex, isSelectedEdge } = getEdgeWalkOrigin(state, source, target, activeSectionIndex);
  const activeNodes: ActiveNode[] = [];
  // Mirrors activeNodes, so that reaching an edge is a lookup and not a scan of everything found so
  // far. The array keeps its duplicates: only membership is ever asked of it.
  const activeKeys = new Set<string>();
  const addNode = (node: ActiveNode) => {
    activeNodes.push(node);
    activeKeys.add(nodeKey(node));
  };

  const selectEdges = (side: 'right' | 'left', sectionIndex: number) => {
    const point = side == 'right' ? location.TARGET : location.SOURCE;

    for (const row of sections[sectionIndex][side == 'right' ? location.SOURCE : location.TARGET].edges) {
      if (!row)
        continue;

      if (sectionIndex == selectedSectionIndex) {
        if (isSelectedEdge(row))
          addNode(withoutHandle(row[point]));

        continue;
      }

      if (activeKeys.has(nodeKey(row[side == 'right' ? location.SOURCE : location.TARGET])))
        addNode(withoutHandle(row[point]));
    }
  };

  // right side of the map
  for (let i = selectedSectionIndex; i < sections.length; ++i)
    selectEdges('right', i);

  // left side of the map
  for (let i = selectedSectionIndex; i >= 0; --i)
    selectEdges('left', i);

  return activeNodes;
};

export function searchIdInNodeTree(nodes: SizedObject[], id: string, type: string[]): SizedObject {
  function search(node: SizedObject, type: string[]): SizedObject {
    if (node.id == id)
      return node;

    if (!('children' in node))
      return;

    if (node.type) {
      if (node.type !== type[0])
        return;
      type.shift();
    }

    for (const child of node.children) {
      const find = search(child, [...type]);
      if (find)
        return find;
    }
  }

  let selectedNode: SizedObject;
  for (const child of nodes) {
    selectedNode = search(child, [...type]);
    if (selectedNode)
      break;
  }

  return selectedNode;
}

export function getLeafNodes(nodes: SizedObject[], id: string, type: string[]) {
  const selectedNode = searchIdInNodeTree(nodes, id, [...type]);
  function getLeafs(node: SizedObject, type: string[]): ActiveNode[] {
    if (!('children' in node))
      return [{ id: node.id, type }];

    const newType = [...type];
    if (node.type && newType[newType.length - 1] !== node.type)
      newType.push(node.type);

    const leafs: ActiveNode[] = [];
    for (const child of node.children)
      leafs.push(...getLeafs(child, [...newType]));

    return leafs;
  }

  return selectedNode ? getLeafs(selectedNode, type) : [];
}

export function findRelatedNodes(id: string, type: string[], nodes: SizedObject[], sections: Section[]): ActiveNode[] {
  const leafs = getLeafNodes(nodes, id, [...type]);
  const rowKeys = sections.map(section => ({
    [location.SOURCE]: section[location.SOURCE].edges.map(row => row && [nodeKey(row.source), nodeKey(row.target)] as const),
    [location.TARGET]: section[location.TARGET].edges.map(row => row && [nodeKey(row.source), nodeKey(row.target)] as const),
  }));

  const allActiveNodes: ActiveNode[] = [];
  const allKeys = new Set<string>();
  leafs.forEach(leaf => {
    const leafKey = nodeKey(leaf);

    let activeSectionIndex: number;
    for (let i = 0; i < sections.length; i++) {
      if (rowKeys[i][location.SOURCE].some(keys => keys && (keys[0] === leafKey || keys[1] === leafKey))) {
        activeSectionIndex = i;
        break;
      }
    }

    /** Appends to `reached` every node an edge of this section connects to one already in `keys`. */
    function selectNodes(reached: ActiveNode[], keys: Set<string>, side: 'right' | 'left', sectionIndex: number) {
      const point: Location = side == 'right' ? location.SOURCE : location.TARGET;
      const edges = sections[sectionIndex][point].edges;
      const keysOfRow = rowKeys[sectionIndex][point];
      for (let i = 0; i < edges.length; i++) {
        const row = edges[i];
        if (!row)
          continue;

        const [sourceKey, targetKey] = keysOfRow[i];
        const [conditionKey, addKey] = side == 'right' ? [sourceKey, targetKey] : [targetKey, sourceKey];
        if (!keys.has(conditionKey) || keys.has(addKey))
          continue;

        keys.add(addKey);
        reached.push(withoutHandle(side == 'right' ? row.target : row.source));
      }
    }

    const activeNodes: ActiveNode[] = [];
    // right side of the map
    let reached: ActiveNode[] = [leaf];
    let keys = new Set([leafKey]);
    for (let i = activeSectionIndex; i < sections.length; ++i)
      selectNodes(reached, keys, 'right', i);

    activeNodes.push(...reached);

    // left side of the map
    reached = [leaf];
    keys = new Set([leafKey]);
    for (let i = activeSectionIndex; i >= 0; --i)
      selectNodes(reached, keys, 'left', i);

    reached.shift(); // the leaf itself, already added by the right side
    activeNodes.push(...reached);

    activeNodes.forEach(node => {
      const key = nodeKey(node);
      if (allKeys.has(key))
        return;

      allKeys.add(key);
      allActiveNodes.push(node);
    });
  });

  return allActiveNodes;
}

export function toLayoutActiveNodes(layoutNodes: SizedObject[], baseNodes: SizedObject[], activeLeafs: ActiveNode[]): ActiveNode[] {
  const activeLeafIds = new Set(activeLeafs.map(leaf => leaf.id));
  const activeIds = new Set<string>();
  function collectBaseIds(node: SizedObject): boolean {
    const active = 'children' in node
      ? node.children.map(collectBaseIds).includes(true)
      : activeLeafIds.has(node.id);

    if (active && node.id)
      activeIds.add(node.id);

    return active;
  }

  baseNodes.forEach(collectBaseIds);

  const activeNodes: ActiveNode[] = [];
  function collectLayoutNodes(node: SizedObject, nest: string[]) {
    const newNest = [...nest];
    if (node.type && newNest[newNest.length - 1] !== node.type)
      newNest.push(node.type);

    if (!('children' in node)) {
      if (activeIds.has(node.id))
        activeNodes.push({ id: node.id, type: newNest });

      return;
    }

    node.children.forEach(child => collectLayoutNodes(child, newNest));
  }

  layoutNodes.forEach(node => collectLayoutNodes(node, []));

  return activeNodes;
}

const ACTIVE_CLASS = 'xm-node-active' as const;
const INACTIVE_CLASS = 'xm-node-inactive' as const;

export function setActiveNodes(nodes: SizedObject[], activeIds: ActiveNode[]): SizedObject[] {
  const activeKeys = new Set(activeIds.map(nodeKey));
  function isNodeActive(node: SizedObject, nest: string[]): [active: boolean, node: SizedObject] {
    if (!('children' in node)) {
      const active = activeKeys.has(nodeKey({ id: node.id, type: nest }));
      const className = active ? ACTIVE_CLASS : INACTIVE_CLASS;

      return [active, node.className === className ? node : { ...node, className }];
    }

    const newNest = [...nest];
    if (node.type)
      newNest.push(node.type);

    let hasActiveNode = false;
    let childChanged = false;
    const children: SizedObject[] = node.children.map(child => {
      const [active, childNew] = isNodeActive(child, newNest);
      if (active)
        hasActiveNode = true;

      if (childNew !== child)
        childChanged = true;

      return childNew;
    });

    const className = hasActiveNode ? ACTIVE_CLASS : INACTIVE_CLASS;
    if (!childChanged && node.className === className)
      return [hasActiveNode, node];

    return [hasActiveNode, { ...node, children, className }];
  }

  return nodes.map(node => isNodeActive(node, [])[1]);
}

// TODO: hotfix - memo react compiler (check perf on 5k+)
export function resetNodeClasses(nodes: SizedObject[]): SizedObject[] {
  function reset(node: SizedObject): SizedObject {
    if (!('children' in node))
      return node.className === undefined ? node : { ...node, className: undefined };

    let childChanged = false;
    const children: SizedObject[] = node.children.map(child => {
      const childNew = reset(child);
      if (childNew !== child)
        childChanged = true;

      return childNew;
    });

    if (!childChanged && node.className === undefined)
      return node;

    return { ...node, children, className: undefined };
  }

  return nodes.map(reset);
}
