import { Col, Row } from 'antd'
import { FC, useEffect } from 'react'
import { useUsersStore } from '../store/storeUserManagement'
import UsersForm from './components/UsersForm'
import UsersManage from './components/UsersManagement/UsersManagement'
import UsersMenu from './components/UsersMenu'

const Users: FC = () => {
  const fetchDefaultTimezone = useUsersStore(s => s.fetchDefaultTimezone);

  useEffect(() => {
    void fetchDefaultTimezone()
  }, [])

  return (
    <div style={{ maxWidth: 1300 }}>
      <Row gutter={10}>
        <Col span={6}>
          <UsersMenu />
        </Col>
        <Col span={18}>
          <UsersManage />
          <UsersForm />
        </Col>
      </Row>
    </div>
  )
}

export default Users
