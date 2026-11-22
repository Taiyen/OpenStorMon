import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { UserDTO } from '@dto/usersResponse.dto';
import { Spin, Transfer } from 'antd';
import type { TransferDirection } from 'antd/es/transfer';
import { AxiosError } from 'axios';
import { FC, useEffect, useState } from 'react';
import { Log } from 'src/service/log.service';
import { buildTransferActions } from '../../helpers/transferActions';
import { useGroupsAclStore, useGroupsStore, useUsersGroupsStore } from '../../store/storeUserManagement';
import { updTransferAPI } from '../api/GroupsAPI';

const GroupTransfer: FC = () => {
  const setCheckedACL = useGroupsAclStore(s => s.setCheckedACL);
  const loadingUserGroupData = useUsersGroupsStore(s => s.loadingUserGroupData);
  const usersData = useUsersGroupsStore(s => s.usersData);
  const getDataUsersGroups = useUsersGroupsStore(s => s.getDataUsersGroups);
  const selectedDataGroup = useGroupsStore(s => s.selectedDataGroup);
  const setIsEditingGroup = useGroupsStore(s => s.setIsEditingGroup);
  // const setIsDataEditedGroup = useGroupsStore(s => s.setIsDataEditedGroup);
  // const setCheckedKeysManagesGroup = useGroupsStore(s => s.setCheckedKeysManagesGroup);

  const [dataSourceUsers, setDataSourceUsers] = useState<UserDTO[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [targetKeys, setTargetKeys] = useState<string[]>([]);
  const [savingDirection, setSavingDirection] = useState<TransferDirection | null>(null);

  useEffect(() => {
    setDataSourceUsers(
      usersData?.map((user) => ({
        ...user,
        disabled: selectedDataGroup?.key === 1 && (user.readonly || user.user_id === 1),
      })) || []
    );
  }, [usersData, selectedDataGroup?.key]);

  // Keyed on the id: selectedDataGroup is recreated on every refetch
  useEffect(() => {
    setSelectedKeys([]);
    setCheckedACL(null);
  }, [selectedDataGroup?.key, setCheckedACL]);

  useEffect(() => {
    setTargetKeys(
      sortArrayByName(
        usersData || [],
        selectedDataGroup?.users?.map(({ user_id }) => user_id.toString()) || []
      )
    );
  }, [selectedDataGroup, usersData]);

  const onSelectChange = (sourceSelectedKeys: string[], targetSelectedKeys: string[]) => {
    setSelectedKeys([...sourceSelectedKeys, ...targetSelectedKeys]);
  };

  const onChange = async (nextTargetKeys: string[], direction: TransferDirection) => {
    setIsEditingGroup(true);
    const previousTargetKeys = targetKeys;
    const { label, description, key } = selectedDataGroup;
    const tmpData = {
      name: label,
      description: description,
      user_ids: nextTargetKeys.length > 0 ? nextTargetKeys.map((e) => +e) : [],
    };
    setTargetKeys(sortArrayByName(usersData, [...nextTargetKeys]));
    setSavingDirection(direction);
    try {
      await updTransferAPI(tmpData, key.toString());
      Log.success('Group assignment saved');
    } catch (error) {
      if (useGroupsStore.getState().selectedDataGroup?.key === key) {
        setTargetKeys(previousTargetKeys);
      }
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      await getDataUsersGroups();
      setSavingDirection(null);
    }
  };

  const sortArrayByName = (dataArray: UserDTO[], numberArray: string[]) => {
    const idToNameMap = dataArray?.reduce((objOfItems: Record<number, string>, obj) => {
      objOfItems[obj.user_id] = obj.username;
      return objOfItems;
    }, {});

    numberArray?.sort((a, b) => {
      const nameA = idToNameMap[parseInt(a)];
      const nameB = idToNameMap[parseInt(b)];
      return nameA?.localeCompare(nameB);
    });
    return numberArray;
  };

  return (
    <Spin spinning={loadingUserGroupData}>
      <Transfer
        titles={['Available', 'Members']}
        actions={buildTransferActions(savingDirection)}
        dataSource={dataSourceUsers}
        rowKey={(record) => record.user_id.toString()}
        render={(item) => item.username}
        onChange={onChange}
        selectedKeys={selectedKeys}
        onSelectChange={onSelectChange}
        showSelectAll
        targetKeys={targetKeys}
        styles={{
          section: {
            width: '100%',
            height: 'calc(100vh - 250px)',
            overflow: 'auto'
          }
        }}
        disabled={!selectedDataGroup}
        showSearch
        filterOption={(inputValue, users) =>
          users.username.toLowerCase().includes(inputValue.toLowerCase())
        }
      />
    </Spin>
  );
};

export default GroupTransfer;
