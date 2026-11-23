import { DeleteOutlined, UploadOutlined } from "@ant-design/icons";
import { ArrayResponseDTO } from "@dto/basicResponse.dto";
import { SettingKey, SettingsItem } from "@dto/settings.dto";
import { Button, Card, Checkbox, Col, Flex, Form, FormProps, Input, Popconfirm, Row, Space, Tooltip, Typography, Upload, UploadProps } from "antd";
import { useForm } from "antd/es/form/Form";
import { RcFile } from "antd/es/upload";
import { FC, useEffect, useState } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import { XmInputPassword } from "src/component/inputPassword/XmInputPassword";
import { XmListy } from "src/component/list/XmListy";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { API_URL } from "src/data/Api";
import { BasicFormProps } from "src/data/props";
import { Log } from "src/service/log.service";
import { getSettings, saveSettings } from "src/service/settings.service";
import { deleteApi, getApi, postApi } from "src/util/apiCalls";
import { GLOB } from "src/util/Glob";
import { useAppGlobStore } from "../../../../appGlobalStore";
import { parseBool } from "../../../../common/util/util";
import './sso.less';

const { Text } = Typography;

const keys = SettingKey.SSO;

function test() {
  //Open a child window for user interaction
  const popup = (window.open('', '', 'height=600,width=500,scrollbars=1'));
  if (!popup) {
    Log.error('Could not open popup window. Please allow popups for this site.');
    return;
  }
  popup.document.body.textContent = 'Authorizing...';
  //Start the SSO login sequence using the request URL
  popup.location = GLOB.SERVER_URL + API_URL.OIDC + '/redirectTest';
}

export const SsoOptions: FC = () => {
  // react compiler cannot track form.isFieldsTouched()/getFieldsError()
  'use no memo';
  const [data, setData] = useState<SettingsItem>();
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [certs, setCerts] = useState<string[]>([]);
  const [form] = useForm<SettingsItem>();

  useEffect(() => {
    const pSet = getSettings(keys.PREFIX).then(({ data: { data: settings } }) => {
      keys.reType(settings);
      setData(settings);
    });
    const pCrt = getApi<ArrayResponseDTO>(API_URL.OIDC + '/certificates', undefined).then(resp => setCerts(resp?.data?.data),
      reason => Log.error("Failed to get certificate names", reason));

    void Promise.all([pSet, pCrt]).finally(() => setIsLoading(false));
  }, []);

  function saveCfg(values: SettingsItem) {
    void saveSettings(values).then(() => {
      form.resetFields();
      setData(prev => ({ ...prev }));
      Log.success('Settings saved');
      useAppGlobStore.setState(prev => ({ info: { ...prev.info, backend: { ...prev.info.backend, isSSO: parseBool(values.SSO_ENABLED) } } }));
    });
  }

  const onFormChange: FormProps<SettingsItem>['onValuesChange'] = (changed, all) => {
    setData(all);
  };

  const onUploadChange: UploadProps['onChange'] = info => {
    const formData = new FormData();
    formData.append("file", info.file as RcFile);
    setIsUploading(true);
    postApi(API_URL.OIDC + '/certificate', formData).then(() => {
      const name = info.file.name;
      setCerts(prev => [...prev.filter(s => s !== name), name].sort());
      Log.success('Certificate uploaded.');
    }, reason => Log.error('Failed to upload certificate!', reason)).finally(() => setIsUploading(false));
  };

  const onBeforeUpload: UploadProps['beforeUpload'] = (file, fileList) => {
    return false;
  };

  function removeCrt(name: string) {
    deleteApi(API_URL.OIDC + '/certificate/' + name).then(() => {
      setCerts(prev => prev.filter(s => s !== name));
      Log.success(`Certificate ${name} removed.`);
    }, reason => Log.error('Failed to remove crt ' + name, reason));
  }

  if (isLoading)
    return <XmSpinner />;

  return <div className="xm-sso">

    <Card title="Settings">
      <Form<SettingsItem>
        form={form}
        className='xm-form'
        {...BasicFormProps}
        labelCol={{ span: 6 }}
        wrapperCol={{ span: 18 }}
        initialValues={data}
        onFinish={saveCfg}
        onValuesChange={onFormChange}
      >
        <Row>
          <Col span={9}>
            <Form.Item name={keys.get('ENABLED')} valuePropName="checked" label="OpenID Connect enabled" labelCol={{ span: 16 }}>
              <Checkbox />
            </Form.Item>
          </Col>
          <Col className="xm-sso-help">
            <XmHelp href="https://xormon.com/sso.php" />
          </Col>
        </Row>

        <Tooltip
          title={<div>
            Authorization Server Metadata discovery URL<br />
            e.g. <code className="xm-tooltip-example">https://keycloak.local/realms/Xorux</code><br />
            <code className="xm-tooltip-example">https://xorux.okta.com/oauth2/default/.well-known/openid-configuration</code>
          </div>}
        >
          <Form.Item label="Server" name={keys.get('SERVER')} rules={[{ required: !!data.SSO_ENABLED, whitespace: true }]}>
            <Input disabled={!data.SSO_ENABLED} placeholder="Authorization server's Issuer Identifier URL" />
          </Form.Item>
        </Tooltip>

        <Tooltip
          title={<div>
            Public identifier for the client<br />
            e.g. <code className="xm-tooltip-example">xormon</code>
          </div>}
        >
          <Form.Item label="Client ID" name={keys.get('CLIENT_ID')} rules={[{ required: !!data.SSO_ENABLED, whitespace: true }]}>
            <Input disabled={!data.SSO_ENABLED} placeholder="Client Identifier at the Authorization Server" />
          </Form.Item>
        </Tooltip>

        <Tooltip
          title={<div>
            Secret code from authorization server for this client<br />
            When present, the auth method is POST.<br />
            You may need to set the method explicitly at the Authorization Server for some IdPs.
          </div>}
        >
          <Form.Item label="Client secret" name={keys.get('CLIENT_SECRET')} rules={[{ whitespace: true }]}>
            <XmInputPassword disabled={!data.SSO_ENABLED} placeholder="Enter IdP/IAM password for this client" />
          </Form.Item>
        </Tooltip>

        <Tooltip
          title={<div>
            Extra scopes for more claims specific to your IdP<br />
            e.g. <code className="xm-tooltip-example">groups</code>
          </div>}
        >
          <Form.Item label="Additional scopes" name={keys.get('SCOPES')} rules={[{ whitespace: true }]}>
            <Input prefix="openid email profile" disabled={!data.SSO_ENABLED} placeholder="space delimited scope names" />
          </Form.Item>
        </Tooltip>

        <Tooltip
          title={<div>
            Property path to a list of roles in user info<br />
            e.g. <code className="xm-tooltip-example">resource_access.xormon.roles</code>
          </div>}
        >
          <Form.Item label="User info role property" name={keys.get('ROLES_PROP')} rules={[{ required: !!data.SSO_ENABLED, whitespace: true }]}>
            <Input disabled={!data.SSO_ENABLED} placeholder="property.path" />
          </Form.Item>
        </Tooltip>

        <Tooltip
          title={<div>
            Mark user as readonly if has this role/group<br />
            e.g. <code className="xm-tooltip-example">xm-readonly</code>
          </div>}
        >
          <Form.Item label="Readonly role" name={keys.get('READONLY_ROLE')} rules={[{ whitespace: true }]}>
            <Input disabled={!data.SSO_ENABLED} placeholder="role name" />
          </Form.Item>
        </Tooltip>

        <Tooltip
          title={<div>
            External URL of the OpenStorMon server (hostname part of the redirect URL registered at the Authorization Server) <br />
            e.g. if your proxy does not preserve host
          </div>}
        >
          <Form.Item label="Redirect host" name={keys.get('REDIRECT_HOST')} rules={[{ whitespace: true }]}>
            <Input disabled={!data.SSO_ENABLED} placeholder="https://alias/xormon" />
          </Form.Item>
        </Tooltip>

        <Space>
          <Button onClick={test} disabled={isLoading || form.isFieldsTouched() || form.getFieldsError().some((item) => item.errors.length > 0)}>Test</Button>
          <Button type="primary" htmlType="submit" disabled={isLoading}>Save</Button>
        </Space>

      </Form>
    </Card>

    <Card title="Trusted CA">
      <Space orientation="vertical">

        <Text>You can add intermediate CA to trust (e.g. for local self-signed SSO IAM server requests).</Text>

        <Upload onChange={onUploadChange} beforeUpload={onBeforeUpload} fileList={[]}>
          <Button icon={<UploadOutlined />} disabled={isUploading || isLoading}>
            Click to Upload CRT
          </Button>
        </Upload>

        <XmListy<string>
          cardProps={{ type: "inner", title: "Certificate list" }}
          items={certs}
          rowKey={item => item}
          itemRender={item => (
            <Flex align="center" justify="space-between" gap="small">
              <span style={{ minWidth: 0 }}>{item}</span>
              <Popconfirm
                title={<span>Are you sure to remove certificate <strong>{item}</strong>?</span>}
                okText="Delete" onConfirm={() => removeCrt(item)}
              >
                <Button className="hover-danger" type="text" title="Remove CRT">
                  <DeleteOutlined />
                </Button>
              </Popconfirm>
            </Flex>
          )}
        />

      </Space>
    </Card>
  </div>;

};
