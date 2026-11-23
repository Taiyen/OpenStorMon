import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Button, Card, Input, Menu, Spin } from 'antd';
import { AxiosError } from 'axios';
import { ChangeEvent, FC, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Log } from 'src/service/log.service';
import { useGroupsAclStore, useGroupsStore, useUsersGroupsStore } from '../../store/storeUserManagement';

interface TreeDataState {
  allowedKeys: string[];
  expanded: string[];
  hasAllowedItems: boolean;
}

import { getServersAPI } from '../api/GroupsAPI';
import GroupModal from './GroupModal';

const GroupCreate: FC = () => {
  const groupData = useUsersGroupsStore(s => s.groupData);
  const loadingUserGroupData = useUsersGroupsStore(s => s.loadingUserGroupData);

  const setTreeDataACL = useGroupsAclStore(s => s.setTreeDataACL);
  const setIsEditedTree = useGroupsAclStore(s => s.setIsEditedTree);
  const setGroupExpandedKeys = useGroupsAclStore(s => s.setGroupExpandedKeys);

  const setIsEditingGroup = useGroupsStore(s => s.setIsEditingGroup);
  const dataGroups = useGroupsStore(s => s.dataGroups);
  const setDataGroups = useGroupsStore(s => s.setDataGroups);
  const setIsEditingModeGroup = useGroupsStore(s => s.setIsEditingModeGroup);
  const setIsModalOpenGroup = useGroupsStore(s => s.setIsModalOpenGroup);
  const setIsLoadingDataGroup = useGroupsStore(s => s.setIsLoadingDataGroup);
  const setCheckedKeysManagesGroup = useGroupsStore(s => s.setCheckedKeysManagesGroup);
  const setIsDataEditedGroup = useGroupsStore(s => s.setIsDataEditedGroup);
  const selectedDataGroup = useGroupsStore(s => s.selectedDataGroup);
  const setSelectedDataGroup = useGroupsStore(s => s.setSelectedDataGroup);
  const setIsEditedTreeDeviceManager = useGroupsStore(s => s.setIsEditedTreeDeviceManager);
  const setTabKeyGroup = useGroupsStore(s => s.setTabKeyGroup);

  const [inputSearch, setInputSearch] = useState('');
  const deferredSearch = useDeferredValue(inputSearch);
  const [treeData, setTreeData] = useState<TreeDataState | null>(null);
  const [dataFetched, setDataFetched] = useState(false);

  const fetchTreeData = useCallback(async () => {
    setIsLoadingDataGroup(true);
    try {
      const res = await getServersAPI(true, selectedDataGroup?.key.toString());

      let hasAllowedItems = false;
      const allowedKeys: string[] = [];
      const expanded: string[] = [];

      res?.data?.forEach((obj) => {
        if (obj?.isAllowed) {
          allowedKeys.push(obj.class);
          expanded.push(obj.class);
          hasAllowedItems = true;
        }
        obj?.children?.forEach((ob) => {
          if (ob?.isAllowed) {
            allowedKeys.push(ob.hwType);
            expanded.push(ob.hwType);
            hasAllowedItems = true;
          }
        });
      });

      setTreeData({
        allowedKeys,
        expanded,
        hasAllowedItems,
      });
      setDataFetched(true);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingDataGroup(false);
    }
  }, [selectedDataGroup?.key, setIsLoadingDataGroup]);

  const updateSelectedKeys = useCallback(() => {
    if (!treeData) return;

    const { allowedKeys, expanded, hasAllowedItems } = treeData;

    setCheckedKeysManagesGroup(allowedKeys);
    // Only set default expanded keys if none are stored for this group yet
    const existingKeys = useGroupsAclStore.getState().expandedKeysVsID?.[selectedDataGroup?.key];
    if (!existingKeys?.length) {
      setGroupExpandedKeys(expanded);
    }
    setIsDataEditedGroup(hasAllowedItems);
  }, [treeData, setCheckedKeysManagesGroup, setGroupExpandedKeys, setIsDataEditedGroup, selectedDataGroup?.key]);

  useEffect(() => {
    if (selectedDataGroup?.key) {
      setSelectedDataGroup(dataGroups.find((obj) => obj.key === +selectedDataGroup?.key));
      void fetchTreeData();
    }
  }, [selectedDataGroup?.key, dataGroups, setSelectedDataGroup]);

  useEffect(() => {
    if (dataFetched) {
      updateSelectedKeys();
    }
  }, [dataFetched, updateSelectedKeys]);

  const onMenuItem = ({ key }) => {
    if (key != selectedDataGroup?.key) {
      setIsEditedTreeDeviceManager(false);
      setIsEditedTree(false);
      setTreeDataACL([]);
      setIsEditingGroup(false);
      setSelectedDataGroup(dataGroups.find((obj) => obj.key === +key));
    }
    if (key === '1') {
      setTabKeyGroup('1');
    }
  };

  const filteredMenuData = useMemo(
    () =>
      groupData
        ?.map(({ group_id, name, description, users }) => ({
          key: group_id,
          label: name,
          description,
          users,
        }))
        ?.filter((item) => item?.label?.toLowerCase()?.includes(deferredSearch?.toLowerCase()))
        ?.sort((a, b) => a?.label?.localeCompare(b?.label)),
    [deferredSearch, groupData]
  );

  useEffect(() => {
    setDataGroups(filteredMenuData);
  }, [filteredMenuData, setDataGroups]);

  const onSearch = (e: ChangeEvent<HTMLInputElement>) => {
    const { value } = e.target;
    setInputSearch(value);
  };

  const onModalOpen = () => {
    setIsEditingModeGroup(false);
    setIsModalOpenGroup(true);
  };

  return (
    <>
      <Button
        onClick={onModalOpen}
        type='primary'
        size='large'
        icon={<PlusOutlined />}
        style={{ width: '100%', fontSize: 12 }}
      >
        Add Group
      </Button>
      <GroupModal />
      <Card title={
        <div style={{ height: '26px', display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>Local Groups</span>
        </div>
      }>
        <Input
          onChange={onSearch}
          value={inputSearch}
          prefix={<SearchOutlined />}
          placeholder='Input search text'
          style={{ width: '100%' }}
          allowClear
          maxLength={70}
        />
      </Card>
      <div data-testid="groups-list" data-loading={loadingUserGroupData}>
        <Spin spinning={loadingUserGroupData}>
          <div style={{ height: 'calc(100vh - 210px)', overflow: 'auto' }}>
            <Menu items={dataGroups} onClick={onMenuItem} selectedKeys={[selectedDataGroup?.key?.toString()]} />
          </div>
        </Spin>
      </div>
    </>
  );
};

export default GroupCreate;
