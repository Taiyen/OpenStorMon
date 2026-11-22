import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { UpdateUserDTO, UserResponseDTO } from '@dto/usersResponse.dto';
import { Spin, Transfer } from 'antd';
import type { TransferDirection } from 'antd/es/transfer';
import { AxiosError } from 'axios';
import { FC, useEffect, useState } from 'react';
import { Log } from 'src/service/log.service';
import { putApi } from 'src/util/apiCalls';
import { buildTransferActions } from '../../helpers/transferActions';
import { useUsersGroupsStore, useUsersStore } from '../../store/storeUserManagement';
import { URL_USER_MANAGEMENT } from '../../store/usersGroupsStore';

const UsersTransfer: FC = () => {
  const getDataUsersGroups = useUsersGroupsStore(s => s.getDataUsersGroups);
  const groupData = useUsersGroupsStore(s => s.groupData);
  const loadingUserGroupData = useUsersGroupsStore(s => s.loadingUserGroupData);
  const sortGroupsByName = useUsersGroupsStore(s => s.sortGroupsByName);
  const selectedUserId = useUsersStore(s => s.selectedUserId);
  const selectedUserData = useUsersStore(s => s.selectedUserData);

  const [targetKeys, setTargetKeys] = useState<string[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [savingDirection, setSavingDirection] = useState<TransferDirection | null>(null);

  const isDisabledTransfer = !selectedUserId;
  const isXormonUser = selectedUserId === '1';

  useEffect(() => {
    setTargetKeys([]);
    setSelectedKeys([]);
    if (selectedUserData?.groups) {
      const groupIds = selectedUserData.groups.map(({ group_id }) => group_id.toString());
      setTargetKeys(sortGroupsByName(groupIds));
    }
  }, [selectedUserData, selectedUserId, sortGroupsByName]);

  const onSelectChange = (sourceSelectedKeys: string[], targetSelectedKeys: string[]) => {
    setSelectedKeys([...sourceSelectedKeys, ...targetSelectedKeys]);
  };

  const onChange = async (nextTargetKeys: string[], direction: TransferDirection) => {
    const previousTargetKeys = targetKeys;
    let keysToSave = nextTargetKeys;
    if (isXormonUser && !keysToSave.includes('1')) {
      keysToSave = ['1', ...keysToSave];
    }

    const user = {
      user_id: +selectedUserId,
      groups_id: keysToSave.map((el) => +el),
    };

    setTargetKeys(sortGroupsByName(keysToSave));
    setSavingDirection(direction);
    try {
      await putApi<UserResponseDTO, UpdateUserDTO>(URL_USER_MANAGEMENT.USERS + selectedUserId, user);
      Log.success('Group assignment saved');
    } catch (error) {
      if (useUsersStore.getState().selectedUserId === selectedUserId) {
        setTargetKeys(previousTargetKeys);
      }
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response?.data?.message || 'Failed to save group assignment', axiosError);
    } finally {
      await getDataUsersGroups();
      setSavingDirection(null);
    }
  };



  return (
    <Spin spinning={loadingUserGroupData}>
      <Transfer
        titles={['Available groups', 'Assigned groups']}
        actions={buildTransferActions(savingDirection)}
        dataSource={groupData.map((g) => ({
          ...g,
          disabled: (selectedUserData?.readonly && g.group_id === 1) || (isXormonUser && g.group_id === 1),
        }))}
        rowKey={(record) => record.group_id.toString()}
        render={(item) => item.name}
        onChange={onChange}
        selectedKeys={selectedKeys}
        onSelectChange={onSelectChange}
        showSelectAll
        targetKeys={targetKeys}
        styles={{
          section: {
            width: '100%',
            height: 'calc(100vh - 324px)',
            overflow: 'auto'
          }
        }}
        disabled={isDisabledTransfer}
        showSearch
        filterOption={(inputValue, groups) =>
          groups.name.toLowerCase().includes(inputValue.toLowerCase())
        }
      />
    </Spin>
  );
};

export default UsersTransfer;
