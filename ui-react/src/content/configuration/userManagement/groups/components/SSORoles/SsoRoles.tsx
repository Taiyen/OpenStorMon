import { DeleteOutlined } from "@ant-design/icons";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { SsoRoleDTO, SsoRolesResponseDTO } from "@dto/groupsResponse.dto";
import { Button, Flex, Form, Input, Popconfirm } from "antd";
import { useForm } from "antd/es/form/Form";
import { FC, useEffect, useState } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import { XmListy } from "src/component/list/XmListy";
import { API_URL } from "src/data/Api";
import { Log } from "src/service/log.service";
import { deleteApi, getApi, putApi } from "src/util/apiCalls";
import { useGroupsStore } from "../../../store/groupsStore";
import "./ssoRoles.less";

const INPUT_NAME = 'newRole';

export const SsoRoles: FC = () => {
  const selectedDataGroup = useGroupsStore(s => s.selectedDataGroup);
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<string[]>([]);
  const [form] = useForm();

  useEffect(() => {
    const aborter = new AbortController();
    getApi<SsoRolesResponseDTO>(API_URL.OIDC + '/group/' + selectedDataGroup.key + '/roles', aborter.signal).then(response => {
      setRoles(response.data.data);
    }, reason => Log.error('Failed to get SSO roles!', reason))
      .finally(() => setLoading(false));
    return () => aborter.abort();
  }, [selectedDataGroup?.key]);

  const onRemove = (role: string) => {
    deleteApi<BasicResponseDTO, SsoRoleDTO>(API_URL.OIDC + '/group/' + selectedDataGroup.key + '/role', { data: { role } }).then(() => {
      setRoles(prev => prev.filter(r => r !== role));
      Log.success(`Role ${role} removed from group ${selectedDataGroup.label}.`);
    }, reason => Log.error(`Failed to delete role ${role} from group ${selectedDataGroup.label}!`, reason));
  };

  const onAdd = () => {
    const role: string = form.getFieldValue(INPUT_NAME);
    if (roles.includes(role)) {
      Log.warn(`Group ${selectedDataGroup.label} already contains role ${role}!`);
      return;
    }
    putApi<BasicResponseDTO, SsoRoleDTO>(API_URL.OIDC + '/group/' + selectedDataGroup.key + '/role', { role }).then(() => {
      setRoles(prev => [...prev, role].sort());
      form.resetFields();
      Log.success(`Role ${role} added to group ${selectedDataGroup.label}.`);
    }, reason => Log.error(`Failed to add role ${role} to group ${selectedDataGroup.label}!`, reason));
  };

  // display role list
  return <div className="xm-group-sso-role">
    <Form form={form} className="xm-group-sso-role-form">
      <Form.Item name={INPUT_NAME}>
        <Input placeholder="Enter new role name" onPressEnter={onAdd} />
      </Form.Item>
    </Form>
    <Button onClick={onAdd}>Add</Button>
    <XmHelp href="https://xormon.com/sso.php" />
    <XmListy<string>
      cardProps={{ title: "Role list", loading }}
      items={roles}
      rowKey={item => item}
      itemRender={item => (
        <Flex align="center" justify="space-between" gap="small">
          <span style={{ minWidth: 0 }}>{item}</span>
          <Popconfirm
            title={<span>Are you sure to remove role <strong>{item}</strong> from group {selectedDataGroup.label}?</span>}
            okText="Delete" onConfirm={() => onRemove(item)}
          >
            <Button className="hover-danger" type="text" title="Remove role">
              <DeleteOutlined />
            </Button>
          </Popconfirm>
        </Flex>
      )}
    />
  </div>;
};