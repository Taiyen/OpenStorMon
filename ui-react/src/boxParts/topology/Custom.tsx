import { Mode } from '@const/topology.constants';
import { Help as HelpDto, TopologyBox, TopologyGroup, TopologyItem } from '@dto/pageResponse.dto';
import { TreeProps } from 'antd';
import { isEqual } from 'lodash-es';
import { useEffect, useRef } from 'react';
import { useShallow } from 'zustand/shallow';
import SideMenu from './SideMenu';
import { makeTreeDataProcess, TreeData, TreeDataNode } from './store/slice/sideMenu';
import { ConnectionPoint, findRelatedNodes, getLeafNodes, isGroupGuard, isLeaf, Relation, LayoutData, searchIdInNodeTree } from './store/slice/topology';
import SvgTopology, { SizedObject } from './SvgTopology';
import { MainWrapper, useTopologyStore } from './TopologyPart';
import { getTopologyHtmlId } from "./Export";

const CustomMode = ({ help, relations }: { help: HelpDto; relations: RelationHelper; }) => {
  const {
    selectedLayout,
    apiData,
    getLayout,
    setCheckedKeys,
    setSnapshot,
    isFabric,
    isLoading,
    isError
  } = useTopologyStore(useShallow(state => ({
    selectedLayout: state.layoutSelectProps.value,
    apiData: state.apiData,
    getLayout: state.getLayout,
    setCheckedKeys: state.setCheckedKeys,
    setSnapshot: state.setSnapshot,
    isFabric: state.isFabric,
    isLoading: state.isLoading,
    isError: state.isError
  })));

  const snapshot = useTopologyStore(state => state.snapshot);
  const baseLayout = getLayout('base');
  const initRender = useRef(true);
  //!HOTFIX fabric
  const hotfix = useRef<TreeData>(isFabric ? makeTreeDataProcess(baseLayout.nodes) : undefined);
  const selectedRelations = useRef<Relation[][]>([]);

  // const relations = useRef<RelationHelper>(getRelationsHelper(baseLayout, hotfix.current?.data));
  const checkTree = (activeCount: Record<string, number>, fabricHotfix = false) => {
    const { treeData } = getLayout();

    if (isFabric)
      setCheckedKeys(() => checkTreeRedirect(hotfix.current.data, relations, hotfix.current.data)(activeCount, fabricHotfix));
    else
      setCheckedKeys(() => checkTreeRedirect(treeData.data, relations, undefined)(activeCount, fabricHotfix));
  };

  const handleLayoutChange = (layout: string) => {
    const countTmp: Relation[] = [];
    selectedRelations.current.forEach(section => { countTmp.push(...section); });
    const activeCount = relations.count.func(countRelations(countTmp));
    const treeNodes = isFabric ? hotfix.current.data : getLayout(layout).treeData.data;
    setCheckedKeys(() => checkTreeRedirect(treeNodes, relations, treeNodes)(activeCount, isFabric));
    handleClickBtn();
  };

  const handleClickBtn = () => {
    setSnapshot(makeSnapshotData(apiData, selectedRelations.current));
  };

  function selectAll() {
    const relationsForAll: Relation[] = [];
    selectedRelations.current = [...relations.itemsBySection];
    baseLayout.sectionOrigin.forEach(section => {
      const relationsOfSection = section.source.edges.filter(r => r).map(r => ({
        source: r.source,
        target: r.target
      }));

      relationsForAll.push(...relationsOfSection);
    });

    const activeCount = relations.count.func(countRelations(relationsForAll));
    checkTree(activeCount, isFabric);
    setCheckedKeys(prev => ({ ...prev, checked: [...prev.checked, 'all'] }));
  }

  useEffect(() => {
    if (initRender.current && !isLoading && !isError) {
      selectedRelations.current = snapshot.layoutData.nodes.length ? [...snapshot.selectedRelations] : baseLayout.sectionOrigin.map(() => []);
      initRender.current = false;
      selectAll();
      handleClickBtn();
    }
  }, [isLoading, isError]);

  const handleCheck: TreeProps<TreeDataNode>['onCheck'] = (_, { checked, node: { key, type } }) => {
    if (key === 'all' && checked) {
      selectAll();
      return;
    } else if (key === 'all') {
      selectedRelations.current = relations.itemsBySection.map(() => ([]));
      setCheckedKeys(() => ({ checked: [], halfChecked: [] }));

      return;
    }

    // !HOTFIX Fabrisc
    let tmpType = type;
    if (isFabric) {
      [, tmpType] = getFabricTypeOfDevice(key, {
        ...baseLayout.nodes[0],
        type: undefined,
        children: baseLayout.nodes
      }, []);
    }

    if (checked) {
      const allActiveNodes = findRelatedNodes(key, tmpType, baseLayout.nodes, baseLayout.sectionOrigin);
      relations.itemsBySection.forEach((section, indx) => {
        const matchingRelations: Relation[] = [];
        section.forEach(relation => {
          const { source: { handle: h, ...source }, target: { handle: t, ...target } } = relation;
          if (allActiveNodes.some(node => isEqual(node, source)) && allActiveNodes.some(node => isEqual(node, target)))
            matchingRelations.push(relation);
        });

        const compareState = [...selectedRelations.current[indx]];
        matchingRelations.forEach(relation => {
          if (!compareState.some(r => isEqual(r, relation)))
            selectedRelations.current[indx].push(relation);
        });
      });
    } else {
      const leafs = getLeafNodes(baseLayout.nodes, key, tmpType);
      // Keep (filter) leafs which are on the left side. They decide how uncheck works. Relation  selectedRelations - activeRelations
      const dividingNodes: { items: string[], side: 'source' | 'target', sectionIndx: number; } = {
        items: [],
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
            if (leafs.some(l => l.id == r[dividingNodes.side].id) && !dividingNodes.items.includes(r[dividingNodes.side].id) && dividingNodes.sectionIndx == i) {
              dividingNodes.items.push(r[dividingNodes.side].id);
              return;
            }

            if (dividingNodes.sectionIndx < i && dividingNodes.side == 'target' && leafs.some(l => l.id == r.source.id) && !dividingNodes.items.includes(r.source.id))
              dividingNodes.items.push(r.source.id);

            return;
          }

          for (const key of (['source', 'target'] as const)) {
            if (leafs.some(l => l.id == r[key].id)) {
              dividingNodes.side = key;
              dividingNodes.items.push(r[dividingNodes.side].id);
              return;
            }
          }
        });
      }

      function removeRelations(sectionIndex: number, deleteRelations: string[], side: 'left' | 'right'): string[] {
        const nextDeletedRelations: string[] = [];
        const deleteCandidates: Omit<ConnectionPoint, 'handle'>[] = [];
        selectedRelations.current[sectionIndex] = selectedRelations.current[sectionIndex].filter(selectedRelation => {
          const [{ handle: hSource, ...source }, { handle: hTarget, ...target }] = side === 'right' ? [selectedRelation.source, selectedRelation.target] : [selectedRelation.target, selectedRelation.source];
          if (deleteRelations.includes(source.id)) {
            deleteCandidates.push(target);
            return false;
          }

          return true;
        });

        deleteCandidates.forEach(deleteCandidate => {
          if (!selectedRelations.current[sectionIndex].some(relation => {
            const { handle: hTarget, ...restTarget } = relation[side === 'right' ? 'target' : 'source'];
            return isEqual(deleteCandidate, restTarget);
          }))
            nextDeletedRelations.push(deleteCandidate.id);
        });

        return nextDeletedRelations;
      }

      // right side of the map
      let deleteRelations = [...dividingNodes.items];
      for (let i = dividingNodes.sectionIndx + (dividingNodes.side == 'source' ? 0 : 1); i < selectedRelations.current.length; ++i)
        deleteRelations = removeRelations(i, deleteRelations, 'right');

      // left side of the map
      if (!(dividingNodes.side == 'source' && dividingNodes.sectionIndx === 0)) { // no section on the left side
        deleteRelations = [...dividingNodes.items];
        for (let i = dividingNodes.sectionIndx; i >= 0; --i)
          deleteRelations = removeRelations(i, deleteRelations, 'left');
      }
    }

    const countTmp: Relation[] = [];
    selectedRelations.current.forEach(section => { countTmp.push(...section); });
    const activeCount = relations.count.func(countRelations(countTmp));
    checkTree(activeCount, isFabric);
  };

  const handleSelect: TreeProps<TreeDataNode>['onSelect'] = (_, info) => {
    if (!snapshot.layoutData.nodes.length)
      return;

    const found = searchIdInNodeTree(snapshot.layoutData.nodes, info.node.key, info.node.type);
    if (found)
      snapshot.baseConfiguration.onNodeClick(undefined, info.node.type.join("&"), info.node.key);
  };

  const treeDataModifier = (treeData: TreeDataNode[]): TreeDataNode[] => {
    return [{
      title: "Select All",
      key: "all",
      isLeaf: true,
      className: 'xm-select-all-node',
    }, ...treeData];
  };

  const htmlId = getTopologyHtmlId(selectedLayout)
  return <>
    <SideMenu
      onApply={handleClickBtn}
      treeDataModify={treeDataModifier}
      onLayoutChange={handleLayoutChange}
      treeProps={{
        onCheck: handleCheck,
        checkable: true,
        onSelect: handleSelect
      }}
    />
    <MainWrapper help={help}>
      <SvgTopology key={selectedLayout}
        className={`xm-mode-${selectedLayout}`}
        id={htmlId}
        size={snapshot.size}
        baseConfiguration={snapshot.baseConfiguration}
        nodes={snapshot.layoutData.nodes}
        sections={snapshot.layoutData.sections}
      />
    </MainWrapper>
  </>;
};

export const makeSnapshotData = (apiData: TopologyBox, selectedRelations: Relation[][]) => {
  type Connection = Record<'source' | 'target', Record<'id' | 'type', string>>;
  const relations: Connection[] = [];
  selectedRelations.forEach(section => {
    section.forEach(relation => {
      const newRelation: Connection = {
        source: undefined,
        target: undefined,
      };

      (['source', 'target'] as const).forEach(key => {
        newRelation[key] = {
          id: relation[key].id,
          type: relation[key].type[relation[key].type.length - 1]
        };
      });

      relations.push(newRelation);
    });
  });

  type Item = Record<'id' | 'type', string>;
  let activeLeafs: Item[] = [];
  const apiRelations = apiData.connections.filter(conn => {
    return relations.some(({ target, source }) => {
      const isActive = conn.destinationType == target.type && conn.destinationId == target.id && conn.sourceType == source.type && conn.sourceId == source.id ||
        conn.destinationType == source.type && conn.destinationId == source.id && conn.sourceType == target.type && conn.sourceId == target.id;

      if (isActive)
        activeLeafs.push({ id: conn.sourceId, type: conn.sourceType }, { id: conn.destinationId, type: conn.destinationType });

      return isActive;
    });
  });

  if (!activeLeafs.length)
    return 'reset';

  function removeDuplicates(items: Item[]): Item[] {
    const seen = new Set<string>();

    return items.filter(item => {
      const key = `${item.id}-${item.type}`;
      if (seen.has(key))
        return false;

      seen.add(key);
      return true;
    });
  }

  activeLeafs = removeDuplicates(activeLeafs);
  function filterApi(obj: TopologyGroup | TopologyItem, type: string): TopologyGroup | TopologyItem {
    if (isLeaf(obj) && 'id' in obj) {
      if (activeLeafs.some(leaf => isEqual({ id: obj.id, type }, leaf)))
        return obj;

      return undefined;
    }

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

  let { ...restFromApiData } = apiData;
  // if (!order) {
  let order = [];
  apiGroups.forEach(group => {
    order.push([group.type]);
  });
  // }

  order = order.filter(col => {
    return col.some(t => apiGroups.map(g => g.type.toString()).includes(t));
  });

  return {
    data: {
      ...restFromApiData,
      order,
      groups: apiGroups,
      connections: apiRelations
    },
    selectedRelations: selectedRelations
  };
};

export interface RelationHelper {
  items: Relation[],
  itemsBySection: Relation[][],
  count: {
    func: (countLeafs: Record<string, number>) => Record<string, number>,
    items: Record<string, number>;
  },
}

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

export const checkTreeRedirect = (treeData: TreeDataNode[], relationHelper: RelationHelper, hotfix: TreeDataNode[]) => (activeCount: Record<string, number>, fabricHotfix = false) => {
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

  if (!fabricHotfix)
    treeData.forEach(shouldCheckNode);
  else
    hotfix.forEach(shouldCheckNode);

  return { checked: checkedKeys, halfChecked: halfCheckedKeys };
};

export function countRelations(items: Relation[]): Record<string, number> {
  const count: Record<string, number> = {};
  items.forEach(row => {
    (['source', 'target'] as const).forEach(key => {
      const id = row[key].type.join('&') + `&${row[key].id}`;
      if (count[id]) {
        count[id]++;
        return;
      }

      count[id] = 1;
    });
  });

  return count;
}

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

export default CustomMode;