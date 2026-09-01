import { Mode } from "@const/topology.constants";
import { Tab, TopologyBox, TopologyRequest, TopologyRequestItem } from "@dto/pageResponse.dto";
import { SizedObject } from "@parts/topology/SvgTopology";
import { SelectProps } from "antd";
import { DataNode } from 'antd/es/tree';
import { Slice, SlideHandle, } from "../store";
import { activeTreeNodeClassName, setTopologyDataNewData } from "./topology";
import { fetchTopologyData } from "./api";
import { GLOB } from "../../../../util/Glob";
import { AxiosResponse } from "axios";

export interface SideMenuSlice {
  topologies: TopologyRequestItem[];
  topologiesSelectProps: SelectProps<string>;
  layoutSelectProps: SelectProps<string>;
  treeProps: TreePropsState;
  searchValue: string;
  onSearch: (value: string) => void;
  setCheckedKeys: (callback: SetKeysCallback) => void;
}

type SetKeysCallback = (state: TreePropsState['checkedKeys']) => TreePropsState['checkedKeys'];

export interface TreeData {
  data: TreeDataNode[];
  keys: {
    keys: string[];
    count: number;
  };
}

export type TreeDataNode = {
  children?: TreeDataNode[];
  type?: string[];
} & DataNode & { key: string; };

export interface TreePropsState {
  treeData: TreeDataNode[];
  expandedKeys: string[];
  checkedKeys: Record<'checked' | 'halfChecked', string[]>;
};

export type SliceWithTopologies = (
  topologies: SideMenuSlice['topologies'],
  set: Parameters<Slice<SideMenuSlice>>[0],
  get: Parameters<Slice<SideMenuSlice>>[1],
  store: Parameters<Slice<SideMenuSlice>>[2]
) => ReturnType<Slice<SideMenuSlice>>;

export const sideMenuSlice: SliceWithTopologies = (topologies, set, get) => ({
  topologies,
  topologiesSelectProps: {
    value: getTopologyTypeString(topologies[0]),
    options: topologies.map(t => ({ label: t.label, value: getTopologyTypeString(t) })),
    onChange: value => handleChangeTopology(value, set, get),
  },
  treeProps: {
    treeData: [],
    expandedKeys: [],
    checkedKeys: { checked: [], halfChecked: [] }
  },
  layoutSelectProps: {
    options: [
      { label: 'Default', value: 'default' }
    ],
    value: 'default'
  },
  searchValue: '',
  onSearch: value => handleSearch(value, set, get),
  setCheckedKeys: callback => handleCheckKeys(callback, set, get),
});

//
// Event handlers
//

const handleCheckKeys: SlideHandle<SetKeysCallback> = (callback, set, get) => {
  const checkedKeys = callback(get().treeProps.checkedKeys);
  const schema = get().getLayout();
  if (!schema)
    return;

  const keysCount = get().getLayout().treeData.keys.count;
  if (checkedKeys.checked.length === keysCount)
    checkedKeys.checked.push('all');

  set(state => ({ treeProps: { ...state.treeProps, checkedKeys } }));
};

const handleSearch: SlideHandle<string> = (value, set, get) => {
  let { data: treeData } = get().getLayout().treeData;
  const activeNodes = get().activeNodes;

  if (value.length == 0) {
    if (activeNodes.length) {
      const treeDataWithActive: TreeDataNode[] = [];
      const newExpanded: string[] = [];
      treeData.forEach(branch => {
        const [, node, expand] = activeTreeNodeClassName(branch, activeNodes);
        treeDataWithActive.push(node);
        newExpanded.push(...expand);
      });

      set(state => ({
        searchValue: '',
        treeProps: {
          ...state.treeProps,
          expandedKeys: newExpanded,
          treeData: treeDataWithActive
        }
      }));

      return;
    }

    set(state => ({
      searchValue: '',
      treeProps: {
        ...state.treeProps,
        expandedKeys: treeData.map(node => node.key),
        treeData: [...treeData]
      }
    }));

    return;
  }

  function includeTitle(node: TreeDataNode): boolean {
    return (node.title as string).toLocaleLowerCase().includes(value.toLocaleLowerCase());
  }

  function filterBranch(branch: TreeDataNode) {
    if (!branch)
      return null;

    if (includeTitle(branch)) {
      if (!branch.isLeaf && branch.children?.some(child => includeTitle(child)))
        set(state => ({
          treeProps: {
            ...state.treeProps,
            expandedKeys: [...state.treeProps.expandedKeys, branch.key]
          }
        }));

      return branch;
    }

    if (branch.children) {
      const children: TreeDataNode[] = [];
      branch.children.forEach(child => {
        const newChild = filterBranch(child);
        if (newChild)
          children.push(newChild);
      });

      if (children.length) {
        set(state => ({
          treeProps: {
            ...state.treeProps,
            expandedKeys: [...state.treeProps.expandedKeys, branch.key]
          }
        }));

        return { ...branch, children };
      }

      return null;
    }

    return null;
  }

  const filteredTree: TreeDataNode[] = [];
  treeData.forEach(branch => {
    let newBranch = filterBranch(branch);
    if (newBranch) {
      if (activeNodes.length) {
        const [, node] = activeTreeNodeClassName(newBranch, activeNodes);
        newBranch = node;
      }

      filteredTree.push(newBranch);
      set(state => ({
        treeProps: {
          ...state.treeProps,
          expandedKeys: [...state.treeProps.expandedKeys, newBranch.key]
        }
      }));
    }
  });

  set(state => ({
    searchValue: value,
    treeProps: {
      ...state.treeProps,
      treeData: filteredTree
    }
  }));
};

const handleChangeTopology: SlideHandle<string> = (value, set, get) => {
  const requestItem = get().topologies.find(t => getTopologyTypeString(t) === value);
  void fetchTopologyData(requestItem, set, get, setTopologyDataNewData(set, get)).then(({ data: { data: { content: [{ layouts }] } } }: AxiosResponse<{ data: Tab<TopologyBox>; }, TopologyRequest>) => {
    if (!layouts)
      return;

    set({
      layoutSelectProps: {
        options: layouts.map(l => ({ value: l.label, label: l.label })),
        value: layouts.find(l => l.default).label || layouts[0].label
      }
    });
  });
};

//
// Helpers
//

export const getTopologyTypeString = (requestItem: TopologyRequestItem) => {
  const { type, item_id } = requestItem;
  return item_id ? `${type}&${item_id}` : type;
};

export const makeTreeDataProcess = (data: SizedObject[], fabricHotfix = false): TreeData => {
  const treeData: TreeData = {
    keys: { keys: [], count: 0 },
    data: []
  };

  function getNodes(obj: SizedObject, type: string[]): TreeDataNode {
    if (!('children' in obj)) {
      treeData.keys.count++;

      return {
        title: obj.longLabel,
        key: obj.id,
        isLeaf: true,
        checkable: true,
        type
      };
    }

    // device
    if (obj.id === obj.children[0].id) {
      treeData.keys.count++;

      return {
        className: obj.subsystem ? 'xm-subsystem-header' : '',
        title: obj.longLabel,
        key: obj.id,
        isLeaf: true,
        checkable: true,
        type
      };
    }

    const newChildren: TreeDataNode[] = [];
    obj.children.forEach(child => {
      const newType = obj.type ? [...type, obj.type] : [...type];
      newChildren.push(getNodes(child, newType));
    });

    treeData.keys.count++;
    return {
      title: obj.longLabel,
      key: obj.id,
      className: obj.subsystem ? 'xm-subsystem-header' : '',
      isLeaf: false,
      checkable: true,
      children: obj.children[0].subsystem ? newChildren : newChildren.sort((a, b) => GLOB.naturalSort(a.title, b.title)),
      type
    };
  }

  // !HOTFIX Fabrisc
  let tmpData = [...data];
  if (fabricHotfix) {
    const newChildren: SizedObject[] = [];
    tmpData.forEach(device => {
      if ('children' in device)
        newChildren.push(...device.children);
    });

    tmpData = [{
      ...tmpData[0],
      children: newChildren
    }];
  }

  tmpData.forEach(group => {
    const firstLevel: TreeDataNode = {
      title: group.treeNodeLabel || group.label,
      key: group.id,
      className: 'xm-first-level',
      checkable: false,
      selectable: false,
      children: [...getNodes(group, []).children]
    };

    treeData.data.push(firstLevel);
  });

  return treeData;
};