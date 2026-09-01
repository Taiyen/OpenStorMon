import { LEAF_TYPE } from "@const/topology.constants";
import { Layer, TopologyBox, TopologyConnection, TopologyGroup, TopologyItem } from "@dto/pageResponse.dto";
import { BentsHistory, calculateBent } from "@parts/topology/EdgesWrapper";
import { NodeSize } from "@parts/topology/svg/component/Basic";
import { Dimensions } from "@parts/topology/svg/component/Edge";
import { calculateDeviceSize, calculateNodeSize } from "@parts/topology/svg/Helper";
import { BaseProtoType } from "@parts/topology/svg/RootSvg";
import isEqual from "lodash-es/isEqual";
import { GLOB } from 'src/util/Glob';
import { StateCreator } from "zustand";
import { location, Location } from "../../constants";
import { BaseChild, Child, GroupChildren, hasChildren, hasGroups, isPort, SizedObject, Props as TopologyProps } from "../../SvgTopology";
import { sortByIntersection } from "../sortByIntersection";
import { Slice, SlideHandle, TopologyState } from "../store";
import { makeTreeDataProcess, TreeData, TreeDataNode } from "./sideMenu";

type LayoutKey = typeof BASE_LAYOUT | (string & {});

export interface TopologySlice {
  layouts: Map<LayoutKey, LayoutData>;
  setLayout: (layoutLabel: LayoutKey) => void;
  snapshot: Snapshot;
  isSomethingSelected: boolean;
  getLayout: (layoutLabel?: LayoutKey) => LayoutData;
  setSnapshot: (apiData: ChangeCustomSnapshot | 'reset') => void;
  activeNodes: ActiveNode[];
  lastSelectElement: Pick<TreeDataNode, 'type' | 'key'> | { source: EdgeMap['source'], target: EdgeMap['target'], activeSectionIndex: number; };
  isFabric: boolean;
}

interface Snapshot {
  layoutData: Pick<LayoutData, 'sections' | 'nodes'> & { sectionOrigin: TopologyProps['sections']; };
  selectedRelations: Relation[][];
  baseConfiguration: BaseConfiguration;
  size: NodeSize;
};

export interface BaseConfiguration extends BaseProtoType {
  onEdgeClick: EdgeClickEvent;
}

export interface Relation {
  source: ConnectionPoint,
  target: ConnectionPoint,
}

export type LayoutData = Pick<TopologyProps, 'sections'> & {
  layout: Layer[],
  processData: GroupChildren[];
  sectionOrigin: TopologyProps['sections'];
  treeData: TreeData;
  positionData: SizedObject;
  nodes: SizedObject[];
  type2section: Record<string, Section>;
  size: NodeSize;
  baseConfiguration: BaseConfiguration;
  showLargeTopologyConfirmed: boolean;
  showLargeTopology: () => void;
};

type SectionDetail = Record<Location, Omit<Order, 'children'>> & {
  conns: Record<string, {
    items: string[],
  } & Pick<EdgeLabel, 'isWwn' | 'utilization'>>;
};

export const topologySlice: Slice<TopologySlice> = (set, get) => ({
  setLayout: layoutLabel => handleChangeLayout(layoutLabel, set, get),
  layouts: undefined,
  isSomethingSelected: false,
  snapshot: {
    baseConfiguration: undefined,
    size: undefined,
    layoutData: {
      sectionOrigin: [],
      sections: [],
      nodes: []
    },
    selectedRelations: []
  },
  getLayout: () => undefined,
  setSnapshot: data => changeSnapshot(data, set, get),
  activeNodes: [],
  lastSelectElement: undefined,
  isFabric: false, //!HOTFIX
});

//
// Event handlers & State setters
//

interface ChangeCustomSnapshot {
  data?: TopologyBox;
  selectedRelations?: Relation[][];
}

const changeSnapshot: SlideHandle<ChangeCustomSnapshot | 'reset'> = (data, set, get) => {
  const { treeProps } = get();
  const treeData = treeProps.treeData.map(resetTreeNodeActiveClass);
  if (typeof data === 'string') { // reset
    set(state => {

      return {
        snapshot: {
          ...state.snapshot,
          baseConfiguration: undefined,
          size: undefined,
          layoutData: {
            sectionOrigin: [],
            sections: [],
            nodes: []
          }
        },
        treeProps: {
          ...state.treeProps,
          treeData
        }
      };
    });

    return;
  }
  const currentLayout = get().getLayout();
  let layoutData: ReturnType<typeof processApiData>;
  try {
    layoutData = processApiData(data.data, currentLayout.layout);
  } catch (e) {
    console.tag("WARNING", "Snapshot processing error: ", e);
    return;
  }

  if (!layoutData.processData.length)
    return;
  const { defaultDimensions, positionData } = getPositionData(layoutData);

  set(state => {
    const selectedRelations = data.selectedRelations || state.snapshot.selectedRelations;

    return {
      snapshot: {
        selectedRelations,
        baseConfiguration: makeBaseConfiguration(defaultDimensions, set),
        size: {
          height: positionData.height,
          width: positionData.width
        },
        layoutData: {
          sectionOrigin: structuredClone(layoutData.sections),
          sections: layoutData.sections,
          nodes: getPositionNodes(positionData),
        },
      },
      treeProps: {
        ...state.treeProps,
        treeData
      }
    };
  });
};

const changeGetLayout: SlideHandle<LayoutKey, TopologySlice['getLayout']> = (layoutLabelActive: LayoutKey, _, get) => (layoutLabel?: LayoutKey) => get().layouts.get(layoutLabel || layoutLabelActive);
const handleChangeLayout: SlideHandle<LayoutKey> = (layoutLabel, set, get) => {
  const { apiData } = get();
  const layoutByLabel = (layoutLabel?: string): Layer[] => {
    if (!layoutLabel || !apiData.layouts || layoutLabel == BASE_LAYOUT)
      return apiData.groups.map(g => getLayer(g));

    return apiData.layouts.find(layout => layout.label == layoutLabel).layout;
  };

  const layoutExists = get().layouts?.has(layoutLabel);
  if (layoutExists) {
    const { treeData } = get().layouts.get(layoutLabel);
    const expandedKeys = treeData.data.map(node => node.key);
    set(state => ({
      isSomethingSelected: false,
      treeProps: { ...state.treeProps, expandedKeys, treeData: treeData.data },
      getLayout: changeGetLayout(layoutLabel, set, get),
      layoutSelectProps: {
        ...state.layoutSelectProps,
        value: layoutLabel
      }
    }));

    return;
  }

  const layout = layoutByLabel(layoutLabel);
  let layoutData: ReturnType<typeof processApiData>;
  try {
    layoutData = processApiData(apiData, layout);
  } catch (e) {
    console.tag("WARNING", "Something wrong with data: ", e);
    set({ isError: true });
    return;
  }

  // parent mode aggregated info single node
  if (!layoutData.processData.length) {
    console.tag("WARNING", "Empty data!");
    return;
  }

  const { defaultDimensions, positionData } = getPositionData(layoutData);
  const treeData = makeTreeData(positionData, get().isFabric);
  const expandedKeys = treeData.data.map(node => node.key);

  const layoutDataWithOrigin: Omit<LayoutData, 'showLargeTopology'> = {
    layout,
    ...layoutData,
    sectionOrigin: structuredClone(layoutData.sections),
    treeData,
    positionData,
    nodes: getPositionNodes(positionData),
    baseConfiguration: makeBaseConfiguration(defaultDimensions, set),
    size: {
      height: positionData.height,
      width: positionData.width
    },
    showLargeTopologyConfirmed: !wasLimitExceeded(apiData.connections, apiData.limit),
  };

  const newLayouts = new Map(get().layouts);
  newLayouts.set(layoutLabel, {
    ...layoutDataWithOrigin,
    showLargeTopology: () => { layoutDataWithOrigin.showLargeTopologyConfirmed = true; }
  });

  set(state => ({
    layouts: newLayouts,
    isSomethingSelected: false,
    treeProps: { ...state.treeProps, expandedKeys, treeData: treeData.data },
    getLayout: changeGetLayout(layoutLabel, set, get),
    layoutSelectProps: {
      ...state.layoutSelectProps,
      value: layoutLabel !== BASE_LAYOUT ? layoutLabel : state.layoutSelectProps.value
    }
  }));
};

function wasLimitExceeded(connections: TopologyConnection[], limit: number) {
  const counts: Record<string, number> = {};
  for (const conn of connections) {
    const key = [conn.sourceType, conn.destinationType].sort().join('-');
    counts[key] = (counts[key] || 0) + 1;
  }

  return Object.values(counts).some(c => c > limit);
}

function buildActiveTreeData(treeData: TreeDataNode[], activeNodes: ActiveNode[]): { treeData: TreeDataNode[], expandedKeys: string[]; } {
  const newTreeData: TreeDataNode[] = [];
  const expandedKeys: string[] = [];
  treeData.forEach(branch => {
    const [, node, expand] = activeTreeNodeClassName(branch, activeNodes);
    newTreeData.push(node);
    expandedKeys.push(...expand);
  });
  return { treeData: newTreeData, expandedKeys };
}

const handleNodeClick = (set: Parameters<StateCreator<TopologyState>>[0]) => (_: React.MouseEvent<SVGTextElement | SVGSVGElement, MouseEvent> | undefined, type: string, id: string) => {
  const nestType = type.split("&");
  set(state => {
    const { sectionOrigin, nodes } = state.snapshot.layoutData;
    const allActiveNodes = findRelatedNodes(id, nestType, [...nodes], sectionOrigin);
    const newSections = sectionOrigin.map(section => {
      const targetIndexs: Record<number, boolean> = {};
      const source = {
        ...section.source, edges: section.source.edges.map((row): EdgeMap => {
          if (!row)
            return;

          const { source: { handle: _handleS, ...source }, target: { handle: _handleT, ...target } } = row;
          if (allActiveNodes.some(node => isEqual(node, source) && allActiveNodes.some(node => isEqual(node, target)))) {
            targetIndexs[row.position.target] = false;
            return { ...row, disabled: false };
          }

          targetIndexs[row.position.target] = true;
          return { ...row, disabled: true };
        })
      };

      const target = {
        ...section.target, edges: section.target.edges.map((row, index): EdgeMap => {
          if (!row || !targetIndexs[index])
            return;

          return { ...row, disabled: targetIndexs[index] };
        })
      };

      return { ...section, target, source };
    });

    const activeTree = buildActiveTreeData(state.treeProps.treeData, allActiveNodes);

    const commonPart: Partial<TopologyState> = {
      isSomethingSelected: true,
      activeNodes: allActiveNodes,
      lastSelectElement: {
        key: id,
        type: nestType
      },
      treeProps: {
        ...state.treeProps,
        treeData: activeTree.treeData,
      }
    };

    if (!state.searchValue.length)
      commonPart.treeProps.expandedKeys = activeTree.expandedKeys;

    return {
      ...commonPart,
      snapshot: {
        ...state.snapshot,
        layoutData: {
          ...state.snapshot.layoutData,
          sections: newSections,
          nodes: setActiveNodes([...nodes], allActiveNodes)
        }
      },
    };
  });
};

export function activeTreeNodeClassName(node: TreeDataNode, activeNodes: ActiveNode[]): [active: boolean, node: TreeDataNode, expand: string[]] {
  if (node.children) {
    const children: TreeDataNode[] = [];
    let atLeastOneActive = false;
    const expandParent: string[] = [];
    node.children.forEach(child => {
      const [active, node, expand] = activeTreeNodeClassName(child, activeNodes);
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

  // aggregated group => node.key === id && isEqual([...node.type, type[type.length - 1]], type)
  const isNodeActive = activeNodes.some(({ id, type }) => node.key === id && (isEqual(node.type, type) || isEqual([...node.type, type[type.length - 1]], type)));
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

type EdgeClickEvent = (source: EdgeMap['source'], target: EdgeMap['target'], activeSectionIndex: number, onlyActiveSection?: boolean) => void;
const handleEdgeClick = (set: Parameters<StateCreator<TopologyState>>[0]): EdgeClickEvent => (source, target, activeSectionIndex, onlyActiveSection = false) => {
  set(state => {
    const { sectionOrigin, nodes } = state.snapshot.layoutData;
    let sections = structuredClone(sectionOrigin);
    const activeIds: ActiveNode[] = [];
    const redirectChangeActiveEdgeState = (sectionIndex: number, point: Location) => (rowParm: EdgeMap, disabled: boolean, active = true) => {
      const otherSide: Location = point == location.SOURCE ? location.TARGET : location.SOURCE;
      sections = sections.map((section, indx) => {
        if (indx !== sectionIndex)
          return section;

        const changeDisable = (edges: EdgeMap[], point: Location): EdgeMap[] => edges.map((row, indx): EdgeMap => {
          if (indx !== rowParm.position[point])
            return row;

          return { ...row, disabled };
        });

        return {
          ...section,
          [point]: {
            ...section[point],
            edges: changeDisable(section[point].edges, point)
          },
          [otherSide]: {
            ...section[otherSide],
            edges: changeDisable(section[otherSide].edges, otherSide)
          }
        };
      });

      const { handle: _, ...rest } = rowParm[point];
      if (active) {
        activeIds.push(rest);
      }
    };

    const selectEdges = (side: 'right' | 'left', sectionIndex: number) => {
      const changeActiveEdgeState = redirectChangeActiveEdgeState(sectionIndex, side == 'right' ? location.TARGET : location.SOURCE);
      for (const row of sectionOrigin[sectionIndex][side == 'right' ? location.SOURCE : location.TARGET].edges) {
        if (!row)
          continue;

        if (sectionIndex == activeSectionIndex) {
          const disable = !isEqual(row.source, source) || !isEqual(row.target, target);
          changeActiveEdgeState(row, disable, !disable);
          continue;
        }

        const { handle: _, ...rest } = row[side == 'right' ? location.SOURCE : location.TARGET];
        const disable = !activeIds.some(id => isEqual(rest, id));
        changeActiveEdgeState(row, onlyActiveSection ? true : disable, onlyActiveSection ? false : !disable);
      }
    };

    // right side of the map
    for (let i = activeSectionIndex; i < sections.length; ++i)
      selectEdges('right', i);

    // left side of the map
    for (let i = activeSectionIndex; i >= 0; --i)
      selectEdges('left', i);

    let commonPart: Partial<TopologyState> = {
      isSomethingSelected: true,
    };

    if (!onlyActiveSection) {
      const activeTree = buildActiveTreeData(state.treeProps.treeData, activeIds);

      commonPart = {
        ...commonPart,
        activeNodes: activeIds,
        lastSelectElement: {
          source,
          target,
          activeSectionIndex
        },
        treeProps: {
          ...state.treeProps,
          treeData: activeTree.treeData,
        }
      };

      if (!state.searchValue.length)
        commonPart.treeProps.expandedKeys = activeTree.expandedKeys;
    }

    return {
      ...commonPart,
      snapshot: {
        ...state.snapshot,
        layoutData: {
          ...state.snapshot.layoutData,
          sections,
          nodes: setActiveNodes([...nodes], activeIds)
        }
      }
    };
  });
};

export const getActiveNodesFormEdge = (state: TopologyState, source: ConnectionPoint, target: ConnectionPoint, activeSectionIndex: number) => {
  const { sectionOrigin } = state.snapshot.layoutData;
  const activeNodes: ActiveNode[] = [];
  const selectEdges = (side: 'right' | 'left', sectionIndex: number) => {
    const point = side == 'right' ? location.TARGET : location.SOURCE;

    for (const row of sectionOrigin[sectionIndex][side == 'right' ? location.SOURCE : location.TARGET].edges) {
      if (!row)
        continue;

      if (sectionIndex == activeSectionIndex) {
        const disable = !isEqual(row.source, source) || !isEqual(row.target, target);
        if (!disable) {
          const { handle: _, ...rest } = row[point];
          activeNodes.push(rest);
        }

        continue;
      }

      const { handle: _, ...rest } = row[side == 'right' ? location.SOURCE : location.TARGET];
      const disable = !activeNodes.some(id => isEqual(rest, id));
      if (!disable) {
        const { handle: _, ...rest } = row[point];
        activeNodes.push(rest);
      }
    }
  };

  // right side of the map
  for (let i = activeSectionIndex; i < sectionOrigin.length; ++i)
    selectEdges('right', i);

  // left side of the map
  for (let i = activeSectionIndex; i >= 0; --i)
    selectEdges('left', i);

  return activeNodes;
};

//
// Helpers
//

export const setTopologyDataNewData = (set: Parameters<StateCreator<TopologyState>>[0], get: Parameters<StateCreator<TopologyState>>[1]) => (data: TopologyBox) => {
  set(state => ({ ...state, apiData: data })); // save api data
  const initLayoutLabel = data.layouts?.find(l => l.default).label;
  get().setLayout(BASE_LAYOUT);
  if (initLayoutLabel)
    get().setLayout(initLayoutLabel);
};

const makeBaseConfiguration = (defaultDimensions: Dimensions, set: Parameters<StateCreator<TopologyState>>[0]) => ({
  ...defaultDimensions,
  calculateNodeSize: calculateNodeSize(defaultDimensions.height, defaultDimensions.width),
  calculateDeviceSize: calculateDeviceSize(defaultDimensions.height, defaultDimensions.width),
  onNodeClick: handleNodeClick(set),
  onEdgeClick: handleEdgeClick(set)
});

const getPositionNodes = (positionData: SizedObject): SizedObject[] =>
  'children' in positionData ? positionData.children : [];

const getPositionData = (schemaData: ReturnType<typeof processApiData>) => {
  const [labelsData, baseWidth, baseHeight] = labelsSizing(schemaData.processData);
  const defaultDimensions = setDefaultDimensions(baseWidth, baseHeight);
  const calcSize = getCalcSizer(defaultDimensions, schemaData.type2section);
  const positionData = calcSize({
    id: 'root',
    label: 'Root',
    longLabel: 'Root',
    url: undefined,
    groups: labelsData,
    hideBorder: true,
    hideLabel: true
  }, 0, 0);

  return { positionData, defaultDimensions };
};

const makeTreeData = (data: SizedObject, fabricHotfix = false) => {
  if ('children' in data)
    return makeTreeDataProcess(data.children, fabricHotfix);

  console.tag("WARNING", "Wrong data for 'makeTreeData'");

  return {
    keys: { keys: [], count: 0 },
    data: []
  };
};

type ActiveNode = Pick<ConnectionPoint, 'id' | 'type'>;
type SizedObjectWithParent = SizedObject & { parent?: SizedObjectWithParent; };
export function searchIdInNodeTree(nodes: SizedObject[], id: string, type: string[]): SizedObjectWithParent {
  function search(node: SizedObject, type: string[], parent?: SizedObjectWithParent) {
    if (!('children' in node)) {
      if (node.id == id)
        return { ...node, parent };

      return;
    }

    if (node.id == id)
      return { ...node, parent };

    if (node.type) {
      if (node.type !== type[0])
        return;
      type.shift();
    }

    for (const child of node.children) {
      const find = search(child, [...type], { ...node, parent });
      if (find)
        return find;
    }
  }

  let selectedNode: SizedObjectWithParent;
  for (const child of nodes) {
    selectedNode = search(child, [...type]);
    if (selectedNode)
      break;
  }

  return selectedNode;
}

export function getLeafNodes(nodes: SizedObject[], id: string, type: string[]) {
  let selectedNode = searchIdInNodeTree(nodes, id, [...type]);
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

  return getLeafs(selectedNode, type);
}

export function findRelatedNodes(id: string, type: string[], nodes: SizedObject[], sections: Section[]): ActiveNode[] {
  const leafs = getLeafNodes(nodes, id, [...type]);
  const allActiveNodes: ActiveNode[] = [];
  leafs.forEach(leaf => {
    const isIdInSection = (node: ActiveNode) => (row: EdgeMap) => {
      if (!row)
        return false;

      const { target, source } = row;
      return (target.id == node.id && isEqual(target.type, node.type)) || (source.id == node.id && isEqual(source.type, node.type));
    };

    let activeSectionIndex: number;
    for (let i = 0; i < sections.length; i++) {
      if (sections[i].source.edges.some(isIdInSection(leaf))) {
        activeSectionIndex = i;
        break;
      }
    }

    function selectNodes(activeNodesSide: ActiveNode[], side: 'right' | 'left', sectionIndex: number): ActiveNode[] {
      sections[sectionIndex][side == 'right' ? location.SOURCE : location.TARGET].edges.forEach(row => {
        if (!row)
          return;

        const { source: { handle: _handleS, ...source }, target: { handle: _handleT, ...target } } = row;
        function addNode(condition: ActiveNode, add: ActiveNode) {
          const find = activeNodesSide.some(activeNode => isEqual(activeNode, condition));
          if (!find)
            return;

          activeNodesSide.push(add);
        }

        if (side == 'right') {
          addNode(source, target);
          return;
        }

        addNode(target, source);
      });

      return activeNodesSide;
    }

    const activeNodes: ActiveNode[] = [];
    let activeNodesSide: ActiveNode[] = [leaf];
    // right side of the map
    for (let i = activeSectionIndex; i < sections.length; ++i)
      activeNodesSide.push(...selectNodes(activeNodesSide, 'right', i));

    activeNodes.push(...activeNodesSide);
    activeNodesSide = [leaf];
    // left side of the map
    for (let i = activeSectionIndex; i >= 0; --i) {
      activeNodesSide.push(...selectNodes(activeNodesSide, 'left', i));
    }

    activeNodesSide.shift();
    activeNodes.push(...activeNodesSide);
    activeNodes.forEach(node => {
      if (!allActiveNodes.some(n => isEqual(n, node)))
        allActiveNodes.push(node);
    });
  });

  return allActiveNodes;
}

const ACTIVE_CLASS = 'xm-node-active' as const;
const INACTIVE_CLASS = 'xm-node-inactive' as const;

function setActiveNodes(nodes: SizedObject[], activeIds: ActiveNode[]): SizedObject[] {
  function isNodeActive(node: SizedObject, nest: string[]): [active: boolean, node: SizedObject] {
    if (!('children' in node)) {
      if (activeIds.some(({ type, id }) => isEqual(type, nest) && id === node.id))
        return [true, { ...node, className: ACTIVE_CLASS }];

      return [false, { ...node, className: INACTIVE_CLASS }];
    }

    const newNest = [...nest];
    if (node.type)
      newNest.push(node.type);

    let hasActiveNode = false;
    const children: SizedObject[] = node.children.map(child => {
      const [active, childNew] = isNodeActive(child, newNest);
      if (active)
        hasActiveNode = true;

      return childNew;
    });

    return [hasActiveNode, {
      ...node,
      children,
      className: hasActiveNode ? ACTIVE_CLASS : INACTIVE_CLASS,
    }];
  }

  return nodes.map(node => {
    const [, childNew] = isNodeActive(node, []);
    return childNew;
  });
}

export function getCalcSizer(defaultDimensions: Dimensions, type2section: Record<string, Section>) {
  const { height: baseHeight, width: baseWidth } = defaultDimensions;
  const calcNodeSize = calculateNodeSize(baseHeight, baseWidth);

  function calcSize(obj: Child | GroupChildren, x: number, y: number): SizedObject {
    if (isPort(obj)) {
      const size = calcNodeSize(obj.connectionPoints);
      return {
        ...obj,
        ...size,
        x,
        y
      };
    }

    const { hideBorder, hideLabel } = obj;
    const newChildren = [];
    const size: NodeSize = { height: 0, width: 0 };
    if (hasGroups(obj)) {
      const { groups: _, ...rest } = obj;
      let xAxios = x;
      let yAxios = y;

      const groupsHeight: number[] = [];
      obj.groups.forEach((group, indx) => {
        if (!hideBorder && !indx) {
          size.width += baseHeight;
          xAxios += baseHeight;
        }

        if (!hideLabel && !indx) {
          yAxios += baseHeight;
          size.height += baseHeight;
        }

        const yAxiosCalc = hasChildren(group) && isPort(group.children[0]) ? yAxios + baseHeight : yAxios;
        const newChild = calcSize(group, xAxios, yAxiosCalc);
        newChildren.push(newChild);
        groupsHeight.push(newChild.height);
        size.width += newChild.width;
        xAxios += newChild.width;

        if (type2section[group.type]) {
          const { sectionSize, center } = getSectionSize(type2section[group.type].source.edges, defaultDimensions); // ? demo
          type2section[group.type].spaceBetween = sectionSize;
          type2section[group.type].center = center;
          size.width += sectionSize;
          xAxios += sectionSize;
        }
      });

      let maxHeight = Math.max(...groupsHeight);
      if (!hideBorder) {
        size.width += baseHeight;
        maxHeight += baseHeight;
      }

      maxHeight += baseHeight;

      return {
        ...rest,
        compType: 'group',
        x,
        y,
        children: newChildren,
        width: size.width,
        height: maxHeight
      };
    }

    if (hasChildren(obj)) {
      // device
      if (isPort(obj.children[0])) {
        let yAxios = baseHeight;
        size.width = baseWidth;
        size.height += baseHeight;
        obj.children.forEach(child => {
          const newChild = calcSize(child, x, yAxios);
          yAxios += newChild.height;
          newChildren.push(newChild);
          size.height += newChild.height;
        });

        return {
          ...obj,
          children: newChildren,
          compType: 'device',
          ...size,
          x,
          y
        };
      }

      // other
      let yAxios = y;
      let xAxios = x;
      if (!hideBorder) {
        xAxios += baseHeight;
        size.height += baseHeight;
      }

      if (!hideLabel) {
        yAxios += baseHeight;
        size.height += baseHeight;
      }

      obj.children.forEach((child, indx) => {
        if (indx || !indx && !hideBorder && !hasGroups(child)) {
          if (hasGroups(child)) {
            yAxios += 2 * baseHeight;
            size.height += 2 * baseHeight;
          } else {
            yAxios += baseHeight;
            if (indx < obj.children.length - 1)
              size.height += baseHeight;
          }
        }

        const newChild = calcSize(child, xAxios, yAxios);
        yAxios += newChild.height;
        size.height += newChild.height;
        if (!child.hideBorder && hasChildren(child) && !isPort(child.children[0])) {
          yAxios += baseHeight;
          size.height += baseHeight;
        }

        if (!size.width)
          size.width = hideBorder ? newChild.width : 2 * baseHeight + newChild.width;

        newChildren.push(newChild);
      });

      return {
        ...obj,
        ...size,
        x,
        y,
        children: newChildren,
        compType: 'group',
      };
    }
  }

  return calcSize;
}

interface Label {
  label: string;
  bold: boolean;
}
// returns base width & height of node
export function labelsSizing(data: GroupChildren[]): [data: GroupChildren[], width: number, height: number] {
  let labels: Label[] = [];
  function getLabel(obj: GroupChildren | Child): Label[] {
    if (isPort(obj)) {
      if (obj.label)
        return [{ label: obj.label, bold: false }];

      return [];
    }

    const tmp: Label[] = [{ label: obj.label, bold: true }];
    if (hasChildren(obj)) {
      obj.children.map(ch => { tmp.push(...getLabel(ch)); });
      return tmp;
    }

    obj.groups.forEach(g => { tmp.push(...getLabel(g)); });
    return tmp;
  }

  data.forEach(g => { labels.push(...getLabel(g)); });
  labels = labels.sort((a, b) => b.label.length - a.label.length);
  const mid = Math.floor(labels.length / 2);
  const median = labels.length % 2 !== 0 ? labels[mid].label.length : (labels[mid - 1].label.length + labels[mid].label.length) / 2;
  let max = (40 < median * 2.5) ? 40 : median * 2.5;
  const MIN_LABEL_CHARACTERS = 24 as const;
  if (max < MIN_LABEL_CHARACTERS)
    max = MIN_LABEL_CHARACTERS;

  function checkLabelLength(label: string) {
    if (label.length <= max)
      return label;

    let excess = label.length - max + 3; // three dots
    if (excess % 2)
      excess++;

    let startSlice = (label.length % 2) ? label.length / 2 - 1 : (label.length + 1) / 2 - 1;
    startSlice -= excess / 2;

    return label.slice(0, startSlice) + "..." + label.slice(startSlice + excess, label.length);
  }

  const checkedLabels: Label[] = [];
  function checkLabel(obj: GroupChildren | Child) {
    if (isPort(obj)) {
      if (!obj.label)
        return obj;

      const newLabel = checkLabelLength(obj.label);
      checkedLabels.push({ label: newLabel, bold: false });
      return { ...obj, label: newLabel, longLabel: obj.label };
    }

    const newLabel = checkLabelLength(obj.label);
    checkedLabels.push({ label: newLabel, bold: true });
    if (hasChildren(obj)) {
      const children = obj.children.map(ch => checkLabel(ch));
      return { ...obj, longLabel: obj.label, label: newLabel, children };
    }

    const groups = obj.groups.map(g => checkLabel(g));
    return { ...obj, longLabel: obj.label, label: newLabel, groups };
  }

  const checkedData = data.map(g => checkLabel(g));
  const span = document.createElement("span");
  span.style.font = document.body.style.font;
  span.style.fontSize = fontSize + "px";
  span.style.height = 'auto';
  span.style.width = 'auto';
  span.style.position = 'absolute';
  span.style.whiteSpace = 'no-wrap';
  document.body.appendChild(span);

  let maxWidth = 0;
  checkedLabels.forEach(label => {
    span.textContent = label.label;
    span.style.fontWeight = label.bold ? 'bold' : 'normal';

    const width = span.offsetWidth;
    if (width > maxWidth)
      maxWidth = width;
  });

  const width = maxWidth + fontSize; // + fontSize => left padding
  const height = Math.ceil(span.offsetHeight) * 1.1; // coefficient for bigger base height
  document.body.removeChild(span);
  return [checkedData, width, height % 2 ? height + 1 : height]; // edge connection point should be in the middle
}

export const setDefaultDimensions = (baseWidth: number, baseHeight: number, fSize = fontSize): Dimensions => ({
  width: baseWidth,
  height: baseHeight,
  fontSize: fSize,
  edgeGap: baseHeight,
  gapBetweenSides: baseHeight / 2,
  widthOfStartLine: baseHeight,
});

// Returns size between two columns. Excluding border box spaceis, spel
export function getSectionSize(edgesOrder: EdgeMap[], defaultDimensions: Dimensions) {
  const bents: BentsHistory = {
    left: [],
    right: [],
  };

  edgesOrder.forEach(order => {
    void calculateBent(bents, order, defaultDimensions);
  });

  let left: number, right: number;
  const leftBents = bents.left.map(l => l.bentNum);
  if (leftBents.length)
    left = Math.max(...leftBents) + 1;

  const rightBents = bents.right.map(l => l.bentNum);
  if (rightBents.length)
    right = Math.max(...rightBents) + 1;

  if (!right)
    right = 0;

  if (!left)
    left = 0;

  let bentsNum = left + right;
  if (bentsNum)
    bentsNum++;

  const sectionSize = (bentsNum || 1) * defaultDimensions.edgeGap;
  let center = left * defaultDimensions.edgeGap + defaultDimensions.edgeGap / 2 || defaultDimensions.edgeGap * 1.5;
  if (!bentsNum)
    center = defaultDimensions.edgeGap / 2;

  return { sectionSize, center };
}

const fontSize = (function () {
  const select = document.querySelector('body');
  const style = getComputedStyle(select);
  const sizeText = style.getPropertyValue('font-size');
  const size = sizeText.replace(/\D/g, "");
  if (size)
    return +size;

  return 12; // safety brake, no particular reason for 12
})();

export type Section = Record<Location, {
  edges: EdgeMap[];
  borderBoxCounter: number;
  shiftXByBorderModifier: number;
}> & {
  spaceBetween: number;
  center: number;
};


export type EdgeMap = Record<Location, ConnectionPoint> & {
  disabled: boolean;
  label: EdgeLabel,
  position: Record<Location, number>;
};

export interface ConnectionPoint {
  type: string[];
  id: string;
  handle: number;
  path?: Path[];
}

export type EdgeLabel = Record<Location, string> & {
  utilization?: number;
  isWwn: boolean;
};

export interface Order {
  type: string;
  nest: string[];
  children?: Order[];
};

type LeafLocationCounter = Record<string, Count>;
export type Count = Record<Location, number>;


export function processApiData({ groups: groupsProps, connections }: TopologyBox, layout: Layer[]): { sections: Section[], processData: GroupChildren[], type2section: Record<string, Section>; } {
  let groups = structuredClone(groupsProps).map(g => ({ ...g, hideBorder: true }));
  const liftConnections = (ids: string[], type: string, replaceId: string, replaceType?: string) => {
    const grouped = new Map<string, TopologyConnection>();
    const idSet = new Set(ids);
    const keys = [
      ['destinationType', 'destinationId'],
      ['sourceType', 'sourceId'],
    ] as const;

    console.tag('LIFT', 'Lifting connections:', { ids, type, replaceId, replaceType });
    let anyConnLifted = false;
    for (const original of connections) {
      let conn = original;
      for (const [location, id] of keys) {
        if (conn[location] === type && idSet.has(conn[id])) {
          anyConnLifted = true;
          conn = {
            ...conn,
            [location]: replaceType ?? conn[location],
            [id]: replaceId,
          };
          break;
        }
      }

      const key = conn.sourceId + "|" + conn.destinationId + "|" + conn.sourceType + "|" + conn.destinationType + "|" + conn.isWwn;
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, { ...conn });
        continue;
      }

      if (conn.isWwn) {
        const a = existing.percent ?? 0;
        const b = conn.percent ?? 0;
        existing.percent = (a + b) / 2;
      }
    }

    connections = [...grouped.values()];
    return anyConnLifted;
  };

  const layoutFull = groups.map(g => getLayer(g));
  const findLeafObj = (leaves: Layer[], type: string) => leaves.find((l): l is Exclude<Layer, string> => typeof l !== 'string' && l.type === type);

  // Collect all types from a group tree, including deeply nested
  function collectGroupTypes(group: TopologyGroup, out = new Set<string>()): Set<string> {
    out.add(group.type);
    for (const child of group.children)
      if ('groups' in child && child.groups)
        child.groups.forEach(g => collectGroupTypes(g, out));

    return out;
  }

  // Bridge connections through removed types: lpar→cna + cna→vlan ==> lpar→vlan
  function bridgeConnections(removed: Set<string>): void {
    const surviving: TopologyConnection[] = [];
    const removedConns: TopologyConnection[] = [];
    for (const conn of connections)
      (removed.has(conn.sourceType) || removed.has(conn.destinationType) ? removedConns : surviving).push(conn);

    // Index removed connections by both IDs for chain traversal
    const byId = new Map<string, TopologyConnection[]>();
    for (const conn of removedConns) {
      for (const id of [conn.sourceId, conn.destinationId]) {
        const list = byId.get(id);
        if (list)
          list.push(conn);
        else
          byId.set(id, [conn]);
      }
    }

    // Follow chain from each boundary connection until reaching a surviving type
    const bridged: TopologyConnection[] = [];
    const visited = new Set<string>();

    function follow(origin: TopologyConnection, survId: string, survType: string, remId: string): void {
      const key = `${survId}-${remId}`;
      if (visited.has(key))
        return;

      visited.add(key);
      for (const next of byId.get(remId) ?? []) {
        if (next === origin)
          continue;

        const isSource = next.destinationId === remId;
        const otherId = isSource ? next.sourceId : next.destinationId;
        const otherType = isSource ? next.sourceType : next.destinationType;
        if (!removed.has(otherType)) {
          bridged.push({
            ...origin,
            sourceId: survId, sourceType: survType,
            destinationId: otherId, destinationType: otherType,
            percent: origin.isWwn && next.isWwn ? (origin.percent + next.percent) / 2 : origin.percent,
          });
        } else {
          follow(origin, survId, survType, otherId);
        }
      }
    }

    for (const conn of removedConns) {
      if (removed.has(conn.sourceType) && removed.has(conn.destinationType))
        continue;

      const [survId, survType, remId] = removed.has(conn.sourceType) ? [conn.destinationId, conn.destinationType, conn.sourceId] : [conn.sourceId, conn.sourceType, conn.destinationId];
      follow(conn, survId, survType, remId);
    }

    // Deduplicate (direction-agnostic) and drop self-references
    const seen = new Set<string>();
    connections = [...surviving, ...bridged].filter(conn => {
      if (conn.sourceId === conn.destinationId && conn.sourceType === conn.destinationType)
        return false;

      const key = [conn.sourceId, conn.destinationId].sort().join('|') + '|' + [conn.sourceType, conn.destinationType].sort().join('|');

      return seen.has(key) ? false : (seen.add(key), true);
    });
  }

  // Remove groups missing from layout, bridge their connections to neighbors
  function pruneMissingBranches(item: TopologyItem, fullLeaves: Layer[], targetLeaves: Layer[]): void {
    if (!('groups' in item) || !item.groups)
      return;

    // Collect target types from both object leaves and string leaves that match actual group types
    const dataGroupTypes = new Set<string>(item.groups.map(g => g.type));
    const targetTypes = new Set<string>();
    for (const leaf of targetLeaves) {
      const type = typeof leaf === 'string' ? leaf : leaf.type;
      // String leaves matching a real group type are group references, not depth terminators
      if (typeof leaf !== 'string' || dataGroupTypes.has(type))
        targetTypes.add(type);
    }

    // Schema only applies if there's overlap with actual data
    const hasOverlap = [...targetTypes].some(t => dataGroupTypes.has(t));
    const removed = new Set<string>();
    if (targetTypes.size > 0 && hasOverlap)
      for (const group of item.groups)
        if (!targetTypes.has(group.type))
          collectGroupTypes(group, removed);

    if (!removed.size)
      return;

    item.groups = item.groups.filter(g => !removed.has(g.type));
    bridgeConnections(removed);

    for (const group of item.groups) {
      const fullLeaf = findLeafObj(fullLeaves, group.type);
      const targetLeaf = findLeafObj(targetLeaves, group.type);
      if (fullLeaf && targetLeaf)
        group.children.forEach(child => pruneMissingBranches(child, fullLeaf.nest, targetLeaf.nest));
    }
  }

  for (const group of groups) {
    const fullLeaf = findLeafObj(layoutFull, group.type);
    const targetLeaf = findLeafObj(layout, group.type);
    if (fullLeaf && targetLeaf)
      group.children.forEach(child => pruneMissingBranches(child, fullLeaf.nest, targetLeaf.nest));
  }

  const isNestLevelFinal = (active: string[]): boolean => {
    const traverse = (nest: Layer[], remaining: string[]): boolean => {
      if (!remaining.length)
        return false;

      const [type, ...rest] = remaining;
      for (const n of nest) {
        if (typeof n === 'string') {
          if (n === type && rest.length === 0)
            return true;

          continue;
        }

        if (n.type === type) {
          if (rest.length === 0)
            return !n.nest?.length;

          return traverse(n.nest, rest);
        }
      }

      return false;
    };

    return traverse(layout, active);
  };

  /** Lift connections for childIds and collapse obj into a single-child wrapper. Returns undefined if no connections were lifted. */
  function collapseWithLeaf(obj: TopologyGroup | TopologyItem, childIds: string[], type: string, id: string, leaf: TopologyItem, replaceType?: string): TopologyItem | undefined {
    if (!liftConnections(childIds, type, id, replaceType))
      return;

    const { children: _, ...rest } = obj;
    return { ...rest, id, children: [leaf] };
  }

  function liftDevice(obj: TopologyGroup | TopologyItem, active: string[], parentId?: string): TopologyGroup | TopologyItem | undefined {
    const leafPath = isGroupGuard(obj)
      ? [...active, obj.type, LEAF_TYPE]
      : [...active, LEAF_TYPE, LEAF_TYPE];

    if (isNestLevelFinal(leafPath))
      return obj;

    const id = isGroupGuard(obj) ? `${obj.type}-${parentId}` : obj.id;
    const type = isGroupGuard(obj) ? obj.type : active[active.length - 1];
    const { label } = obj;
    return collapseWithLeaf(obj, obj.children.map(ch => ch.id), type, id, { id, label });
  }

  function liftGroup(obj: TopologyGroup, active: string[], aggregate: boolean, parentId?: string): TopologyGroup | TopologyItem | undefined {
    const newActive = [...active, obj.type];
    const agg = aggregate || isNestLevelFinal(newActive);

    if (!agg) {
      const children = obj.children
        .map(child => liftLeafs(child, newActive, isNestLevelFinal(newActive)))
        .filter((ch): ch is TopologyItem => !!ch && !isGroupGuard(ch));

      return children.length ? { ...obj, children } : undefined;
    }

    const { children } = obj;
    children.forEach(ch => liftLeafs(ch, newActive, agg));

    const id = `${obj.type}-${parentId}`;
    return collapseWithLeaf(obj, children.map(ch => ch.id), newActive[newActive.length - 1], id, { label: obj.label, id });
  }

  function liftItemChildren(obj: TopologyItem, active: string[], agg: boolean): TopologyItem | undefined {
    const { children } = obj;
    if (!children)
      return;

    if (!agg) {
      const items = children.map(ch => liftLeafs(ch, active, agg, obj.id)).filter((ch): ch is TopologyItem => !!ch);
      return items.length ? { ...obj, children: items } : undefined;
    }

    children.forEach(ch => liftLeafs(ch, active, agg, obj.id));
    return collapseWithLeaf(obj, children.map(ch => ch.id), active[active.length - 1], obj.id, { ...obj, id: obj.id });
  }

  function liftItemGroups(obj: TopologyItem, active: string[], agg: boolean): TopologyItem | undefined {
    const { groups } = obj;
    if (!groups)
      return;

    if (!agg) {
      const items = groups.map(ch => liftLeafs(ch, active, agg, obj.id)).filter((ch): ch is TopologyGroup => !!ch);
      return items.length ? { ...obj, groups: items } : undefined;
    }

    // Remove inter-group connections (between adjacent groups)
    for (let j = 0; j < groups.length - 1; j++) {
      const sourceType = groups[j].type;
      const targetType = groups[j + 1].type;
      connections = connections.filter(conn =>
        !(conn.destinationType == sourceType && conn.sourceType == targetType ||
          conn.destinationType == targetType && conn.sourceType == sourceType)
      );
    }

    const first = groups[0];
    const last = groups[groups.length - 1];
    liftLeafs(first, active, agg, obj.id);
    liftLeafs(last, active, agg, obj.id);

    const parentType = active[active.length - 1];
    const liftLeft = liftConnections([`${first.type}-${obj.id}`], first.type, obj.id, parentType);
    const liftRight = liftConnections([`${last.type}-${obj.id}`], last.type, obj.id, parentType);

    if (!liftLeft && !liftRight)
      return;

    const { groups: _, ...restObj } = obj;
    return { ...restObj, children: [{ ...restObj, id: obj.id }] };
  }

  // When aggregate=true, a parent level already matched isNestLevelFinal,
  // so all descendants below it should be aggregated (lifted) into that parent.
  // Processing runs bottom-up: leaf nodes are resolved first.
  function liftLeafs(obj: TopologyGroup | TopologyItem, active: string[] = [], aggregate = false, parentId?: string): TopologyGroup | TopologyItem | undefined {
    if (isDevice(obj))
      return liftDevice(obj, active, parentId);

    if (isGroupGuard(obj))
      return liftGroup(obj, active, aggregate, parentId);

    const agg = aggregate || isNestLevelFinal([...active, LEAF_TYPE]);
    return 'groups' in obj
      ? liftItemGroups(obj, active, agg)
      : liftItemChildren(obj, active, agg);
  }

  groups = groups.map(group => liftLeafs(group)).filter((g): g is (typeof groups)[number] => !!g);

  console.tag('LIFT', "lifted data", groups, connections, layout);

  // ? Right now, the connection between destinationType and sourceType does not ensure that the type property remains unique across nested groups.
  // ? As a result, the same nested type may occur under different parent types.
  function getOrderMap(data: TopologyGroup | TopologyItem, order: Order[] = [], nest: string[] = []) {
    if (isGroupGuard(data))
      return getOrderMap(data.children[0], order, [...nest, data.type]);

    if ('groups' in data) {
      data.groups.forEach(group => {
        order = getOrderMap(group, order, nest);
      });

      return order;
    }

    if (!order.map(clm => clm.type).includes(nest[nest.length - 1]))
      order.push({ type: nest[nest.length - 1], nest });

    return order;
  }

  const deviceLookup = new Map(
    groups.map(g => [g.type, buildGroupDeviceLookup(g)])
  );

  const order: Order[] = getOrderMap({ id: 'root', label: 'root', groups });
  console.tag('PROCESS', "ORDER:", order);

  const leafLocationCounter: LeafLocationCounter = {};
  const leafLocationCounterBySection: SectionDetail[] = []; // makeEdgeSectionMap help var
  let activeConns = [...connections];
  let nextRunConns: TopologyConnection[] = [];
  for (let indx = 0; indx < order.length - 1; indx++) { // last order index doesn`t have target side => -1
    nextRunConns = [];

    const sourceType = order[indx].type;
    const targetType = order[indx + 1].type;

    const section: SectionDetail = {
      source: { type: sourceType, nest: order[indx].nest },
      target: { type: targetType, nest: order[indx + 1].nest },
      conns: {},
    };

    const groupWithDeviceSource = groups.find(g => g.type === order[indx].nest[0]);
    const groupWithDeviceTarget = groups.find(g => g.type === order[indx + 1].nest[0]);
    activeConns.forEach(conn => {
      if (!(
        (conn.sourceType === sourceType || conn.destinationType === sourceType) &&
        (conn.sourceType === targetType || conn.destinationType === targetType)
      )) {
        nextRunConns.push(conn);
        return;
      }

      let [source, target] = conn.sourceType == sourceType ? [conn.sourceId, conn.destinationId] : [conn.destinationId, conn.sourceId];

      /**
       * The sourceDevice/targetDevice is required only in parent mode. In children mode, it serves as a protection mechanism against incorrect BE data.
      */

      // slower version? => const sourceDevice = getDeviceFromLeafId(groupWithDeviceSource, source);
      const sourceDevice = deviceLookup.get(groupWithDeviceSource.type)?.get(source);
      if (!sourceDevice) {// no device with child id
        console.tag('WARNING', "Wrong connection [source]: ", source, { groupWithDeviceSource, conn });
        return;
      }

      // slower version? => const targetDevice = getDeviceFromLeafId(groupWithDeviceTarget, target);
      const targetDevice = deviceLookup.get(groupWithDeviceTarget.type)?.get(target);
      if (!targetDevice) {// no device with child id
        console.tag('WARNING', "Wrong connection [target]: ", target, { groupWithDeviceTarget, conn });
        return;
      }

      let increaseOnlyUtil = false;
      // if (mode == 'parent') {
      //   const getLocation = (device: DeviceRef) => 'id' in device.item ? device.item.id : device.nestId.join('&');
      //   source = getLocation(sourceDevice);
      //   target = getLocation(targetDevice);
      //   increaseOnlyUtil = section.conns[source]?.items.some(id => id === target);
      // }

      if (section.conns[source]) {
        if (section.conns[source].isWwn && section.conns[source].utilization !== null)
          section.conns[source].utilization = (section.conns[source].utilization + conn.percent) / 2;

        if (increaseOnlyUtil)
          return;

        section.conns[source].items.push(target);
      } else {
        section.conns[source] = {
          items: [target],
          isWwn: conn.isWwn,
          utilization: conn.isWwn ? conn.percent : null
        };
      }

      [[location.SOURCE, source], [location.TARGET, target]].forEach(([location, id]) => {
        if (leafLocationCounter.hasOwnProperty(id)) {
          leafLocationCounter[id][location] += 1;
        } else {
          leafLocationCounter[id] = {
            source: 0,
            target: 0,
            [location]: 1,
          };
        }
      });
    });

    leafLocationCounterBySection.push(section);
    activeConns = nextRunConns;
  }
  let processData = toGroupsChildren(groups, { ...leafLocationCounter });

  console.tag('SORT', "parms:", { processData, connections, order });
  sortByIntersection(processData, connections, order);
  console.tag('SORT', processData);
  interface BoxCounter {
    count: number;
    paths: string[][]; // snapshot of box
  }

  // TODO: might be better to merge with func rowsMap
  function countBoxBorder(obj: GroupChildren | Child, nest: string[], path: string[] = [], borderBoxCounter?: BoxCounter,): BoxCounter {
    console.tag('EDGE_ROWS', `COUNT BOX BORDER: ${nest.join(" - ")} | ${path.join(" - ")}`, { obj });
    if (!obj)
      return;

    if (!borderBoxCounter) {
      borderBoxCounter = {
        count: 0,
        paths: []
      };
    }

    if (hasGroups(obj)) {
      const level = nest[0];
      const group = obj.groups.find(g => g.type == level);
      const newNest = nest.length > 1 ? nest.slice(1) : nest;

      if (!obj.hideBorder) {
        borderBoxCounter.count++;
        borderBoxCounter.paths.push([...path]);
      }

      path.push(level);

      return countBoxBorder(group, newNest, path, borderBoxCounter);
    }

    if (hasChildren(obj)) {
      // device
      if (isPort(obj.children[0])) {
        if (!isEqual(borderBoxCounter.paths[borderBoxCounter.paths.length - 1], path))
          borderBoxCounter.paths.push([...path]);

        return borderBoxCounter;
      }

      if (!obj.hideBorder) {
        borderBoxCounter.count++;
        borderBoxCounter.paths.push([...path]);
      }

      path.push('array');
      for (const child of obj.children) {
        const found = countBoxBorder(child, nest, path, borderBoxCounter);
        if (found)
          return found;
      }
    }
  }

  function getSideConnMap(nest: Record<Location, string[]>, type: Location): [...ReturnType<typeof rowsMap<EdgeMap>>, borderBoxCounter: number, shiftXBorderModifier: number] {
    const [mainNest, secondaryNest] = type == location.SOURCE ? [nest.source, nest.target] : [nest.target, nest.source];
    const nestTmp = [...mainNest];
    const firstLevel = nestTmp.shift();
    const group = processData.find(g => g.type == firstLevel);
    console.tag('EDGE_ROWS', `COUNT BOX BORDER: ${nestTmp.join(" - ")} [${firstLevel}]`, { group });
    const borderBoxCounterMain = countBoxBorder(group, [...nestTmp], [firstLevel]);
    const shiftXBorderModifier = borderBoxCounterMain.count;
    if (firstLevel === secondaryNest[0]) {
      const nestTmpSec = [...secondaryNest];
      const firstLevelSec = nestTmpSec.shift();
      const groupSecon = processData.find(g => g.type == firstLevelSec);
      console.tag('EDGE_ROWS', `COUNT BOX BORDER: ${nestTmpSec.join(" - ")} [${firstLevelSec}]`, { groupSecon });
      const borderBoxCounterSecondary = countBoxBorder(groupSecon, [...nestTmpSec], [firstLevelSec]);
      for (let i = 0; i < borderBoxCounterMain.paths.length; i++) {
        if (!borderBoxCounterMain.paths[i].every((path, indx) => { return path == borderBoxCounterSecondary.paths[i][indx]; }))
          break;

        borderBoxCounterMain.count--;
      }
    }

    const addRowConnBasic: AddRowConnFunc<EdgeMap> = (type, rowIndx, locationRef, obj) => {
      const { path: _, ...location } = locationRef; // when locationRef contains path, node select break
      return {
        disabled: false,
        position: {
          source: undefined,
          target: undefined,
          [type]: rowIndx
        },
        source: undefined,
        target: undefined,
        label: {
          isWwn: false,
          source: undefined,
          target: undefined,
          [type]: obj.wwn || obj.longLabel
        },
        [type]: location
      };
    };
    const map: EdgeMap[] = [];
    console.tag('EDGE_ROWS', `ROWS FOR EDGE: ${nestTmp.join(" - ")} [${type}]`,);

    return [...rowsMap<EdgeMap>(group, nestTmp, [firstLevel], [], map, type, addRowConnBasic), borderBoxCounterMain.count, shiftXBorderModifier];
  }

  //TODO: make section map better
  const type2section: Record<string, Section> = {};

  const sections: Section[] = leafLocationCounterBySection.map(({
    source: { nest: sourceNest },
    target: { nest: targetNest },
    conns
  }): Section => {
    const [source, sourceId2label, sBorderBoxCounter, shiftXBorderModifierSource] = getSideConnMap({ source: sourceNest, target: targetNest }, location.SOURCE);
    const [target, targetId2label, tBorderBoxCounter, shiftXBorderModifierTarget] = getSideConnMap({ source: sourceNest, target: targetNest }, location.TARGET);
    const id2label = { ...sourceId2label, ...targetId2label }; // for sorting

    // make both arrays same lenght
    if (source.length > target.length) {
      const tLength = target.length;
      for (let add = 1; add <= source.length - tLength; add++)
        target.push(undefined);
    } else if (source.length < target.length) {
      const sLength = source.length;
      for (let add = 1; add <= target.length - sLength; add++)
        source.push(undefined);
    }

    let connectPorts: ({
      id: string;
      label: string;
      row: number;
    } & Pick<EdgeLabel, "isWwn" | "utilization">)[];

    let lastConnectingPort: string;
    for (const row of source) {
      if (!row)
        continue;

      const id = row.source.id;
      if (id !== lastConnectingPort) {
        connectPorts = conns[id].items.map(idItem => ({
          ...id2label[idItem],
          id: idItem,
          isWwn: conns[id].isWwn,
          utilization: conns[id].utilization
        })).sort((a, b) => a.row - b.row); // connect first targets with lower row position number

        lastConnectingPort = id;
      }

      const connectTo = connectPorts.shift();
      const targetRow = target.find(row => row?.target.id === connectTo.id && !row.source);

      function connect(row: EdgeMap, oppositeSideKey: Location, oppositeSide: EdgeMap) {
        row.position = { ...row.position, [oppositeSideKey]: oppositeSide.position[oppositeSideKey] };
        row[oppositeSideKey] = oppositeSide[oppositeSideKey];
        row.label = {
          ...row.label,
          isWwn: connectTo.isWwn,
          [oppositeSideKey]: oppositeSide.label[oppositeSideKey],
          utilization: Number.isInteger(connectTo.utilization) ? connectTo.utilization : Math.round(connectTo.utilization * 100) / 100,
        };
      }

      // Connect TARGET side info to SOURCE site
      connect(row, location.TARGET, targetRow);

      // Connect SOURCE side info to TARGET site
      connect(targetRow, location.SOURCE, row);

      if (targetRow.label.isWwn) {
        targetRow.label.source = row.label.source;
        row.label.target = targetRow.label.target;
      }
    }

    const section: Section = {
      spaceBetween: undefined,
      center: undefined,
      source: {
        edges: source,
        borderBoxCounter: sBorderBoxCounter,
        shiftXByBorderModifier: shiftXBorderModifierSource,
      },
      target: {
        edges: target,
        borderBoxCounter: tBorderBoxCounter,
        shiftXByBorderModifier: shiftXBorderModifierTarget,
      },
    };

    let typeOfSection = sourceNest[sourceNest.length - 1];
    if (sourceNest.length > targetNest.length)
      typeOfSection = sourceNest[targetNest.length - 1];

    type2section[typeOfSection] = section;

    return section;
  });

  console.tag('PROCESS', { processData, sections, type2section });
  return { processData, sections, type2section };
}

export function toGroupsChildren(groups: TopologyGroup[], leafLocationCounter: LeafLocationCounter): GroupChildren[] {
  let firstLevelGroupChildrenLabel: string; // TODO: Not the best way, potential side effects. Do it better, then using outside var!
  const makeLeaf = (obj: TopologyItem, keepRest = true) => {
    const connectionPoints = leafLocationCounter[obj.id];
    if (!connectionPoints) {
      console.tag('WARNING', "Data integrity problem! Child with the same ID as another one or a child without a connection.", { obj });
      return undefined;
    }

    delete leafLocationCounter[obj.id];
    const rest = keepRest ? obj.wwn !== obj.id ? { wwn: obj.wwn, label: obj.label, url: obj.url } : { label: obj.label, url: obj.url } : {};
    return {
      ...rest,
      longLabel: obj.label,
      id: obj.id,
      connectionPoints,
    };
  };

  function jsonFormObj(obj: TopologyGroup | TopologyItem, parent?: TopologyGroup | TopologyItem) {
    if (isLeaf(obj) && 'id' in obj)
      return makeLeaf(obj);

    if (isGroupGuard(obj)) {
      const rest = !parent ? { id: obj.type } : isGroupGuard(parent) ? { id: `${obj.type}-${parent.label}`, subsystem: true } : { id: `${obj.type}-${parent.id}`, subsystem: true };
      // sort children
      const newChildren = obj.children.sort((a, b) => GLOB.naturalSort(a.label, b.label)).map(ch => jsonFormObj(ch, obj)).filter(ch => ch);
      if (!newChildren.length)
        return undefined;

      return { ...rest, ...obj, children: newChildren };
    }

    const nestProp: keyof TopologyItem = 'groups' in obj ? 'groups' : 'children'; // keyof TopologyItem => just to ensure keys exists in interface
    // sort children
    const { childrenLabel, ...rest } = obj;
    function findChildrenLabel(item: TopologyItem) {
      if (item.childrenLabel && item.children[0].id !== item.id)
        return item.childrenLabel;

      if (item.children)
        return findChildrenLabel(item.children[0]);
    }

    firstLevelGroupChildrenLabel = findChildrenLabel(obj);
    let newNest: unknown[] = [];
    if (nestProp == 'children') {
      if (isDevice(obj) && obj.children[0].id == obj.id) {
        return {
          ...obj,
          children: [makeLeaf(obj.children[0], false)]
        };
      }

      newNest = obj[nestProp].sort((a, b) => GLOB.naturalSort(a.label, b.label)).map(ch => jsonFormObj(ch, obj)).filter(ch => ch);
    } else {
      newNest = obj[nestProp].map(ch => jsonFormObj(ch, obj)).filter(ch => ch);
    }

    if (!newNest.length)
      return undefined;

    return { ...rest, [nestProp]: newNest, id: obj.id };
  }

  return groups.map(g => {
    firstLevelGroupChildrenLabel = undefined;
    const group = jsonFormObj(g) as GroupChildren;

    if (firstLevelGroupChildrenLabel) {
      const tmpLabel = group.label;
      group.treeNodeLabel = `${tmpLabel}/${firstLevelGroupChildrenLabel}`;
      group.label = `${tmpLabel}/${firstLevelGroupChildrenLabel}`;
    }

    return group;
  }).filter(ch => ch);
}

export const isGroupGuard = (obj: TopologyGroup | TopologyItem): obj is TopologyGroup => (obj as TopologyGroup).type !== undefined;
export const isLeaf = (obj: TopologyGroup | TopologyItem) => (obj as TopologyItem).groups == undefined && obj.children == undefined && (obj as TopologyItem).id !== undefined;
export const isDevice = (obj: TopologyGroup | TopologyItem) => obj.children != undefined && isLeaf(obj.children[0]);
export interface DeviceRef { item: TopologyItem | TopologyGroup, nestId: string[]; };

function buildGroupDeviceLookup(group: TopologyGroup) {
  const index = new Map<string, DeviceRef>();

  function walk(obj: TopologyGroup | TopologyItem, nestId: string[]) {
    if (isDevice(obj)) {
      const objId = 'id' in obj ? obj.id : obj.type;
      const newNest = [...nestId, objId];

      for (const ch of obj.children)
        index.set(ch.id, { item: obj, nestId: newNest });

      return;
    }

    if (isGroupGuard(obj)) {
      for (const child of obj.children)
        walk(child, [...nestId, obj.type]);

      return;
    }

    const nestProp: keyof TopologyItem = 'groups' in obj ? 'groups' : 'children';
    const newNestId = [...nestId, obj.id];
    for (const child of obj[nestProp])
      walk(child, newNestId);
  }

  walk(group, []);
  return index;
}

interface PathWithChildren {
  indx: number;
  id: string;
  parent: GroupChildren | Child;
}

type Path = string | PathWithChildren;
type AddRowConnFunc<T> = (type: Location, rowIndx: number, locationRef: { id: string, handle: number, type: string[]; path: Path[]; }, obj?: BaseChild<Object>) => T;
type Id2Label = Record<string, { label: string; row: number; }>;

export function rowsMap<T>(
  obj: GroupChildren | Child,
  nest: string[], // What is needed
  typeNest: string[], // Where is obj located
  path: Path[],
  map: (T | undefined)[],
  type: Location,
  addRowConn: AddRowConnFunc<T>,
  id2label: Id2Label = {},
  parentRefAndSelfIndx?: Omit<PathWithChildren, 'id'>,
  debugPrint = true,
): [map: (T | undefined)[], id2label: Id2Label] {
  const tNest = [...typeNest];
  let newPath = [...path];
  if ('type' in obj)
    newPath.push(obj.type);
  else if (parentRefAndSelfIndx?.parent.id != obj.id)
    newPath.push({
      ...parentRefAndSelfIndx,
      id: obj.id
    });

  if (isPort(obj)) {
    if (!(obj.id in id2label))
      id2label[obj.id] = { label: obj.label || obj.longLabel, row: map.length };

    const maxHandle = obj.connectionPoints.source > obj.connectionPoints.target ? obj.connectionPoints.source : obj.connectionPoints.target;
    const connectable = obj.connectionPoints[type];
    for (let handle = 0; handle < maxHandle; handle++) {
      console.tag('EDGE_ROWS', `ROW: ${map.length + 1} => port (HANDLE ${handle} ${obj.label}`, { obj });

      if (handle >= connectable) {
        map.push(undefined);
        continue;
      }

      map.push(addRowConn(type, map.length, {
        id: obj.id,
        handle,
        type: tNest,
        path: newPath
      }, obj));
    }

    return [map, id2label];
  }

  const addEmptyRow = () => map.push(undefined);

  // 1. Vertical group
  if (hasChildren(obj)) {
    // 1.1 Device
    if (isPort(obj.children[0])) {
      addEmptyRow(); // header
      console.tag('EDGE_ROWS', `ROW: ${map.length} => header (DEVICE ${obj.label})`, { obj }, debugPrint);
      obj.children.forEach((child, indx) => {
        [map, id2label] = rowsMap<T>(child, nest, tNest, newPath, map, type, addRowConn, id2label, { parent: obj, indx });
      });

      return [map, id2label];
    }

    // 1.2 Children are Devices / 1.3 Children are Horizontal groups / 1.4 Children are Vertical groups
    addEmptyRow(); // header
    console.tag('EDGE_ROWS', `ROW: ${map.length} => header (CHILDREN ${obj.label})`, { obj }, debugPrint);

    if (!obj.hideBorder && hasChildren(obj.children[0]) && isPort(obj.children[0].children[0])) {
      addEmptyRow(); // border start
      console.tag('EDGE_ROWS', `ROW: ${map.length} => border start (CHILDREN ${obj.label})`, { obj }, debugPrint);
    }

    obj.children.forEach((child, indx) => {
      [map, id2label] = rowsMap<T>(child, nest, tNest, newPath, map, type, addRowConn, id2label, { parent: obj, indx });
      if (indx != obj.children.length - 1) {
        addEmptyRow(); // space between
        console.tag('EDGE_ROWS', `ROW: ${map.length} => space between (CHILDREN ${obj.label})`, { child }, debugPrint);
      }
    });

    if (!obj.hideBorder) {
      addEmptyRow(); // border end
      console.tag('EDGE_ROWS', `ROW: ${map.length} => border end (CHILDREN ${obj.label})`, { obj }, debugPrint);
    }

    return [map, id2label];
  }

  // ! Horizontal group with Horizontal groups as children is not supported
  // 2. Horizontal group

  const indexOfActiveGroup = obj.groups.map(g => g.type).indexOf(nest[0]);
  const group = obj.groups[indexOfActiveGroup];
  tNest.push(nest[0]);
  const newNest = nest.length > 1 ? nest.slice(1) : nest;

  addEmptyRow(); // header
  console.tag('EDGE_ROWS', `ROW: ${map.length} => header (GROUP ${obj.label})`, { obj }, debugPrint);

  if (!obj.hideBorder && hasChildren(group) && isPort(group.children[0])) {
    addEmptyRow(); // border start
    console.tag('EDGE_ROWS', `ROW: ${map.length} => border start (GROUP ${obj.label})`, { obj }, debugPrint);
  }

  const sizes = obj.groups.map(g => {
    let countFirstLine = hasChildren(g) && isPort(g.children[0]) ? 1 : 0;
    return groupSizeCount(g) + countFirstLine;
  });

  const biggest = Math.max(...sizes);
  const activeGroupSize = sizes[indexOfActiveGroup];
  const numOfEmptyRowsToMatchBiggestGroup = biggest - activeGroupSize;

  const tmp = rowsMap<T>(group, newNest, tNest, newPath, map, type, addRowConn, id2label);
  for (let i = 0; i < numOfEmptyRowsToMatchBiggestGroup; i++) {
    addEmptyRow();
    console.tag('EDGE_ROWS', `ROW: ${map.length} => biggest group (GROUP ${obj.label})`, { obj, sizes }, debugPrint);
  }

  if (!obj.hideBorder) {
    addEmptyRow(); // border end
    console.tag('EDGE_ROWS', `ROW: ${map.length} => border end (GROUP ${obj.label})`, { obj }, debugPrint);
  }

  return tmp;
}

// for rowsMap func
function groupSizeCount(obj: GroupChildren | Child): number {
  if (isPort(obj)) // Port
    return obj.connectionPoints.source < obj.connectionPoints.target ? obj.connectionPoints.target : obj.connectionPoints.source;

  let count = 0;
  // 1. Vertical group
  if (hasChildren(obj)) {
    // 1.1 Device
    if (isPort(obj.children[0])) {
      count++; // header
      obj.children.forEach(ch => { count += groupSizeCount(ch); });

      return count;
    }

    // 1.2 Children are Devices / 1.3 Children are Horizontal groups / 1.4 Children are Vertical groups
    // ! 1.4 unsupported globally
    count++; // header

    //BORDER STARTl: Device has empty row above itself, others types same space use for header so they will account that row them self.
    if (hasChildren(obj.children[0]) && isPort(obj.children[0].children[0]))
      count++;

    obj.children.forEach(ch => {
      count += groupSizeCount(ch) + 1; // child size + space between/border end
    });

    return count;
  }

  // ! Horizontal group with Horizontal groups as children is not supported
  // 2. Horizontal group
  count++; // header

  // find biggest (number of rows) child of horizontal group
  const sizedChildren = obj.groups.map(g => {
    // 2.1 Child as a Device / Child as a Vertical group
    // Device has empty row above itself, others types same space use for header so they will account that row them self.
    let gCount = hasChildren(g) && isPort(g.children[0]) ? 1 : 0;
    gCount += groupSizeCount(g); // child size

    return gCount;
  });

  const biggest = Math.max(...sizedChildren);
  count++; // border end
  return biggest + count;
}

export function getLayer(obj: TopologyGroup | TopologyItem, type?: string): Layer {
  if (isGroupGuard(obj)) {
    type = obj.type;
    if (isDevice(obj))
      return { type, nest: [LEAF_TYPE] };
  } else if ('groups' in obj) {
    return { type, nest: obj.groups.map(g => getLayer(g)) };
  } else if (isDevice(obj)) {
    return { type, nest: [{ type: LEAF_TYPE, nest: [LEAF_TYPE] }] };
  }

  return getLayer(obj.children[0], type) ?? { type, nest: [LEAF_TYPE] };
}

const BASE_LAYOUT = 'base' as const;