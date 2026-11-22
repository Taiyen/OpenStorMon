import { HwTypeKey } from "@const/hwTypeKey.constants";
import { PaloAltoProps } from "@hostcfgs/paloalto.data";
import { Card, Form, Input, Radio } from "antd";
import { ReactNode } from "react";
import { XmInputPassword } from "../../../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class PaloAlto extends AbstractDevice<PaloAltoProps> {
  static readonly HW_TYPES = [HwTypeKey.PALOALTO];

  protected readonly dataClass = PaloAltoProps;

  getNewHwType(): HwTypeKey {
    return PaloAlto.HW_TYPES[0];
  }

  render(): ReactNode {
    return (
      <Card {...HostCfgCardProps} title={<>Palo Alto Firewall</>}>
        <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)} rules={[{ required: true, whitespace: true }]}>
          <Input placeholder="firewall.example.com" />
        </Form.Item>

        {this.getPort(
          "Port",
          this.path(t => t.data.port)
        )}

        <Form.Item
          label="Authentication method"
          name={this.path(t => t.data.authType)}
          initialValue="api_key"
          tooltip="The same authentication method is used for both PAN-OS XML and REST API requests">
          <Radio.Group>
            <Radio value="api_key">API Key (recommended)</Radio>
            <Radio value="credentials">Username / Password</Radio>
          </Radio.Group>
        </Form.Item>

        <Form.Item noStyle shouldUpdate={(previous, current) =>
          previous?.data?.authType !== current?.data?.authType
        }>
          {({ getFieldValue }) => {
            const authType = getFieldValue(this.path(t => t.data.authType)) || 'api_key';
            if (authType === 'credentials') {
              return (
                <>
                  <Form.Item
                    label="API username"
                    name={this.path(t => t.data.apiUsername)}
                    tooltip="Dedicated read-only PAN-OS administrator used to generate an API key"
                    rules={[{ required: true, whitespace: true, message: 'API username is required' }]}>
                    <Input autoComplete="username" />
                  </Form.Item>
                  <Form.Item
                    label="API password"
                    name={this.path(t => t.data.apiPassword)}
                    tooltip="Sent only to PAN-OS XML type=keygen over HTTPS; subsequent XML and REST requests use the generated API key"
                    rules={[{ required: !this.props.editing, whitespace: true, message: 'API password is required' }]}>
                    <XmInputPassword />
                  </Form.Item>
                </>
              );
            }
            return (
              <Form.Item
                label="API key"
                name={this.path(t => t.data.apiKey)}
                tooltip="PAN-OS API key sent in the X-PAN-KEY header"
                rules={[{ required: !this.props.editing, whitespace: true, message: 'API key is required' }]}>
                <XmInputPassword placeholder="PAN-OS API key" />
              </Form.Item>
            );
          }}
        </Form.Item>
      </Card>
    );
  }
}
