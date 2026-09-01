import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { UserDTO } from '@dto/usersResponse.dto';
import { Spin, Transfer } from 'antd';
import { AxiosError } from 'axios';
import { FC, useEffect, useState } from 'react';
import { Log } from 'src/service/log.service';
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
  const [isTransferLoading, setIsTransferLoading] = useState(false);

  useEffect(() => {
    setDataSourceUsers(
      usersData?.map((user) => ({
        ...user,
        disabled: (selectedDataGroup?.key === 1 && user.readonly) || user.user_id === 1,
      })) || []
    );
  }, [usersData, selectedDataGroup?.key]);

  useEffect(() => {
    setSelectedKeys([]);
    setTargetKeys(
      sortArrayByName(
        usersData || [],
        selectedDataGroup?.users?.map(({ user_id }) => user_id.toString()) || []
      )
    );
    setCheckedACL(null);
  }, [selectedDataGroup, setCheckedACL, usersData]);

  const onSelectChange = (sourceSelectedKeys: string[], targetSelectedKeys: string[]) => {
    setSelectedKeys([...sourceSelectedKeys, ...targetSelectedKeys]);
  };

  const onChange = async (nextTargetKeys: string[]) => {
    setIsEditingGroup(true);
    setIsTransferLoading(true);
    const { label, description, key } = selectedDataGroup;
    const tmpData = {
      name: label,
      description: description,
      user_ids: nextTargetKeys.length > 0 ? nextTargetKeys.map((e) => +e) : [],
    };
    try {
      await updTransferAPI(tmpData, key.toString());
      setTargetKeys(sortArrayByName(usersData, nextTargetKeys));
      Log.success('Group assignment saved');
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      await getDataUsersGroups();
      setIsTransferLoading(false);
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
    <Spin spinning={loadingUserGroupData || isTransferLoading}>
      <Transfer
        titles={['Available', 'Members']}
        dataSource={dataSourceUsers}
        rowKey={(record) => record.user_id.toString()}
        render={(item) => item.username}
        onChange={onChange}
        selectedKeys={selectedKeys}
        onSelectChange={onSelectChange}
        showSelectAll
        targetKeys={targetKeys}
        listStyle={{
          width: '100%',
          height: 'calc(100vh - 250px)',
          overflow: 'auto'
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
