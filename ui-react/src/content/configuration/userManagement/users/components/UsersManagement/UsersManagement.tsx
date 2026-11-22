import { DeleteOutlined, EditOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { UpdateUserDTO, UserResponseDTO } from '@dto/usersResponse.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { Button, Card, Checkbox, Form, Popconfirm, Tooltip } from 'antd';
import { CheckboxChangeEvent } from 'antd/es/checkbox';
import axios, { AxiosError } from 'axios';
import { FC, useEffect, useState } from 'react';
import { Log } from 'src/service/log.service';
import { putApi } from 'src/util/apiCalls';
import { useUsersGroupsStore, useUsersStore } from '../../../store/storeUserManagement';
import { URL_USER_MANAGEMENT } from '../../../store/usersGroupsStore';
import UsersTransfer from '../UsersTransfer';
import './UsersManagement.less';

const UsersManagement: FC = () => {
  const getDataUsersGroups = useUsersGroupsStore(s => s.getDataUsersGroups);
  const usersData = useUsersGroupsStore(s => s.usersData);
  const selectedUserId = useUsersStore(s => s.selectedUserId);
  const setSelectedUserId = useUsersStore(s => s.setSelectedUserId);
  const selectedUserData = useUsersStore(s => s.selectedUserData);
  const setSelectedUserData = useUsersStore(s => s.setSelectedUserData);
  const setIsCreateUserMode = useUsersStore(s => s.setIsCreateUserMode);
  const setIsUserModalOpen = useUsersStore(s => s.setIsUserModalOpen);

  const [activeCheckbox, setActiveCheckbox] = useState(false);
  const [readonlyCheckbox, setReadonlyCheckbox] = useState(false);
  const [lockedCheckbox, setLockedCheckbox] = useState(false);
  const [isSavingFlags, setIsSavingFlags] = useState(false);

  const { username, email, timezone, groups, logged, active, readonly, locked } = selectedUserData || {};

  const isAdmin = selectedUserId === '1';
  const isAdminGroup = (groups ?? []).some(g => (g.group_id === 1));

  useEffect(() => {
    setActiveCheckbox(active);
    setReadonlyCheckbox(readonly);
    setLockedCheckbox(locked);
  }, [active, readonly, locked, selectedUserId]);

  useEffect(() => {
    setSelectedUserData(usersData?.find((obj) => +obj.user_id === +selectedUserId));
  }, [selectedUserId, usersData]);

  const handleActiveCheckBox = async (e: CheckboxChangeEvent) => {
    const { checked } = e.target;
    const user: UpdateUserDTO = {
      active: checked,
    };
    setActiveCheckbox(checked);
    setIsSavingFlags(true);
    try {
      await putApi<UserResponseDTO, UpdateUserDTO>(URL_USER_MANAGEMENT.USERS + selectedUserId, user);
    } catch (error) {
      setActiveCheckbox(!checked);
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      await getDataUsersGroups();
      setIsSavingFlags(false);
    }
  };

  const handleReadonlyCheckBox = async (e: CheckboxChangeEvent) => {
    const { checked } = e.target;
    const user: UpdateUserDTO = {
      readonly: checked,
    };
    setReadonlyCheckbox(checked);
    setIsSavingFlags(true);
    try {
      await putApi<UserResponseDTO, UpdateUserDTO>(URL_USER_MANAGEMENT.USERS + selectedUserId, user);
    } catch (error) {
      setReadonlyCheckbox(!checked);
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      await getDataUsersGroups();
      setIsSavingFlags(false);
    }
  };

  const handleCheckboxCheckBox = async (e: CheckboxChangeEvent) => {
    const { checked } = e.target;
    const user: UpdateUserDTO = {
      locked: checked,
    };
    setLockedCheckbox(checked);
    setIsSavingFlags(true);
    try {
      await putApi<UserResponseDTO, UpdateUserDTO>(URL_USER_MANAGEMENT.USERS + selectedUserId, user);
    } catch (error) {
      setLockedCheckbox(!checked);
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      await getDataUsersGroups();
      setIsSavingFlags(false);
    }
  };

  const onEditUser = () => {
    setIsCreateUserMode(false);
    setIsUserModalOpen(true);
  };

  const onDeleteUser = async () => {
    try {
      await axios.delete<BasicResponseDTO>(URL_USER_MANAGEMENT.USERS + selectedUserId);
      setSelectedUserId(null);
      Log.success('User deleted successfully!');
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      await getDataUsersGroups();
    }
  };

  return (
    <>
      <div className='xm-users-manage' style={{ height: 'auto' }}>
        {!selectedUserData ? (
          <span className='xm-users-title'>Please select User</span>
        ) : (
          <Form layout='horizontal'>
            <Form.Item label='User' className='xm-users-description'>
              <span className='xm-users-description-titles' style={{ fontWeight: 'bold' }}>
                {username}
              </span>
            </Form.Item>
            <Form.Item label='E-mail' className='xm-users-description'>
              <span className='xm-users-description-titles'>
                {email}
              </span>
            </Form.Item>
            <Form.Item label='Timezone' className='xm-users-description'>
              <span className='xm-users-description-titles'>
                {timezone}
              </span>
            </Form.Item>
            <Form.Item label='Last Login' className='xm-users-description'>
              <span className='xm-users-description-titles'>
                {DateUtil.getDateISO(logged) === 'Invalid Date'
                  ? '\u00a0\u00a0'
                  : DateUtil.getDateISO(logged)}
              </span>
            </Form.Item>
            <Form.Item label='Read-only' className='xm-users-description'>
              <Checkbox
                data-testid='user-readonly-checkbox'
                disabled={isAdmin || isAdminGroup || isSavingFlags}
                checked={readonlyCheckbox}
                onChange={handleReadonlyCheckBox}
              />
            </Form.Item>
            <Form.Item label='Enabled' className='xm-users-description'>
              <Checkbox
                data-testid='user-enabled-checkbox'
                disabled={isAdmin || isSavingFlags}
                checked={activeCheckbox}
                onChange={handleActiveCheckBox}
              />
            </Form.Item>
            <Form.Item label='Locked' className='xm-users-description'>
              <Checkbox
                disabled={isAdmin || isSavingFlags}
                checked={lockedCheckbox}
                onChange={handleCheckboxCheckBox}
              />
            </Form.Item>
          </Form>
        )}
        <div>
          {!!selectedUserId && (
            <div className='xm-users-icons'>
              <Tooltip title={`Edit ${username}`}>
                <Button
                  onClick={onEditUser}
                  type='link'
                  icon={<EditOutlined />}
                  size='large'
                />
              </Tooltip>
              <Tooltip title={`Delete ${username}`}>
                <Button
                  disabled={!selectedUserId || isAdmin}
                  type='link'
                  icon={
                    <Popconfirm
                      title={
                        <>
                          Delete{' '}
                          <span style={{ fontWeight: 'bold' }}>
                            {username?.length > 10 ? `${username.slice(0, 8)}... ` : username}{' '}
                          </span>
                          ?
                        </>
                      }
                      onConfirm={onDeleteUser}
                      icon={<QuestionCircleOutlined style={{ color: '#c00' }} />}
                    >
                      <a>
                        <DeleteOutlined style={{ fontSize: '16px' }} className='hover-danger' />
                      </a>
                    </Popconfirm>
                  }
                  size='large'
                />
              </Tooltip>
            </div>
          )}
        </div>
      </div>
      {selectedUserData && (
        <Card>
          <UsersTransfer />
        </Card>
      )}
    </>
  );
};

export default UsersManagement;
