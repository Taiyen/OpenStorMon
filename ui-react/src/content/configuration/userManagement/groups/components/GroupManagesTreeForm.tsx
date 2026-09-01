import { CheckInfo } from '@rc-component/tree/es/Tree';
import { Empty, Spin, Tree } from 'antd';
import { FC, useCallback, useEffect, useMemo, useState } from 'react';
import { useGroupsStore } from '../../store/storeUserManagement';
import { CheckedNodesPosition, iTreeData } from '../interfaces/types';

interface Props {
  setHwTypeNodesGroupNew: (nodes: CheckedNodesPosition[]) => void;
  setClassNodesGroupNew: (nodes: CheckedNodesPosition[]) => void;
}

const GroupManagesTreeForm: FC<Props> = ({ setHwTypeNodesGroupNew, setClassNodesGroupNew }) => {
  const isLoadingDataGroup = useGroupsStore(s => s.isLoadingDataGroup);
  const treeDataDeviceManagerGroup = useGroupsStore(s => s.treeDataDeviceManagerGroup);
  const isDataEditedGroup = useGroupsStore(s => s.isDataEditedGroup);
  const setIsDataEditedGroup = useGroupsStore(s => s.setIsDataEditedGroup);
  const setCheckedKeysGroupDeviceManager = useGroupsStore(s => s.setCheckedKeysGroupDeviceManager);
  const checkedKeysGroupDeviceManager = useGroupsStore(s => s.checkedKeysGroupDeviceManager);

  const [autoExpandParent, setAutoExpandParent] = useState<boolean>(true);
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);

  const parentChildrenMap = useMemo(() => {
    if (!treeDataDeviceManagerGroup?.length) return new Map<string, string[]>();

    const parentToChildren = new Map<string, string[]>();

    const processNode = (items: iTreeData[], parentKey: string | null = null) => {
      for (const item of items) {
        const itemKey = typeof item.key === 'string' ? item.key : '';

        if (parentKey) {
          if (!parentToChildren.has(parentKey)) {
            parentToChildren.set(parentKey, []);
          }
          parentToChildren.get(parentKey)?.push(itemKey);
        }

        if (item.children?.length > 0) {
          processNode(item.children, itemKey);
        }
      }
    };

    processNode(treeDataDeviceManagerGroup);
    return parentToChildren;
  }, [treeDataDeviceManagerGroup]);

  const parentsOfSelected = useMemo(() => {
    if (!parentChildrenMap.size || !checkedKeysGroupDeviceManager.length) return new Set<string>();

    const parents = new Set<string>();

    for (const [parent, children] of parentChildrenMap.entries()) {
      if (children.some(childKey => checkedKeysGroupDeviceManager.includes(childKey))) {
        parents.add(parent);
      }
    }

    return parents;
  }, [parentChildrenMap, checkedKeysGroupDeviceManager]);

  useEffect(() => {
    if (!parentChildrenMap.size) return;

    if (!checkedKeysGroupDeviceManager.length) {
      setExpandedKeys([]);
      return;
    }

    const newExpandedKeys = [...new Set([
      ...checkedKeysGroupDeviceManager,
      ...parentsOfSelected
    ])];

    setAutoExpandParent(true);
    setExpandedKeys(newExpandedKeys);
  }, [checkedKeysGroupDeviceManager, parentChildrenMap, parentsOfSelected]);

  useEffect(() => {
    if (!isDataEditedGroup) {
      setCheckedKeysGroupDeviceManager([]);
      setExpandedKeys([]);
    }
  }, [isDataEditedGroup, setCheckedKeysGroupDeviceManager]);

  const onCheck = useCallback((checkedValues: string[], info: CheckInfo<iTreeData>) => {
    const treeLengthClass = treeDataDeviceManagerGroup.length;
    const positionArrayClass = Array.from(Array(treeLengthClass), (_, index) => `0-${index}`);
    setClassNodesGroupNew(info.checkedNodesPositions.filter(obj => positionArrayClass.includes(obj.pos)));
    setHwTypeNodesGroupNew(
      info.checkedNodesPositions.filter(obj => !positionArrayClass.includes(obj.pos))
    );
    setIsDataEditedGroup(true);
    setCheckedKeysGroupDeviceManager(checkedValues);

    const shouldBeExpanded = (key: string): boolean => {
      if (checkedValues.includes(key)) return true;

      const children = parentChildrenMap.get(key) || [];
      if (children.some(childKey => checkedValues.includes(childKey))) return true;

      return children.some(childKey => shouldBeExpanded(childKey));
    };

    const filteredCurrentKeys = expandedKeys.filter(key => shouldBeExpanded(key));

    const uniqueExpandedKeys = [...new Set([
      ...filteredCurrentKeys,
      ...checkedValues,
      ...Array.from(parentsOfSelected)
    ])];

    setAutoExpandParent(false);
    setExpandedKeys(uniqueExpandedKeys);
  }, [treeDataDeviceManagerGroup, expandedKeys, parentChildrenMap, parentsOfSelected, setClassNodesGroupNew, setHwTypeNodesGroupNew, setIsDataEditedGroup, setCheckedKeysGroupDeviceManager]);

  const onExpand = useCallback((newExpandedKeys: string[]) => {
    const uniqueExpandedKeys = [...new Set([
      ...newExpandedKeys,
      ...Array.from(parentsOfSelected)
    ])];

    setAutoExpandParent(false);
    setExpandedKeys(uniqueExpandedKeys);
  }, [parentsOfSelected]);

  return (
    <Spin spinning={isLoadingDataGroup}>
      {treeDataDeviceManagerGroup?.length ? (
        <Tree
          treeData={treeDataDeviceManagerGroup}
          checkedKeys={checkedKeysGroupDeviceManager}
          expandedKeys={expandedKeys}
          autoExpandParent={autoExpandParent}
          onExpand={onExpand}
          onCheck={onCheck}
          checkable
        />
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
      )}
    </Spin>
  );
};

export default GroupManagesTreeForm;
