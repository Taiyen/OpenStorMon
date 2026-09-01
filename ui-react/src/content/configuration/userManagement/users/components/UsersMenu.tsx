import { PlusOutlined, SearchOutlined } from "@ant-design/icons";
import { Button, Card, Input, Menu, Spin } from "antd";
import { MenuItemType } from "antd/es/menu/interface";
import { ChangeEvent, FC, useEffect, useMemo, useState } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import { useUsersGroupsStore, useUsersStore } from "../../store/storeUserManagement";

interface MenuUserDTO extends MenuItemType {
  label: string;
  key: number;
}

const UsersMenu: FC = () => {
  const usersData = useUsersGroupsStore(s => s.usersData);
  const loadingUserGroupData = useUsersGroupsStore(s => s.loadingUserGroupData);
  const selectedUserId = useUsersStore(s => s.selectedUserId);
  const setSelectedUserId = useUsersStore(s => s.setSelectedUserId);
  const setIsCreateUserMode = useUsersStore(s => s.setIsCreateUserMode);
  const setIsUserModalOpen = useUsersStore(s => s.setIsUserModalOpen);

  const [dataUsers, setDataUsers] = useState<MenuUserDTO[]>([]);

  const [inputSearch, setInputSearch] = useState('');

  const filteredMenuData = useMemo(
    () =>
      usersData
        ?.map(
          ({ user_id, username }): MenuUserDTO => ({
            key: user_id,
            label: username,
          })
        )
        ?.filter((item) => item?.label?.toLowerCase()?.includes(inputSearch?.toLowerCase()))
        ?.sort((a, b) => a?.label?.localeCompare(b?.label)),
    [inputSearch, usersData]
  );

  useEffect(() => {
    setDataUsers(filteredMenuData);
  }, [filteredMenuData, setDataUsers]);

  const onSearch = (e: ChangeEvent<HTMLInputElement>) => {
    const { value } = e.target;
    setInputSearch(value);
  };

  const onMenuItem = ({ key }: { key: string; }) => {
    setSelectedUserId(key);
  };

  const onCreateUser = () => {
    setIsCreateUserMode(true);
    setIsUserModalOpen(true);
  };

  return (
    <>
      <Button
        onClick={onCreateUser}
        type='primary'
        size='large'
        icon={<PlusOutlined />}
        style={{ width: "100%", fontSize: 12 }}
      >
        Add User
      </Button>
      <Card
        title={
          <div style={{ height: '26px', display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>Local Users</span>
            <XmHelp href='https://xormon.com/users.php' />
          </div>
        }
      >
        <Input
          onChange={onSearch}
          value={inputSearch}
          prefix={<SearchOutlined />}
          placeholder='Input search text'
          style={{ width: "100%" }}
          allowClear
          maxLength={70}
        />
      </Card>
      <div data-testid="users-list" data-loading={loadingUserGroupData}>
        <Spin spinning={loadingUserGroupData}>
          <div style={{ height: 'calc(100vh - 210px)', overflow: 'auto' }}>
            <Menu
              items={dataUsers}
              onClick={onMenuItem}
              selectedKeys={[selectedUserId]}
              style={{ border: 'none' }}
            />
          </div>
        </Spin>
      </div>
    </>
  );
};

export default UsersMenu;
