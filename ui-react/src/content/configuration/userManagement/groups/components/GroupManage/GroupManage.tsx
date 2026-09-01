import { DeleteOutlined, EditOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Button, Card, Col, Form, Popconfirm, Popover, Row, Tooltip } from 'antd';
import { AxiosError } from 'axios';
import { FC } from 'react';
import { Log } from 'src/service/log.service';
import { useGroupsAclStore, useGroupsStore, useManagementStore, useUsersGroupsStore } from '../../../store/storeUserManagement';
import { delGroupAPI } from '../../api/GroupsAPI';
import GroupTabs from '../GroupTabs';
import './GroupManage.less';

const deviceManagerContent = (
  <span>Members of Device manager groups can add, remove and edit monitored devices.</span>
);

const GroupManage: FC = () => {
  const getDataUsersGroups = useUsersGroupsStore(s => s.getDataUsersGroups);
  const setLoadingData = useManagementStore((state) => state.setLoadingData);
  const setTreeDataACL = useGroupsAclStore(s => s.setTreeDataACL);
  const selectedDataGroup = useGroupsStore(s => s.selectedDataGroup);
  const setSelectedDataGroup = useGroupsStore(s => s.setSelectedDataGroup);
  const setIsModalOpenGroup = useGroupsStore(s => s.setIsModalOpenGroup);
  const setIsEditingModeGroup = useGroupsStore(s => s.setIsEditingModeGroup);
  const isDataEditedGroup = useGroupsStore(s => s.isDataEditedGroup);

  const isAdmin = +selectedDataGroup?.key === 1;

  const onEditGroup = () => {
    setIsModalOpenGroup(true);
    setIsEditingModeGroup(true);
  };

  const onDeleteGroup = async () => {
    setLoadingData(true);
    try {
      await delGroupAPI(selectedDataGroup?.key.toString());
      Log.success('Group deleted successfully');
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      await getDataUsersGroups();
      setTreeDataACL([]);
      setSelectedDataGroup(null);
      setLoadingData(false);
    }
  };

  return (
    <>
      <div className='xm-users-group-manage'>
        {!selectedDataGroup ? (
          <span className='xm-users-group-title'>Please select Group</span>
        ) : (
          <Form
            layout='horizontal'
          >
            <Form.Item label='Group' className='xm-users-group-description'>
              <span
                className='xm-users-group-description-titles'
                style={!selectedDataGroup?.key ? { fontStyle: 'italic' } : { fontWeight: 'bold' }}
              >
                {!selectedDataGroup?.key ? `${selectedDataGroup?.label}*` : selectedDataGroup?.label}
              </span>
            </Form.Item>
            <Form.Item label='Device manager' className='xm-users-group-description'>
              <Row style={{ flexWrap: 'nowrap' }}>
                <Col style={{ marginTop: '1px' }}>
                  <span style={{ fontWeight: 'bold' }}>{isDataEditedGroup || isAdmin ? 'Yes' : 'No'}</span>
                </Col>
                <Col >
                  <Popover content={deviceManagerContent} trigger='hover' placement='right'>
                    <Button
                      type='text'
                      size='small'
                      icon={<QuestionCircleOutlined />}
                      style={{ cursor: 'help' }}
                    />
                  </Popover>
                </Col>
              </Row>
            </Form.Item>
            <Form.Item label='Description' className='xm-users-group-description'>
              <span>{selectedDataGroup?.description}</span>
            </Form.Item>
          </Form>
        )}
        <div>
          {!!selectedDataGroup?.key && (
            <div className='xm-users-group-icons'>
              <Tooltip title='Edit Group'>
                <Button
                  onClick={onEditGroup}
                  disabled={!selectedDataGroup?.key || isAdmin}
                  type='link'
                  icon={<EditOutlined />}
                  size='large'
                />
              </Tooltip>
              <Tooltip title='Delete Group'>
                <Button
                  disabled={!selectedDataGroup?.key || isAdmin}
                  type='link'
                  icon={
                    <Popconfirm
                      title={
                        <>
                          Delete{' '}
                          <span style={{ fontWeight: 'bold' }}>
                            {selectedDataGroup?.label?.length > 10
                              ? `${selectedDataGroup.label.slice(0, 8)}... `
                              : selectedDataGroup?.label}{' '}
                          </span>
                          ?
                        </>
                      }
                      onConfirm={onDeleteGroup}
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
      {selectedDataGroup && (
        <Card>
          <GroupTabs />
        </Card>
      )}
    </>
  );
};

export default GroupManage;
