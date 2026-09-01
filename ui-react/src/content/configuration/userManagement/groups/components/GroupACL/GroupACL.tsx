import { ClearOutlined, ImportOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Button, Card, Col, Divider, Input, Popconfirm, Row, Space, Tooltip } from 'antd';
import { AxiosError } from 'axios';
import { FC, useCallback, useEffect, useState } from 'react';
import XmSaveButton from 'src/component/saveButton/XmSaveButton';
import GroupACLTree from "src/content/configuration/userManagement/groups/components/GroupACLTree/GroupACLTree";
import { Log } from 'src/service/log.service';
import { useShallow } from 'zustand/shallow';
import { useGroupsAclStore, useGroupsStore } from '../../../store/storeUserManagement';
import {
  deleteTreeRulesAPI,
  putTreeAclAPI
} from '../../api/GroupsAPI';
import GroupImportRules from '../GroupImportRules/GroupImportRules';
import './GroupACL.less';

const { Search } = Input;

const buildAclDiff = (checkedACL: Record<string, boolean> | null | undefined, startingACL: string[] | null): Record<string, boolean> => {
  if (!checkedACL || !startingACL) {
    return {};
  }
  const startingSet = new Set(startingACL);
  const nextDiff: Record<string, boolean> = { ...checkedACL };
  Object.keys(checkedACL).forEach((key: string) => {
    const isGranted: boolean = Boolean(nextDiff[key]);
    const existsInStarting: boolean = startingSet.has(key);
    if ((isGranted && existsInStarting) || (!isGranted && !existsInStarting)) {
      delete nextDiff[key];
    }
  });
  return nextDiff;
};

const updateStartingAcl = (startingACL: string[] | null, diff: Record<string, boolean>): string[] => {
  const nextStartingACL: Set<string> = new Set<string>(startingACL ?? []);
  Object.entries(diff).forEach(([key, isGranted]: [string, boolean]) => {
    if (isGranted) {
      nextStartingACL.add(key);
      return;
    }
    nextStartingACL.delete(key);
  });
  return Array.from(nextStartingACL);
};

const GroupACL: FC = () => {
  const {
    adminKeys,
    checkedACL,
    checkedKeys,
    flatList,
    getDataACLTree,
    invalidateGroupCache,
    isEditedTree,
    nodeTitles,
    resetTitles,
    setAutoExpandParent,
    setCheckedACL,
    setCopyRowKeys,
    setGroupExpandedKeys,
    setIsCopyModalOpen,
    setIsEditedTree,
    setIsLoadingACLtreeData,
    setSearchValue,
    setStartingACL,
    startingACL,
    treeDataACL,
    parentMapping,
  } = useGroupsAclStore(useShallow((state) => ({
    adminKeys: state.adminKeys,
    checkedACL: state.checkedACL,
    checkedKeys: state.checkedKeys,
    flatList: state.flatList,
    getDataACLTree: state.getDataACLTree,
    invalidateGroupCache: state.invalidateGroupCache,
    isEditedTree: state.isEditedTree,
    nodeTitles: state.nodeTitles,
    resetTitles: state.resetTitles,
    setAutoExpandParent: state.setAutoExpandParent,
    setCheckedACL: state.setCheckedACL,
    setCopyRowKeys: state.setCopyRowKeys,
    setGroupExpandedKeys: state.setGroupExpandedKeys,
    setIsCopyModalOpen: state.setIsCopyModalOpen,
    setIsEditedTree: state.setIsEditedTree,
    setIsLoadingACLtreeData: state.setIsLoadingACLtreeData,
    setSearchValue: state.setSearchValue,
    setStartingACL: state.setStartingACL,
    startingACL: state.startingACL,
    treeDataACL: state.treeDataACL,
    parentMapping: state.parentMapping,
  })));
  const { selectedDataGroup } = useGroupsStore(useShallow((state) => ({
    selectedDataGroup: state.selectedDataGroup,
  })));
  const [localSearchValue, setLocalSearchValue] = useState('');

  useEffect(() => {
    setLocalSearchValue('');
  }, [selectedDataGroup?.key]);

  const onSearch = useCallback(
    (value: string) => {
      const trimmedValue = value.trim();
      if (!trimmedValue) {
        setLocalSearchValue('');
        setSearchValue('');
        setAutoExpandParent(false);
        return;
      }

      const expandedKeysSet = new Set<string>();
      const needle = trimmedValue.toLowerCase();

      for (const item of flatList) {
        if (!item.title.toLowerCase().includes(needle)) continue;
        let currentParent = parentMapping[item.key];
        while (currentParent) {
          expandedKeysSet.add(currentParent);
          currentParent = parentMapping[currentParent];
        }
      }

      const newExpandedKeys = Array.from(expandedKeysSet);
      setGroupExpandedKeys(newExpandedKeys);
      setLocalSearchValue(trimmedValue);
      setSearchValue(trimmedValue);
      setAutoExpandParent(true);
    },
    [flatList, parentMapping, setGroupExpandedKeys, setSearchValue, setAutoExpandParent]
  );

  const onSaveTree = async () => {
    setIsLoadingACLtreeData(true);
    try {
      const diff: Record<string, boolean> = buildAclDiff(checkedACL, startingACL);
      await putTreeAclAPI(selectedDataGroup?.key.toString(), diff);
      invalidateGroupCache(selectedDataGroup?.key.toString());
      setCheckedACL(null);
      setStartingACL(updateStartingAcl(startingACL, diff));
      Log.success('ACL tree Saved Successfully');
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message || 'Error saving ACL tree', axiosError);
    } finally {
      setIsEditedTree(false);
      setIsLoadingACLtreeData(false);
      resetTitles(treeDataACL, nodeTitles);
    }
  };

  const deleteRulesTree = async () => {
    try {
      await deleteTreeRulesAPI(selectedDataGroup?.key.toString());
      invalidateGroupCache(selectedDataGroup?.key.toString());
      await getDataACLTree();
      Log.success('Group cleared successfully');
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message || 'Error clearing ACL tree', axiosError);
    } finally {
      setIsEditedTree(false);
    }
  };

  const copyOpen = () => {
    setCopyRowKeys([]);
    setIsCopyModalOpen(true);
  };

  // Derive flag inline to avoid extra memo.
  const hasOnlyAdminItems =
    checkedKeys?.checked?.length > 0 &&
    adminKeys.size > 0 &&
    checkedKeys.checked.every((key) => adminKeys.has(key));

  return (
    <Row>
      <Col span={24}>
        <Card
          className='xm-users-group-manage-acl'
          title='Device class'
          extra={
            selectedDataGroup && (
              <Space size={4} separator={<Divider orientation='vertical' className='xm-users-group-manage-acl__divider' />}>
                <Search
                  style={{ width: 200, marginRight: 8, marginTop: 2 }}
                  placeholder='Search tree...'
                  value={localSearchValue}
                  onSearch={onSearch}
                  allowClear
                  onChange={(e) => {
                    setLocalSearchValue(e.target.value);
                    if (!e.target.value) {
                      onSearch('');
                    }
                  }}
                />
                <Space size={0}>
                  <XmSaveButton
                    type='text'
                    htmlType='submit'
                    title='Save ACL tree'
                    className='hover-info'
                    isTouched={isEditedTree}
                    disabled={!isEditedTree}
                    onClick={onSaveTree}
                    style={{ fontSize: '16px' }}
                    size='large'
                  />
                  <Button
                    disabled={!checkedKeys?.checked?.length || hasOnlyAdminItems}
                    type='link'
                    icon={
                      <Tooltip title='Clear ACL tree'>
                        <Popconfirm
                          title='Clear ACL tree?'
                          onConfirm={deleteRulesTree}
                          icon={<QuestionCircleOutlined style={{ color: '#c00' }} />}
                        >
                          <a data-testid="acl-clear-tree">
                            <ClearOutlined style={{ fontSize: '16px' }} />
                          </a>
                        </Popconfirm>
                      </Tooltip>
                    }
                    size='large'
                  />

                  <Button
                    type='link'
                    icon={
                      <Tooltip title='Import Rules'>
                        <a onClick={copyOpen}><ImportOutlined style={{ fontSize: '16px' }} /></a>
                        <GroupImportRules />
                      </Tooltip>
                    }
                    size='large'
                  />
                </Space>
              </Space>
            )
          }
        >
          <GroupACLTree />
        </Card>
      </Col>
    </Row>
  );
};

export default GroupACL;
