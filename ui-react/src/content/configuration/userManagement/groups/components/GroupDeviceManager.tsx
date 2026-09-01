import { ClearOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { CheckInfo } from '@rc-component/tree/es/Tree';
import { Button, Card, Empty, Popconfirm, Spin, Tooltip, Tree } from 'antd';
import { AxiosError } from 'axios';
import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import XmSaveButton from 'src/component/saveButton/XmSaveButton';
import { Log } from 'src/service/log.service';
import { putApi } from 'src/util/apiCalls';
import { useGroupsAclStore, useGroupsStore } from '../../store/storeUserManagement';
import { filterHwTypeNodes } from '../helpers/functions';
import { GROUPS_API_URL } from '../interfaces/constants';
import { CheckedNodesPosition, iTreeData } from '../interfaces/types';

const GroupDeviceManager: FC = () => {
  const treeDataDeviceManagerGroup = useGroupsStore(s => s.treeDataDeviceManagerGroup);
  const isDataEditedGroup = useGroupsStore(s => s.isDataEditedGroup);
  const setIsDataEditedGroup = useGroupsStore(s => s.setIsDataEditedGroup);
  const checkedKeysManagesGroup = useGroupsStore(s => s.checkedKeysManagesGroup);
  const setCheckedKeysManagesGroup = useGroupsStore(s => s.setCheckedKeysManagesGroup);
  const isLoadingDataGroup = useGroupsStore(s => s.isLoadingDataGroup);
  const selectedDataGroup = useGroupsStore(s => s.selectedDataGroup);
  const isEditedTreeDeviceManager = useGroupsStore(s => s.isEditedTreeDeviceManager);
  const setIsEditedTreeDeviceManager = useGroupsStore(s => s.setIsEditedTreeDeviceManager);
  const setIsLoadingDataGroup = useGroupsStore(s => s.setIsLoadingDataGroup);

  const [autoExpandParent, setAutoExpandParent] = useState<boolean>(true);
  const [expandedKeysGroupDeviceManager, setExpandedKeysGroupDeviceManager] = useState<string[]>([]);
  const [classNodesGroupEdit, setClassNodesGroupEdit] = useState<CheckedNodesPosition[]>([]);
  const [hwTypeNodesGroupEdit, setHwTypeNodesGroupEdit] = useState<CheckedNodesPosition[]>([]);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const notificationShown = useRef(false);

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
    if (!parentChildrenMap.size || !checkedKeysManagesGroup.length) return new Set<string>();

    const parents = new Set<string>();

    for (const [parent, children] of parentChildrenMap.entries()) {
      if (children.some(childKey => checkedKeysManagesGroup.includes(childKey))) {
        parents.add(parent);
      }
    }

    return parents;
  }, [parentChildrenMap, checkedKeysManagesGroup]);

  useEffect(() => {
    if (!parentChildrenMap.size) return;

    if (!checkedKeysManagesGroup.length) {
      setExpandedKeysGroupDeviceManager([]);
      return;
    }

    const newExpandedKeys = [...new Set([
      ...checkedKeysManagesGroup,
      ...parentsOfSelected
    ])];

    setAutoExpandParent(true);
    setExpandedKeysGroupDeviceManager(newExpandedKeys);
  }, [checkedKeysManagesGroup, parentChildrenMap, parentsOfSelected]);

  useEffect(() => {
    if (!isDataEditedGroup) {
      setCheckedKeysManagesGroup([]);
      setExpandedKeysGroupDeviceManager([]);
    }
  }, [isDataEditedGroup]);

  useEffect(() => {
    if (isEditedTreeDeviceManager && !notificationShown.current && !isSaving) {
      Log.info('Please save DM tree');
      notificationShown.current = true;
    }
    if (!isEditedTreeDeviceManager) {
      notificationShown.current = false;
    }
  }, [isEditedTreeDeviceManager, isSaving]);

  const onCheck = useCallback((checkedValues: string[], info: CheckInfo<iTreeData>) => {
    setIsEditedTreeDeviceManager(true);
    const treeLengthClass = treeDataDeviceManagerGroup.length;
    const positionArrayClass = Array.from(Array(treeLengthClass), (_, index) => `0-${index}`);

    setClassNodesGroupEdit(info.checkedNodesPositions.filter(obj => positionArrayClass.includes(obj.pos)));
    setHwTypeNodesGroupEdit(info.checkedNodesPositions.filter(obj => !positionArrayClass.includes(obj.pos)));
    setCheckedKeysManagesGroup(checkedValues);

    const findAllParentRelations = () => {
      const allParentKeys = new Map<string, string[]>();

      const processTree = (data: iTreeData[], parentKey: string | null = null) => {
        for (const item of data) {
          const itemKey = typeof item.key === 'string' ? item.key : '';

          if (parentKey) {
            if (!allParentKeys.has(itemKey)) {
              allParentKeys.set(itemKey, []);
            }
            allParentKeys.get(itemKey)?.push(parentKey);
          }

          if (item.children?.length > 0) {
            processTree(item.children, itemKey);
          }
        }
      };

      processTree(treeDataDeviceManagerGroup);
      return allParentKeys;
    };

    const getParentKeys = (checked: string[]): string[] => {
      const parentRelations = findAllParentRelations();
      const parentKeys = new Set<string>();

      const collectParents = (key: string) => {
        const parents = parentRelations.get(key) || [];
        for (const parent of parents) {
          parentKeys.add(parent);
          collectParents(parent);
        }
      };

      checked.forEach(collectParents);
      return Array.from(parentKeys);
    };

    const shouldBeExpanded = (key: string): boolean => {
      if (checkedValues.includes(key)) return true;
      const children = parentChildrenMap.get(key) || [];
      if (children.some(childKey => checkedValues.includes(childKey))) return true;

      return children.some(childKey => shouldBeExpanded(childKey));
    };

    const allParentKeys = getParentKeys(checkedValues);

    const filteredCurrentKeys = expandedKeysGroupDeviceManager.filter(key => shouldBeExpanded(key));

    const uniqueExpandedKeys = [...new Set([
      ...filteredCurrentKeys,
      ...checkedValues,
      ...allParentKeys,
      ...Array.from(parentsOfSelected)
    ])];

    setAutoExpandParent(false);
    setExpandedKeysGroupDeviceManager(uniqueExpandedKeys);
  }, [treeDataDeviceManagerGroup, expandedKeysGroupDeviceManager, parentChildrenMap]);

  const onExpand = useCallback((newExpandedKeys: string[]) => {
    const uniqueExpandedKeys = [...new Set([
      ...newExpandedKeys,
      ...Array.from(parentsOfSelected)
    ])];

    setAutoExpandParent(false);
    setExpandedKeysGroupDeviceManager(uniqueExpandedKeys);
  }, [parentsOfSelected]);

  const saveDeviceManagerData = async (clearMode = false) => {
    setIsSaving(true);
    setIsLoadingDataGroup(true);
    try {
      await putApi(GROUPS_API_URL.ALL + selectedDataGroup?.key.toString(), {
        manages: {
          class: clearMode ? [] : classNodesGroupEdit?.map((obj) => obj.node.key),
          hwType: clearMode ? [] : filterHwTypeNodes(hwTypeNodesGroupEdit, classNodesGroupEdit),
        }
      });
      useGroupsAclStore.getState().invalidateGroupCache(selectedDataGroup?.key.toString());
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      Log.success('DM tree saved successfully!');
      if (!clearMode && (classNodesGroupEdit?.length !== 0 || hwTypeNodesGroupEdit?.length !== 0)) {
        setIsDataEditedGroup(true);
      } else {
        setIsDataEditedGroup(false);
      }
      setIsEditedTreeDeviceManager(false);
      setIsLoadingDataGroup(false);
      setIsSaving(false);
    }
  };

  const handleClearDeviceManager = async () => {
    setIsSaving(true);
    setCheckedKeysManagesGroup([]);
    setExpandedKeysGroupDeviceManager([]);
    setClassNodesGroupEdit([]);
    setHwTypeNodesGroupEdit([]);
    setIsEditedTreeDeviceManager(true);
    await saveDeviceManagerData(true);
  };

  const handleSaveDeviceManager = async () => {
    setIsSaving(true);
    await saveDeviceManagerData(false);
  };

  return (
    <Card
      className='xm-users-group-manage-acl'
      title='Device manager'
      extra={
        selectedDataGroup && (
          <>
            <XmSaveButton
              onClick={handleSaveDeviceManager}
              type='text'
              htmlType='submit'
              title='Save DM tree'
              className='hover-info'
              isTouched={isEditedTreeDeviceManager}
              disabled={!isEditedTreeDeviceManager}
              style={{ fontSize: '16px' }}
              size='large'
            />
            <Button
              type='link'
              icon={
                <Tooltip title='Clear DM tree'>
                  <Popconfirm
                    title='Clear DM tree?'
                    onConfirm={handleClearDeviceManager}
                    icon={<QuestionCircleOutlined style={{ color: '#c00' }} />}
                  >
                    <a>
                      <ClearOutlined style={{ fontSize: '16px' }} />
                    </a>
                  </Popconfirm>
                </Tooltip>
              }
              size='large'
              disabled={!checkedKeysManagesGroup.length}
            />
          </>
        )
      }
    >
      <Spin spinning={isLoadingDataGroup}>
        {treeDataDeviceManagerGroup?.length ? (
          <Tree
            treeData={treeDataDeviceManagerGroup}
            checkedKeys={checkedKeysManagesGroup}
            onCheck={onCheck}
            expandedKeys={expandedKeysGroupDeviceManager}
            autoExpandParent={autoExpandParent}
            onExpand={onExpand}
            checkable
            style={{ height: 'calc(100vh - 325px)', overflowY: 'auto' }}
            disabled={selectedDataGroup?.key === 1}
          />
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
        )}
      </Spin>
    </Card>
  );
};

export default GroupDeviceManager;
