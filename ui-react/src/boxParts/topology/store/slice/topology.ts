import { LEAF_TYPE } from "@const/topology.constants";
import { Layer, TopologyBox, TopologyConnection, TopologyGroup, TopologyItem } from "@dto/pageResponse.dto";
import { Dimensions } from "@parts/topology/svg/component/Edge";
import { calculateDeviceSize, calculateNodeSize } from "@parts/topology/svg/Helper";
import { BaseProtoType } from "@parts/topology/svg/context";
import isEqual from "lodash-es/isEqual";
import { GLOB } from 'src/util/Glob';
import { StateCreator } from "zustand";
import { location, Location } from "../../constants";
import { Props as TopologyProps } from "../../TopologyContent";
import { ActiveNode, BASE_LAYOUT, nodeKey, BaseChild, NodeSize, Child, Count, DeviceRef, GroupChildren, hasChildren, hasGroups, isPort, SizedObject, EdgeLabel, EdgeMap, isDevice, isGroupGuard, isLeaf, LayoutKey, Order, Path, PathWithChildren, Relation, Section } from "../types";
import { buildActiveTreeData, resetNodeClasses, getActiveNodesFormEdge, getActiveNodesFormNode, resetTreeNodeActiveClass, setActiveNodes, toLayoutActiveNodes } from "../selection";
import { createMeasureSpan, getCalcSizer, labelsSizing, setDefaultDimensions, shortenGroupLabels } from "../sizing";
import { sortByIntersection } from "../sortByIntersection";
import { Slice, SlideHandle, TopologyState } from "../store";
import { makeTreeDataProcess, TreeData, TreeDataNode } from "./sideMenu";

export interface TopologySlice {
  layouts: Map<LayoutKey, LayoutData>;
  setLayout: (layoutLabel: LayoutKey) => void;
  snapshot: Snapshot;
  isSomethingSelected: boolean;
  getLayout: (layoutLabel?: LayoutKey) => LayoutData;
  rebuildSnapshot: (apiData: SnapshotInput | 'reset') => void;
  activeNodes: ActiveNode[];
  clearSelection: () => void;
  lastSelectElement: Pick<TreeDataNode, 'type' | 'key'> | { source: EdgeMap['source'], target: EdgeMap['target'], activeSectionIndex: number; };
  isFabric: boolean;
}

/** A layout over the size limit that the user has not yet agreed to draw. */
export const selectLargeTopologyUnconfirmed = (state: Pick<TopologySlice, 'getLayout'>): boolean => {
  const layout = state.getLayout();
  return !!layout && !layout.showLargeTopologyConfirmed;
};

interface Snapshot {
  layoutData: Pick<LayoutData, 'sections' | 'nodes'> & { sectionOrigin: TopologyProps['sections']; };
  selectedRelations: Relation[][];
  baseConfiguration: BaseConfiguration;
  size: NodeSize;
};

export interface BaseConfiguration extends BaseProtoType {
  onEdgeClick: EdgeClickEvent;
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

type ConnTarget = Pick<EdgeLabel, 'hs' | 'utilization' | 'text' | 'isWwn'> & { id: string; };
type SectionDetail = Record<Location, Omit<Order, 'children'>> & {
  conns: Record<string, { items: ConnTarget[]; }>;
};

/** The snapshot with nothing to draw: the initial state, and what a reset returns to. */
const emptySnapshot = () => ({
  baseConfiguration: undefined,
  size: undefined,
  layoutData: {
    sectionOrigin: [],
    sections: [],
    nodes: []
  },
});

export const topologySlice: Slice<TopologySlice> = (set, get) => ({
  setLayout: layoutLabel => handleChangeLayout(layoutLabel, set, get),
  clearSelection: () => handleClearSelection(set),
  layouts: undefined,
  isSomethingSelected: false,
  snapshot: {
    ...emptySnapshot(),
    selectedRelations: []
  },
  getLayout: () => undefined,
  rebuildSnapshot: data => handleRebuildSnapshot(data, set, get),
  activeNodes: [],
  lastSelectElement: undefined,
  isFabric: false, //!HOTFIX
});

//
// Event handlers & State setters
//

/** Already narrowed by {@link filterToSelection} — what the rebuild starts from. */
interface SnapshotInput {
  data?: TopologyBox;
  selectedRelations?: Relation[][];
}

const handleRebuildSnapshot: SlideHandle<SnapshotInput | 'reset'> = (data, set, get) => {
  const { treeProps } = get();
  const treeData = treeProps.treeData.map(resetTreeNodeActiveClass);
  if (typeof data === 'string') { // reset
    set(state => {

      return {
        snapshot: {
          ...state.snapshot,
          ...emptySnapshot()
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
      },
      isSomethingSelected: false,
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
    showLargeTopologyConfirmed: !wasLimitExceeded(layoutData.sections, apiData.limit),
  };

  const newLayouts = new Map(get().layouts);
  newLayouts.set(layoutLabel, {
    ...layoutDataWithOrigin,
    showLargeTopology: () => handleShowLargeTopology(layoutLabel, set, get)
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

const handleShowLargeTopology: SlideHandle<LayoutKey> = (layoutLabel, set, get) => {
  const { layouts } = get();
  const layoutData = layouts.get(layoutLabel);
  if (!layoutData || layoutData.showLargeTopologyConfirmed)
    return;

  const newLayouts = new Map(layouts);
  newLayouts.set(layoutLabel, { ...layoutData, showLargeTopologyConfirmed: true });
  set({ layouts: newLayouts });
};

function wasLimitExceeded(sections: Section[], limit: number) {
  return sections.some(section => section.source.edges.filter(Boolean).length > limit);
}

const handleNodeClick = (set: Parameters<StateCreator<TopologyState>>[0]) => (_: React.MouseEvent<SVGTextElement | SVGSVGElement, MouseEvent> | undefined, type: string, id: string) => {
  const nestType = type.split("&");
  set(state => {
    const { sectionOrigin, nodes } = state.snapshot.layoutData;
    const baseLayout = state.getLayout(BASE_LAYOUT);
    const relatedNodes = getActiveNodesFormNode(state, id, nestType);
    const allActiveNodes = toLayoutActiveNodes([...nodes], baseLayout.nodes, relatedNodes);
    const activeKeys = new Set(allActiveNodes.map(nodeKey));
    const withDisabled = (row: EdgeMap, disabled: boolean): EdgeMap => row.disabled === disabled ? row : { ...row, disabled };
    const newSections = sectionOrigin.map(section => {
      const targetIndexs: Record<number, boolean> = {};
      let changed = false;
      const sourceEdges = section.source.edges.map((row): EdgeMap => {
        if (!row)
          return;

        const disabled = !(activeKeys.has(nodeKey(row.source)) && activeKeys.has(nodeKey(row.target)));
        targetIndexs[row.position.target] = disabled;
        const next = withDisabled(row, disabled);
        if (next !== row)
          changed = true;

        return next;
      });

      const targetEdges = section.target.edges.map((row, index): EdgeMap => {
        if (!row || !targetIndexs[index])
          return;

        const next = withDisabled(row, targetIndexs[index]);
        if (next !== row)
          changed = true;

        return next;
      });

      if (!changed)
        return section;

      return {
        ...section,
        source: { ...section.source, edges: sourceEdges },
        target: { ...section.target, edges: targetEdges }
      };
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

const handleClearSelection = (set: Parameters<StateCreator<TopologyState>>[0]) => {
  set(state => {
    const { nodes, sections } = state.snapshot.layoutData;
    const enableEdge = (row: EdgeMap): EdgeMap => row && { ...row, disabled: false };
    const newSections = sections.map(section => ({
      ...section,
      target: { ...section.target, edges: section.target.edges.map(enableEdge) },
      source: { ...section.source, edges: section.source.edges.map(enableEdge) },
    }));

    const treeData = state.treeProps.treeData.map(resetTreeNodeActiveClass);

    return {
      isSomethingSelected: false,
      lastSelectElement: undefined,
      activeNodes: [],
      treeProps: { ...state.treeProps, treeData, expandedKeys: treeData.map(node => node.key) },
      snapshot: {
        ...state.snapshot,
        layoutData: {
          ...state.snapshot.layoutData,
          sections: newSections,
          nodes: resetNodeClasses(nodes),
        }
      },
    };
  });
};

type EdgeClickEvent = (source: EdgeMap['source'], target: EdgeMap['target'], activeSectionIndex: number, onlyActiveSection?: boolean) => void;
const handleEdgeClick = (set: Parameters<StateCreator<TopologyState>>[0]): EdgeClickEvent => (source, target, activeSectionIndex, onlyActiveSection = false) => {
  set(state => {
    const { sectionOrigin, nodes } = state.snapshot.layoutData;
    const baseLayout = state.getLayout(BASE_LAYOUT);
    const relatedNodes = getActiveNodesFormEdge(state, source, target, activeSectionIndex);
    const activeIds = toLayoutActiveNodes([...nodes], baseLayout.nodes, relatedNodes);
    const activeKeys = new Set(activeIds.map(nodeKey));
    const isActiveEdge = (row: EdgeMap) => activeKeys.has(nodeKey(row.source)) && activeKeys.has(nodeKey(row.target));
    const wanted = sectionOrigin.map(() => ({
      [location.SOURCE]: new Map<number, boolean>(),
      [location.TARGET]: new Map<number, boolean>(),
    }));

    const redirectChangeActiveEdgeState = (sectionIndex: number, point: Location) => (rowParm: EdgeMap, disabled: boolean) => {
      const otherSide: Location = point == location.SOURCE ? location.TARGET : location.SOURCE;
      ([point, otherSide] as const).forEach(side => {
        wanted[sectionIndex][side].set(rowParm.position[side], disabled);
      });
    };

    const selectEdges = (side: 'right' | 'left', sectionIndex: number) => {
      const changeActiveEdgeState = redirectChangeActiveEdgeState(sectionIndex, side == 'right' ? location.TARGET : location.SOURCE);
      for (const row of sectionOrigin[sectionIndex][side == 'right' ? location.SOURCE : location.TARGET].edges) {
        if (!row)
          continue;

        if (sectionIndex == activeSectionIndex) {
          changeActiveEdgeState(row, !isEqual(row.source, source) || !isEqual(row.target, target));
          continue;
        }

        changeActiveEdgeState(row, onlyActiveSection ? true : !isActiveEdge(row));
      }
    };

    // right side of the map
    for (let i = activeSectionIndex; i < sectionOrigin.length; ++i)
      selectEdges('right', i);

    // left side of the map
    for (let i = activeSectionIndex; i >= 0; --i)
      selectEdges('left', i);

    const sections = sectionOrigin.map((section, indx) => {
      let changed = false;
      const build = (side: Location): EdgeMap[] => section[side].edges.map((row, index) => {
        const want = wanted[indx][side];
        if (!want.has(index))
          return row;

        const disabled = want.get(index);
        if (row?.disabled === disabled)
          return row;

        changed = true;
        return { ...row, disabled };
      });

      const sourceEdges = build(location.SOURCE);
      const targetEdges = build(location.TARGET);
      if (!changed)
        return section;

      return {
        ...section,
        [location.SOURCE]: { ...section[location.SOURCE], edges: sourceEdges },
        [location.TARGET]: { ...section[location.TARGET], edges: targetEdges },
      };
    });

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

  const measureSpan = createMeasureSpan();
  shortenGroupLabels(positionData, measureSpan);
  document.body.removeChild(measureSpan);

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

type LeafLocationCounter = Record<string, Count>;

type AggConnection = TopologyConnection & {
  /** Number of original connections averaged into `percent` */
  percentCount?: number;
};

const percentCount = (conn: AggConnection) => conn.percentCount ?? (conn.percent == null ? 0 : 1);

/** Weighted mean of both percents, so each original connection counts equally regardless of merge order. */
const mergePercent = (a: AggConnection, b: AggConnection): Pick<AggConnection, 'percent' | 'percentCount'> => {
  const countA = percentCount(a);
  const countB = percentCount(b);
  if (!countA || !countB)
    return countA ? { percent: a.percent, percentCount: countA } : { percent: b.percent, percentCount: countB };

  return {
    percent: (a.percent * countA + b.percent * countB) / (countA + countB),
    percentCount: countA + countB,
  };
};

export function processApiData({ groups: groupsProps, connections }: TopologyBox, layout: Layer[]): { sections: Section[], processData: GroupChildren[], type2section: Record<string, Section>; } {
  let groups = structuredClone(groupsProps).map(g => ({ ...g, hideBorder: true }));
  const liftConnections = (ids: string[], type: string, replaceId: string, replaceType?: string) => {
    const grouped = new Map<string, AggConnection>();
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
            text: undefined,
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

      Object.assign(existing, mergePercent(existing, conn));

      existing.text = undefined;
      existing.hs = undefined;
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
    // A chain is reached from both of its ends; bridge it once so its percent isn't counted twice
    const connIndex = new Map(removedConns.map((conn, indx) => [conn, indx]));
    const bridgedChains = new Set<string>();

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
          const chainKey = [connIndex.get(origin), connIndex.get(next)].sort((a, b) => a - b).join('|');
          if (bridgedChains.has(chainKey))
            continue;

          bridgedChains.add(chainKey);
          bridged.push({
            ...origin,
            sourceId: survId, sourceType: survType,
            destinationId: otherId, destinationType: otherType,
            ...mergePercent(origin, next),
            text: undefined,
            hs: undefined,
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
    const kept = new Map<string, AggConnection>();
    for (const conn of [...surviving, ...bridged]) {
      if (conn.sourceId === conn.destinationId && conn.sourceType === conn.destinationType)
        continue;

      const key = [conn.sourceId, conn.destinationId].sort().join('|') + '|' + [conn.sourceType, conn.destinationType].sort().join('|');
      const existing = kept.get(key);
      if (!existing) {
        kept.set(key, conn);
        continue;
      }

      kept.set(key, {
        ...existing,
        ...mergePercent(existing, conn),
        text: undefined,
        hs: undefined,
      });
    }

    connections = [...kept.values()];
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

    if (removed.size) {
      item.groups = item.groups.filter(g => !removed.has(g.type));
      bridgeConnections(removed);
    }

    for (const group of item.groups) {
      const fullLeaf = findLeafObj(fullLeaves, group.type);
      const targetLeaf = findLeafObj(targetLeaves, group.type);
      if (fullLeaf && targetLeaf)
        group.children.forEach(child => pruneMissingBranches(child, fullLeaf.nest, targetLeaf.nest));
    }
  }

  const layoutTypes = new Set<string>(layout.map(l => typeof l === 'string' ? l : l.type));
  const removedTop = new Set<string>();
  if (layoutTypes.size && groups.some(g => layoutTypes.has(g.type)))
    for (const group of groups)
      if (!layoutTypes.has(group.type))
        collectGroupTypes(group, removedTop);

  if (removedTop.size) {
    groups = groups.filter(g => !removedTop.has(g.type));
    bridgeConnections(removedTop);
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

    if (data.children?.length && !isLeaf(data.children[0]))
      return getOrderMap(data.children[0], order, nest);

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

      const [source, target] = conn.sourceType == sourceType ? [conn.sourceId, conn.destinationId] : [conn.destinationId, conn.sourceId];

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

      const increaseOnlyUtil = false;
      // if (mode == 'parent') {
      //   const getLocation = (device: DeviceRef) => 'id' in device.item ? device.item.id : device.nestId.join('&');
      //   source = getLocation(sourceDevice);
      //   target = getLocation(targetDevice);
      //   increaseOnlyUtil = section.conns[source]?.items.some(({ id }) => id === target);
      // }

      const item: ConnTarget = {
        id: target,
        hs: conn.hs,
        utilization: conn.percent ?? null,
        text: conn.text,
        isWwn: conn.isWwn
      };

      if (section.conns[source]) {
        if (increaseOnlyUtil)
          return;

        section.conns[source].items.push(item);
      } else {
        section.conns[source] = { items: [item] };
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
  const processData = toGroupsChildren(groups, { ...leafLocationCounter });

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

  const mainGroupLeadings = new Map<string, number>(processData.map(mg => [mg.type, deepLeading(mg)]));
  const rootMaxLeading = Math.max(0, ...mainGroupLeadings.values());
  const mainGroupOffset = (mgType: string): number => rootMaxLeading - (mainGroupLeadings.get(mgType) ?? rootMaxLeading);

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
          [type]: obj.longLabel,
          urls: { [type]: obj.url },
        },
        [type]: location
      };
    };

    // Prepend the root-level offset so this main group's columns start on the row shared with the deepest main group (mirrors calcSize's root alignment).
    const map: EdgeMap[] = new Array<EdgeMap>(mainGroupOffset(firstLevel)).fill(undefined);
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
    } & Pick<EdgeLabel, "utilization" | "text" | "isWwn" | "hs">)[];

    const freeTargetRows = new Map<string, EdgeMap[]>();
    for (const row of target) {
      if (!row || row.source)
        continue;

      const rows = freeTargetRows.get(row.target.id);
      if (rows)
        rows.push(row);
      else
        freeTargetRows.set(row.target.id, [row]);
    }

    let lastConnectingPort: string;
    for (const row of source) {
      if (!row)
        continue;

      const id = row.source.id;
      if (id !== lastConnectingPort) {
        connectPorts = conns[id].items.map(({ id: idItem, ...rest }) => ({
          ...id2label[idItem],
          ...rest,
          id: idItem,
        })).sort((a, b) => a.row - b.row); // connect first targets with lower row position number

        lastConnectingPort = id;
      }

      const connectTo = connectPorts.shift();
      const targetRow = freeTargetRows.get(connectTo.id)?.shift();

      function connect(row: EdgeMap, oppositeSideKey: Location, oppositeSide: EdgeMap) {
        row.position = { ...row.position, [oppositeSideKey]: oppositeSide.position[oppositeSideKey] };
        row[oppositeSideKey] = oppositeSide[oppositeSideKey];
        row.label = {
          ...row.label,
          hs: connectTo.hs,
          text: connectTo.text,
          isWwn: connectTo.isWwn,
          [oppositeSideKey]: oppositeSide.label[oppositeSideKey],
          urls: { ...row.label.urls, [oppositeSideKey]: oppositeSide.label.urls?.[oppositeSideKey] },
          utilization: connectTo.utilization == null ? null : Math.round(connectTo.utilization * 100) / 100,
        };
      }

      // Connect TARGET side info to SOURCE site
      connect(row, location.TARGET, targetRow);

      // Connect SOURCE side info to TARGET site
      connect(targetRow, location.SOURCE, row);

      if (connectTo.isWwn) { // label sides by WWN, a lifted side without one keeps its label
        const wwns = { source: id2label[id]?.wwn, target: id2label[connectTo.id]?.wwn };
        for (const edge of [row, targetRow])
          edge.label = { ...edge.label, source: wwns.source ?? edge.label.source, target: wwns.target ?? edge.label.target };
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

type AddRowConnFunc<T> = (type: Location, rowIndx: number, locationRef: { id: string, handle: number, type: string[]; path: Path[]; }, obj?: BaseChild<Object>) => T;
type Id2Label = Record<string, { label: string; row: number; wwn?: string; }>;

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
  const newPath = [...path];
  if ('type' in obj)
    newPath.push(obj.type);
  else if (parentRefAndSelfIndx?.parent.id != obj.id)
    newPath.push({
      ...parentRefAndSelfIndx,
      id: obj.id
    });

  if (isPort(obj)) {
    if (!(obj.id in id2label))
      id2label[obj.id] = { label: obj.label || obj.longLabel, row: map.length, wwn: obj.wwn };

    const maxHandle = obj.connectionPoints.source > obj.connectionPoints.target ? obj.connectionPoints.source : obj.connectionPoints.target;
    const connectable = obj.connectionPoints[type];
    // A device collapsed into its own port keeps the url on the device
    const { parent } = parentRefAndSelfIndx ?? {};
    const url = obj.url ?? (parent?.id === obj.id ? parent.url : undefined);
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
      }, { ...obj, url }));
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

  // Align first devices across this group's columns: shift each column down by
  // (deepest column's leading rows − its own), applied as leading empty rows and
  const leadings = obj.groups.map(g => countLeadingRows(g, []) + (hasChildren(g) && isPort(g.children[0]) ? 1 : 0));
  const maxLeading = Math.max(...leadings);
  const alignOffsets = leadings.map(l => maxLeading - l);
  for (let i = 0; i < alignOffsets[indexOfActiveGroup]; i++) {
    addEmptyRow(); // column alignment offset
    console.tag('EDGE_ROWS', `ROW: ${map.length} => align offset (GROUP ${obj.label})`, { obj }, debugPrint);
  }

  const sizes = obj.groups.map((g, i) => {
    const countFirstLine = hasChildren(g) && isPort(g.children[0]) ? 1 : 0;
    return groupSizeCount(g) + countFirstLine + alignOffsets[i];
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

function countLeadingRows(obj: GroupChildren | Child, nest: string[]): number {
  if (!obj || isPort(obj))
    return 0;

  // 1. Vertical group
  if (hasChildren(obj)) {
    // 1.1 Device => header row, first port follows
    if (isPort(obj.children[0]))
      return 1;

    let rows = 1; // header
    if (!obj.hideBorder && hasChildren(obj.children[0]) && isPort(obj.children[0].children[0]))
      rows++; // border start

    return rows + countLeadingRows(obj.children[0], nest);
  }

  // 2. Horizontal group => descend into the active group selected by nest, or
  // the first group when no nest is given (used to measure a column's depth).
  const indexByType = obj.groups.map(g => g.type).indexOf(nest[0]);
  const indexOfActiveGroup = indexByType === -1 ? 0 : indexByType;
  const group = obj.groups[indexOfActiveGroup];
  let rows = 1; // header
  if (!obj.hideBorder && hasChildren(group) && isPort(group.children[0]))
    rows++; // border start

  const newNest = nest.length > 1 ? nest.slice(1) : nest;
  return rows + countLeadingRows(group, newNest);
}

// Rows from a subtree's top to its first device AFTER column alignment (mirrors
// calcSize + firstDeviceY): horizontal groups take the deepest column, since
// alignment pulls every column's first device down to it.
function deepLeading(obj: GroupChildren | Child): number {
  if (!obj || isPort(obj))
    return 0;

  if (hasChildren(obj)) {
    // Device column (ports as direct children) is itself the first device.
    if (isPort(obj.children[0]))
      return 0;

    // Vertical group: the first device lives in the first child.
    const label = obj.hideLabel ? 0 : 1;
    const child = obj.children[0];
    const preSpace = !obj.hideBorder && !hasGroups(child) ? 1 : 0;
    return label + preSpace + deepLeading(child);
  }

  // Horizontal group: first device sits at the deepest column.
  const label = obj.hideLabel ? 0 : 1;
  const cols = obj.groups.map(g => (hasChildren(g) && isPort(g.children[0]) ? 1 : 0) + deepLeading(g));
  return label + Math.max(0, ...cols);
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
