import { TreeProps } from 'antd';
import { useContext, useEffect, useRef } from 'react';
import { useShallow } from 'zustand/shallow';
import { checkTreeKeys, countRelations, filterToSelection, RelationHelper } from './relations';
import { makeTreeDataProcess, TreeData, TreeDataNode } from './store/slice/sideMenu';
import { ActiveNode, ConnectionPoint, nodeKey, Relation, relationKey, withoutHandle } from './store/types';
import { getActiveNodesFormEdge, getActiveNodesFormNode, getBaseNestType, getLeafNodes, searchIdInNodeTree } from './store/selection';
import { TopologyContext, useTopologyStore } from './store/context';

export interface RelationSelection {
  /** Renders the current selection */
  apply: () => void;
  /** Narrows the selection down to whatever is highlighted in the topology right now. */
  filterBySelection: () => void;
  /** Clears the selection and renders nothing */
  startEmpty: () => void;
  onLayoutChange: (layout: string) => void;
  onCheck: TreeProps<TreeDataNode>['onCheck'];
  onSelect: TreeProps<TreeDataNode>['onSelect'];
}

function useRelationSelection(relations: RelationHelper): RelationSelection {
  const {
    getLayout, setCheckedKeys, rebuildSnapshot, isFabric, isLoading, isError
  } = useTopologyStore(useShallow(state => ({
    getLayout: state.getLayout,
    setCheckedKeys: state.setCheckedKeys,
    rebuildSnapshot: state.rebuildSnapshot,
    isFabric: state.isFabric,
    isLoading: state.isLoading,
    isError: state.isError
  })));

  const store = useContext(TopologyContext);
  const snapshot = useTopologyStore(state => state.snapshot);
  const baseLayout = getLayout('base');
  const initRender = useRef(true);
  //!HOTFIX fabric
  const hotfix = useRef<TreeData>(isFabric ? makeTreeDataProcess(baseLayout.nodes) : undefined);
  const selectedRelations = useRef<Relation[][]>([]);
  const appliedRelations = useRef<Relation[][]>([]);

  /** Relation counts per node for whatever is selected right now. */
  const activeCountOfSelection = () => {
    const all: Relation[] = [];
    selectedRelations.current.forEach(section => { all.push(...section); });

    return relations.count.func(countRelations(all));
  };

  const checkTree = (activeCount: Record<string, number>, layout?: string) => {
    const nodes = isFabric ? hotfix.current.data : getLayout(layout).treeData.data;
    setCheckedKeys(() => checkTreeKeys(nodes, relations, activeCount));
  };

  const apply = () => {
    appliedRelations.current = copyRelations(selectedRelations.current);
    const narrowed = filterToSelection(store.getState().apiData, selectedRelations.current);
    rebuildSnapshot(narrowed);
  };

  const onLayoutChange = (layout: string) => {
    selectedRelations.current = copyRelations(appliedRelations.current);
    checkTree(activeCountOfSelection(), layout);
    apply();
  };

  /** Both ends of the edge have to be selected for the edge to be. */
  const relationMatchesNodes = (relation: Relation, activeKeys: Set<string>) =>
    activeKeys.has(nodeKey(relation.source)) && activeKeys.has(nodeKey(relation.target));

  const addMatchingRelations = (activeNodes: ActiveNode[]) => {
    const activeKeys = new Set(activeNodes.map(nodeKey));
    relations.itemsBySection.forEach((section, indx) => {
      const selected = selectedRelations.current[indx];
      const selectedKeys = new Set(selected.map(relationKey));
      section.forEach(relation => {
        if (!relationMatchesNodes(relation, activeKeys))
          return;

        const key = relationKey(relation);
        if (selectedKeys.has(key))
          return;

        selectedKeys.add(key);
        selected.push(relation);
      });
    });
  };

  // Narrows the current tree selection down to relations connected to activeNodes.
  const keepRelationsMatching = (activeNodes: ActiveNode[]) => {
    const activeKeys = new Set(activeNodes.map(nodeKey));
    selectedRelations.current = selectedRelations.current.map(section =>
      section.filter(relation => relationMatchesNodes(relation, activeKeys))
    );
  };

  const commitSelection = (mutate: () => void, checkAllRow = false) => {
    mutate();
    const activeCount = activeCountOfSelection();
    checkTree(activeCount);

    if (checkAllRow)
      setCheckedKeys(prev => ({ ...prev, checked: [...prev.checked, 'all'] }));
  };

  const selectAll = () => commitSelection(() => {
    selectedRelations.current = [...relations.itemsBySection];
  }, true);

  const clearAll = () => commitSelection(() => {
    selectedRelations.current = relations.itemsBySection.map(() => []);
  });

  const startEmpty = () => {
    clearAll();
    apply();
  };

  useEffect(() => {
    if (initRender.current && !isLoading && !isError) {
      initRender.current = false;
      selectAll();
      apply();
    }
  }, [isLoading, isError]);

  const removeRelationsOfNode = (key: string, type: string[]) => {
    const leafs = getLeafNodes(baseLayout.nodes, key, getBaseNestType(store.getState(), key, type));
    const leafIds = new Set(leafs.map(leaf => leaf.id));
    // Keep (filter) leafs which are on the left side. They decide how uncheck works. Relation  selectedRelations - activeRelations
    const dividingNodes: { items: Set<string>, side: 'source' | 'target', sectionIndx: number; } = {
      items: new Set(),
      side: undefined,
      sectionIndx: undefined
    };

    for (let i = 0; i < relations.itemsBySection.length; i++) {
      if (dividingNodes.side && dividingNodes.sectionIndx + 2 == i)
        break;

      if (!dividingNodes.side)
        dividingNodes.sectionIndx = i;

      relations.itemsBySection[i].forEach(r => {
        if (dividingNodes.side) {
          if (leafIds.has(r[dividingNodes.side].id) && dividingNodes.sectionIndx == i) {
            dividingNodes.items.add(r[dividingNodes.side].id);
            return;
          }

          if (dividingNodes.sectionIndx < i && dividingNodes.side == 'target' && leafIds.has(r.source.id))
            dividingNodes.items.add(r.source.id);

          return;
        }

        for (const key of (['source', 'target'] as const)) {
          if (leafIds.has(r[key].id)) {
            dividingNodes.side = key;
            dividingNodes.items.add(r[dividingNodes.side].id);
            return;
          }
        }
      });
    }

    function removeRelations(sectionIndex: number, deleteRelations: Set<string>, side: 'left' | 'right'): Set<string> {
      const nextDeletedRelations = new Set<string>();
      const deleteCandidates: Omit<ConnectionPoint, 'handle'>[] = [];
      const far = side === 'right' ? 'target' : 'source';
      selectedRelations.current[sectionIndex] = selectedRelations.current[sectionIndex].filter(selectedRelation => {
        const [source, target] = side === 'right'
          ? [selectedRelation.source, selectedRelation.target]
          : [selectedRelation.target, selectedRelation.source];

        if (!deleteRelations.has(source.id))
          return true;

        deleteCandidates.push(withoutHandle(target));
        return false;
      });

      // A candidate is only deleted for good when nothing left in the section still reaches it.
      const stillReached = new Set(selectedRelations.current[sectionIndex].map(relation => nodeKey(relation[far])));
      deleteCandidates.forEach(deleteCandidate => {
        if (!stillReached.has(nodeKey(deleteCandidate)))
          nextDeletedRelations.add(deleteCandidate.id);
      });

      return nextDeletedRelations;
    }

    // right side of the map
    let deleteRelations = new Set(dividingNodes.items);
    for (let i = dividingNodes.sectionIndx + (dividingNodes.side == 'source' ? 0 : 1); i < selectedRelations.current.length; ++i)
      deleteRelations = removeRelations(i, deleteRelations, 'right');

    // left side of the map
    if (!(dividingNodes.side == 'source' && dividingNodes.sectionIndx === 0)) { // no section on the left side
      deleteRelations = new Set(dividingNodes.items);
      for (let i = dividingNodes.sectionIndx; i >= 0; --i)
        deleteRelations = removeRelations(i, deleteRelations, 'left');
    }
  };

  const onCheck: TreeProps<TreeDataNode>['onCheck'] = (_, { checked, node: { key, type } }) => {
    if (key === 'all') {
      if (checked)
        selectAll();
      else
        clearAll();

      return;
    }

    commitSelection(() => checked
      ? addMatchingRelations(getActiveNodesFormNode(store.getState(), key, type))
      : removeRelationsOfNode(key, type));
  };

  const filterBySelection = () => {
    // Read at call time: only this handler needs it, and it changes on every click in the topology.
    const lastSelectElement = store.getState().lastSelectElement;
    if (!lastSelectElement)
      return;

    let activeNodes: ActiveNode[];
    if ('key' in lastSelectElement) { // node highlight
      const { key, type } = lastSelectElement;
      activeNodes = getActiveNodesFormNode(store.getState(), key, type);
    } else { // edge highlight
      const { source, target, activeSectionIndex } = lastSelectElement;
      activeNodes = getActiveNodesFormEdge(store.getState(), source, target, activeSectionIndex);
    }

    commitSelection(() => keepRelationsMatching(activeNodes));
    apply();

    store.setState({ isSomethingSelected: false, lastSelectElement: undefined, activeNodes: [] });
  };

  const onSelect: TreeProps<TreeDataNode>['onSelect'] = (_, info) => {
    if (!snapshot.layoutData.nodes.length)
      return;

    const found = searchIdInNodeTree(snapshot.layoutData.nodes, info.node.key, info.node.type);
    if (found)
      snapshot.baseConfiguration.onNodeClick(undefined, info.node.type.join("&"), info.node.key);
  };

  return { apply, filterBySelection, startEmpty, onLayoutChange, onCheck, onSelect };
}

const copyRelations = (relations: Relation[][]): Relation[][] => relations.map(section => [...section]);

export default useRelationSelection;
