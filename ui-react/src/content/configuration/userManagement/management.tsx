import { BasicResponseDTO } from '@dto/basicResponse.dto'
import { TabsProps } from 'antd'
import { AxiosError } from 'axios'
import { useEffect } from 'react'
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky'
import GroupManagement from './groups/components/GroupContainer'
import LdapConfiguration from './ldap/Ldap'
import LdapOptions from './ldapOpts/LdapOptions'
import { SsoOptions } from './sso/SsoOptions'
import { useManagementStore, useUsersGroupsStore } from './store/storeUserManagement'
import UsersContainer from './users/Users'

const Management = () => {
  const getDataUsersGroups = useUsersGroupsStore(s => s.getDataUsersGroups);
  const setLoadingData = useManagementStore(s => s.setLoadingData);

  useEffect(() => {
    void getDataUsersGroups({ showLoader: true })
  }, [getDataUsersGroups])

  const handleTabChange = async (key: string) => {
    setLoadingData(true)
    try {
      if (key === 'users' || key === 'groups') {
        await getDataUsersGroups()
      }
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>
      console.error(axiosError)
    } finally {
      setLoadingData(false)
    }
  }

  return (
    <XmTabsSticky items={tabs} defaultActiveKey='users' onChange={handleTabChange} />
  )
}

const tabs: TabsProps['items'] = [
  {
    label: 'Users',
    key: 'users',
    children: <UsersContainer />,
  },
  {
    label: 'Groups',
    key: 'groups',
    children: <GroupManagement />,
  },
  {
    label: 'LDAP Config',
    key: 'ldap',
    children: <LdapConfiguration />,
  },
  {
    label: 'LDAP Options',
    key: 'ldap_cert',
    children: <LdapOptions />,
  },
  {
    label: 'SSO',
    key: 'sso',
    children: <SsoOptions />,
  },
]

export default Management
