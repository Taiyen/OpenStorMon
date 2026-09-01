import { DatabaseOutlined } from '@ant-design/icons'
import { Tabs } from 'antd'
import { FC } from 'react'
import { FaLock, FaUserAlt, FaUserShield } from 'react-icons/fa'
import { useGroupsStore } from '../../store/storeUserManagement'
import GroupACL from './GroupACL/GroupACL'
import GroupDeviceManager from './GroupDeviceManager'
import GroupLdap from './GroupLDAP/GroupLdap'
import GroupTransfer from './GroupTransfer'
import { SsoRoles } from './SSORoles/SsoRoles'

const GroupTabs: FC = () => {
  const selectedDataGroup = useGroupsStore(s => s.selectedDataGroup);
  const tabKeyGroup = useGroupsStore(s => s.tabKeyGroup);
  const setTabKeyGroup = useGroupsStore(s => s.setTabKeyGroup);

  const isAdmin = selectedDataGroup?.key === 1

  const onTab = (activeKey: string) => {
    setTabKeyGroup(activeKey)
  }

  return (
    <Tabs
      data-testid='group-tabs'
      onChange={onTab}
      type='card'
      defaultActiveKey='1'
      activeKey={isAdmin && tabKeyGroup === '2' ? '1' : tabKeyGroup}
      size='small'
      items={[
        {
          label: (
            <span>
              <FaUserAlt />
              <span> Users</span>
            </span>
          ),
          key: '1',
          children: <GroupTransfer />,
          disabled: !selectedDataGroup,
        },
        {
          label: (
            <span>
              <DatabaseOutlined />
              <span>Device manager</span>
            </span>
          ),
          key: '3',
          children: <GroupDeviceManager />,
          disabled: !selectedDataGroup || isAdmin,
        },
        {
          label: (
            <span>
              <FaLock />
              <span> ACL</span>
            </span>
          ),
          key: '2',
          children: <GroupACL />,
          disabled: !selectedDataGroup || isAdmin,
        },
        {
          label: (
            <span>
              <FaUserShield />
              <span> LDAP groups</span>
            </span>
          ),
          key: '4',
          children: <GroupLdap />,
          disabled: !selectedDataGroup,
        },
        {
          label: (
            <span>
              <FaUserShield />
              <span> SSO roles</span>
            </span>
          ),
          key: '5',
          children: <SsoRoles />,
          disabled: !selectedDataGroup,
        },
      ]}
    />
  )
}

export default GroupTabs
