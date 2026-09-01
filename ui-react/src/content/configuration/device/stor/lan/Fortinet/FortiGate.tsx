import { HwTypeKey } from "@const/hwTypeKey.constants";
import { FortigateProps } from "@hostcfgs/fortigate.data";
import { Card, Form, Input, Radio } from "antd";
import { ReactNode } from "react";
import { XmInputPassword } from "../../../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

/**
 * FortiGate device card. Supports two authentication modes:
 *   - token   : long-lived REST API token (Bearer header)
 *   - session : username/password -> /logincheck cookie + ccsrftoken
 *
 * Self-signed TLS certificates are always accepted (FortiGate factory cert).
 */
@DeviceRegisterDecorator
export class FortiGate extends AbstractDevice<FortigateProps> {

  static readonly HW_TYPES = [HwTypeKey.FORTIGATE];

  protected readonly dataClass = FortigateProps;

  constructor(props) {
    super(props);
  }

  getNewHwType(): HwTypeKey {
    return FortiGate.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={<>FortiGate (FortiOS REST API v2 / 7.0+)</>}>
      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)}
        rules={[{ required: true, whitespace: true }]}>
        <Input placeholder="firewall.example.com" />
      </Form.Item>

      {this.getPort('Port', this.path(t => t.data.port))}

      <Form.Item
        label="Authentication method"
        name={this.path(t => t.data.authType)}
        initialValue="token">
        <Radio.Group>
          <Radio value="token">API Token</Radio>
          <Radio value="session">Username / Password (session)</Radio>
        </Radio.Group>
      </Form.Item>

      <Form.Item noStyle shouldUpdate={(prev, curr) =>
        prev?.data?.authType !== curr?.data?.authType
      }>
        {({ getFieldValue }) => {
          const authType = getFieldValue(this.path(t => t.data.authType)) || 'token';
          if (authType === 'token') {
            return (
              <Form.Item
                label="API Token"
                name={this.path(t => t.data.apiToken)}
                tooltip="Bearer token from FortiOS: System -> Administrators -> REST API Admin"
                rules={[{ required: !this.props.editing, whitespace: true, message: 'API token is required' }]}>
                <XmInputPassword placeholder="Bearer token" />
              </Form.Item>
            );
          }
          return (
            <>
              <Form.Item
                label="API username"
                name={this.path(t => t.data.apiUsername)}
                rules={[{ required: true, whitespace: true, message: 'API username is required' }]}>
                <Input />
              </Form.Item>
              <Form.Item
                label="API password"
                name={this.path(t => t.data.apiPassword)}
                rules={[{ required: !this.props.editing, whitespace: true, message: 'API password is required' }]}>
                <XmInputPassword />
              </Form.Item>
            </>
          );
        }}
      </Form.Item>
    </Card>;
  }
}
