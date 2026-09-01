import { Col, Row } from 'antd';
import { FC, useEffect } from 'react';
import { Log } from 'src/service/log.service';
import { useGroupsAclStore, useGroupsStore } from '../../store/storeUserManagement';
import { getServersAPI } from '../api/GroupsAPI';
import GroupCreate from './GroupCreate';
import GroupManage from './GroupManage/GroupManage';

const GroupContainer: FC = () => {
  const isEditedTree = useGroupsAclStore(s => s.isEditedTree);
  const setTreeDataDeviceManagerGroup = useGroupsStore(s => s.setTreeDataDeviceManagerGroup);

  useEffect(() => {
    isEditedTree && Log.info('Please save ACL tree');
  }, [isEditedTree]);

  useEffect(() => {
    const fetchTreeData = async () => {
      const res = await getServersAPI(false);
      const tmpState = res?.data?.map((obj) => {
        return {
          title: obj.title,
          key: obj.class,
          children: obj?.children?.map((ob) => {
            if ('itemId' in ob) {
              return {
                title: ob.title,
                key: ob.hwType,
              };
            }
            return {
              title: ob.title,
              key: ob.hwType,
            };
          }),
        };
      });
      setTreeDataDeviceManagerGroup(tmpState);
    };
    void fetchTreeData();
  }, []);

  return (
    <div style={{ maxWidth: 1300, width: '99%' }}>
      <Row gutter={10}>
        <Col span={6}>
          <GroupCreate />
        </Col>
        <Col span={18}>
          <GroupManage />
        </Col>
      </Row>
    </div>
  );
};

export default GroupContainer;
