import { CaretDownOutlined } from '@ant-design/icons';
import { Empty, Spin, Tree } from 'antd';
import type { AntTreeNodeProps, EventDataNode } from 'antd/es/tree';
import { FC, FocusEvent, ReactNode, SyntheticEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { useGroupsAclStore, useGroupsStore } from '../../../store/storeUserManagement';
import applyAclTreeActions, { TreeAction } from '../../helpers/applyAclTreeActions';
import { iTreeData } from '../../interfaces/types';
import '../../style/ACL.less';
import GroupACLTreeNodeTitle from './GroupACLTreeNodeTitle';
import useGroupAclTreeSearch from './useGroupAclTreeSearch';
import useGroupAclTreeShiftSelection from './useGroupAclTreeShiftSelection';

interface TreeCheckInfo {
  readonly checked: boolean;
  readonly checkedNodes: iTreeData[];
  readonly node: EventDataNode<iTreeData>;
  readonly nativeEvent: MouseEvent;
}

interface TreeSelectInfo {
  readonly selected: boolean;
  readonly node: EventDataNode<iTreeData>;
  readonly nativeEvent: MouseEvent;
}

type AntdCheckedKeys = { checked?: string[]; halfChecked?: string[]; } | string[];

const isNodeChecked = (checkedKeys: AntdCheckedKeys, nodeKey: string): boolean => {
  if (Array.isArray(checkedKeys)) {
    return checkedKeys.includes(nodeKey);
  }
  return checkedKeys.checked?.includes(nodeKey) ?? false;
};

const resolveTreeNodeKey = (targetElement: HTMLElement | null): string | undefined => {
  const titleElement: HTMLElement | null = targetElement?.closest<HTMLElement>('[data-tree-node-key]') ?? null;
  if (titleElement?.dataset.treeNodeKey) {
    return titleElement.dataset.treeNodeKey;
  }
  const treeNodeElement: HTMLElement | null = targetElement?.closest<HTMLElement>('.ant-tree-treenode') ?? null;
  return treeNodeElement?.querySelector<HTMLElement>('[data-tree-node-key]')?.dataset.treeNodeKey;
};

const GroupACLTree: FC = () => {
  const { selectedDataGroup, tabKeyGroup } = useGroupsStore(useShallow((state) => ({
    selectedDataGroup: state.selectedDataGroup,
    tabKeyGroup: state.tabKeyGroup,
  })));
  const {
    autoExpandParent,
    checkedACL,
    checkedKeys,
    expandedKeysVsID,
    getDataACLTree,
    isEditedTree,
    isLoadingACLtreeData,
    managed,
    nodeTitles,
    parentMapping,
    searchValue,
    setAclState,
    setAutoExpandParent,
    setGroupExpandedKeys,
    setIsEditedTree,
    setSearchValue,
    startingACL,
    treeDataACL,
  } = useGroupsAclStore(useShallow((state) => ({
    autoExpandParent: state.autoExpandParent,
    checkedACL: state.checkedACL,
    checkedKeys: state.checkedKeys,
    expandedKeysVsID: state.expandedKeysVsID,
    getDataACLTree: state.getDataACLTree,
    isEditedTree: state.isEditedTree,
    isLoadingACLtreeData: state.isLoadingACLtreeData,
    managed: state.managed,
    nodeTitles: state.nodeTitles,
    parentMapping: state.parentMapping,
    searchValue: state.searchValue,
    setAclState: state.setAclState,
    setAutoExpandParent: state.setAutoExpandParent,
    setGroupExpandedKeys: state.setGroupExpandedKeys,
    setIsEditedTree: state.setIsEditedTree,
    setSearchValue: state.setSearchValue,
    startingACL: state.startingACL,
    treeDataACL: state.treeDataACL,
  })));

  // nodeMap mutated in place; use getState() to avoid re-renders.
  const getNodeMap = useCallback(() => useGroupsAclStore.getState().nodeMap, []);
  const expandedKeys = useMemo(
    () => (selectedDataGroup?.key ? expandedKeysVsID?.[selectedDataGroup.key] ?? [] : []),
    [expandedKeysVsID, selectedDataGroup?.key],
  );
  const { treeDataWithSearch } = useGroupAclTreeSearch({
    parentMapping,
    searchValue,
    treeDataACL,
  });
  const {
    getShiftRangeKeys,
    handleNodeMouseEnter,
    handleTreeMouseLeave,
    setLastClickedKey,
  } = useGroupAclTreeShiftSelection({
    groupKey: selectedDataGroup?.key,
    parentMapping,
    treeDataACL,
  });

  useEffect(() => {
    if (tabKeyGroup === '2' && !isEditedTree) {
      void getDataACLTree();
    }
  }, [selectedDataGroup?.key, tabKeyGroup, isEditedTree, getDataACLTree]);

  useEffect(() => {
    setIsEditedTree(false);
    setSearchValue('');
    setAutoExpandParent(false);
  }, [selectedDataGroup?.key, setAutoExpandParent, setIsEditedTree, setSearchValue]);

  const onCheck = useCallback((
    _checkedKeys: string[],
    info: TreeCheckInfo
  ): void => {
    const nodeKey: string = String(info.node.key);
    const isActuallyChecked = info.checked ?? !(info.node as unknown as { checked?: boolean; }).checked;
    const rangeKeys: string[] = info.nativeEvent?.shiftKey ? getShiftRangeKeys(nodeKey) : [];
    const actions: TreeAction[] = rangeKeys.length
      ? rangeKeys.map((rangeKey: string) => ({
        node: rangeKey,
        status: isActuallyChecked ? 'granted' : 'denied',
      }))
      : [{ node: nodeKey, status: 'cycle' }];
    setLastClickedKey(nodeKey);
    const result = applyAclTreeActions({
      actions,
      checkedACL,
      checkedKeys,
      managed,
      nodeMap: getNodeMap(),
      nodeTitles,
      parentMapping,
      startingACL: startingACL ?? [],
      treeDataACL,
    });
    setAclState({
      checkedACL: result.checkedACL,
      checkedKeys: result.checkedKeys,
      isEditedTree: true,
      treeDataACL: result.treeDataACL,
    });
  }, [
    checkedACL,
    checkedKeys,
    getNodeMap,
    getShiftRangeKeys,
    managed,
    nodeTitles,
    parentMapping,
    setAclState,
    setLastClickedKey,
    startingACL,
    treeDataACL,
  ]);

  const onExpand = useCallback((newExpandedKeys: string[]): void => {
    if (isLoadingACLtreeData) return;
    setGroupExpandedKeys(newExpandedKeys);
    setAutoExpandParent(false);
  }, [isLoadingACLtreeData, setAutoExpandParent, setGroupExpandedKeys]);

  const onSelect = useCallback((
    _selectedKeys: string[],
    info: TreeSelectInfo
  ): void => {
    if (info.nativeEvent?.shiftKey) {
      const nodeKey: string = String(info.node.key);
      const isChecked: boolean = isNodeChecked(checkedKeys, nodeKey);
      onCheck([], {
        checked: !isChecked,
        checkedNodes: [],
        node: info.node,
        nativeEvent: info.nativeEvent,
      });
    }
  }, [checkedKeys, onCheck]);
  const onTreeMouseOver = useCallback((event: SyntheticEvent<HTMLDivElement>): void => {
    const targetElement: HTMLElement | null = event.target instanceof HTMLElement ? event.target : null;
    const nodeKey: string | undefined = resolveTreeNodeKey(targetElement);
    if (nodeKey) {
      handleNodeMouseEnter(nodeKey);
    }
  }, [handleNodeMouseEnter]);
  const onTreeFocus = useCallback((event: FocusEvent<HTMLDivElement>): void => {
    const targetElement: HTMLElement | null = event.target instanceof HTMLElement ? event.target : null;
    const nodeKey: string | undefined = resolveTreeNodeKey(targetElement);
    if (nodeKey) {
      handleNodeMouseEnter(nodeKey);
    }
  }, [handleNodeMouseEnter]);

  const ACL_TREE_NODE_HEIGHT = 28;

  const wrapperRef = useRef<HTMLDivElement>(null);
  const [treeHeight, setTreeHeight] = useState(400);
  const hasTreeData = !!treeDataACL?.length;

  useEffect(() => {
    if (!hasTreeData) return;
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const cardBody = wrapper.closest<HTMLElement>('.ant-card-body');
    if (!cardBody) return;
    const update = () => {
      const style = getComputedStyle(cardBody);
      const maxH = parseFloat(style.maxHeight);
      if (!maxH || isNaN(maxH)) return;
      const padTop = parseFloat(style.paddingTop) || 0;
      const padBot = parseFloat(style.paddingBottom) || 0;
      setTreeHeight(Math.floor(maxH - padTop - padBot));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [hasTreeData]);

  const renderTitle = useCallback((node: iTreeData): ReactNode => {
    const nodeKey: string = String(node.key);
    return <GroupACLTreeNodeTitle
      nodeKey={nodeKey}
      searchValue={searchValue}
      title={typeof node.title === 'string' ? node.title : nodeKey}
    />;
  }, [searchValue]);

  return (
    <div data-testid="acl-tree" data-loading={isLoadingACLtreeData}>
      <Spin spinning={isLoadingACLtreeData}>
        {treeDataACL?.length ? (
          <div ref={wrapperRef} className="xm-acl-tree-wrapper" onFocus={onTreeFocus} onMouseLeave={handleTreeMouseLeave} onMouseOver={onTreeMouseOver}>
            <Tree
              disabled={!selectedDataGroup}
              className="xm-acl-tree"
              treeData={treeDataWithSearch}
              checkedKeys={checkedKeys}
              onCheck={onCheck}
              expandedKeys={expandedKeys}
              onExpand={onExpand}
              onSelect={onSelect}
              autoExpandParent={autoExpandParent}
              checkable
              showLine
              switcherIcon={({ expanded }: AntTreeNodeProps) => <CaretDownOutlined rotate={expanded ? 0 : -90} />}
              checkStrictly
              height={treeHeight}
              itemHeight={ACL_TREE_NODE_HEIGHT}
              titleRender={renderTitle}
            />
          </div>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
        )}
      </Spin>
    </div>
  );
};

export default GroupACLTree;
