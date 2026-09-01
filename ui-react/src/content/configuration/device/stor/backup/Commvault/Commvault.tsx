import { HwTypeKey } from "@const/hwTypeKey.constants";
import { CommvaultProps } from "@hostcfgs/commvault.data";
import { Card, Form, Input, Radio } from "antd";
import { ReactNode } from "react";
import { XmInputPassword } from "../../../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class Commvault extends AbstractDevice<CommvaultProps> {

  static readonly HW_TYPES = [HwTypeKey.COMMVAULT];

  protected readonly dataClass = CommvaultProps;

  constructor(props) {
    super(props);
  }

  getNewHwType(): HwTypeKey {
    return Commvault.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={<>Commvault</>}>
      {/* Deployment Type selector */}
      <Form.Item
        label="Deployment type"
        name={this.path(t => t.data.deploymentType)}
        initialValue="on_premises">
        <Radio.Group>
          <Radio value="on_premises">Customer Managed (On-premises)</Radio>
          <Radio value="saas">SaaS</Radio>
        </Radio.Group>
      </Form.Item>

      {/* Host field */}
      <Form.Item
        label={Label.HOST_NAME_IP}
        name={this.path(t => t.data.host)}
        rules={[{ required: true, whitespace: true }]}>
        <Input placeholder="webclient.company.com or api.metallic.io" />
      </Form.Item>

      {/* Auth Type selector */}
      <Form.Item
        label="Authentication method"
        name={this.path(t => t.data.authType)}
        initialValue="username_password">
        <Radio.Group>
          <Radio value="username_password">Username / Password</Radio>
          <Radio value="token">Token</Radio>
        </Radio.Group>
      </Form.Item>

      {/* Conditional fields based on authType */}
      <Form.Item noStyle shouldUpdate={(prevValues, currentValues) =>
        prevValues?.data?.authType !== currentValues?.data?.authType
      }>
        {({ getFieldValue }) => {
          const authType = getFieldValue(this.path(t => t.data.authType)) || 'username_password';

          if (authType === 'token') {
            // Token field
            return (
              <Form.Item
                label="API Token"
                name={this.path(t => t.data.apiToken)}
                rules={[{ required: true, whitespace: true, message: 'API Token is required' }]}>
                <XmInputPassword placeholder="Enter API token" />
              </Form.Item>
            );
          } else {
            // Username/Password fields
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
          }
        }}
      </Form.Item>
    </Card>;
  }
}

