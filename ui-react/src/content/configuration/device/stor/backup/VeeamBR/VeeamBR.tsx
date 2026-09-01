import { HwTypeKey } from "@dto/constants/hwTypeKey.constants";
import { VeeamBRProps } from "@dto/hostcfgs/veeambr.data";
import { Card, Form, Input, InputNumber } from "antd";
import { ReactNode } from "react";
import { XmInputPassword } from "../../../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

/**
 * VeeamBR (Veeam B&R 13) Device Configuration Form
 * Connects via REST API with OAuth 2.0 authentication
 */
@DeviceRegisterDecorator
export class VeeamBR extends AbstractDevice<VeeamBRProps> {

  static readonly HW_TYPES = [HwTypeKey.VEEAMBR];

  protected readonly dataClass = VeeamBRProps;

  constructor(props) {
    super(props);
  }

  getNewHwType(): HwTypeKey {
    return VeeamBR.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={<>Veeam Backup & Replication 13 (REST API v1)</>}>
      {/* Host field */}
      <Form.Item
        label={Label.HOST_NAME_IP}
        name={this.path(t => t.data.host)}
        rules={[{ required: true, whitespace: true }]}>
        <Input placeholder="veeam-server.company.com" />
      </Form.Item>

      {/* Port field */}
      <Form.Item
        label="API Port"
        name={this.path(t => t.data.apiPort)}
        initialValue={9419}
        rules={[{ required: true, message: 'API port is required' }]}>
        <InputNumber min={1} max={65535} style={{ width: '100%' }} />
      </Form.Item>

      {/* Username field */}
      <Form.Item
        label="API Username"
        name={this.path(t => t.data.apiUsername)}
        rules={[{ required: true, whitespace: true, message: 'API username is required' }]}
        extra="Use domain\\username format for domain accounts">
        <Input placeholder="DOMAIN\\username or local_user" />
      </Form.Item>

      {/* Password field */}
      <Form.Item
        label="API Password"
        name={this.path(t => t.data.apiPassword)}
        rules={[{ required: !this.props.editing, whitespace: true, message: 'API password is required' }]}>
        <XmInputPassword />
      </Form.Item>
    </Card>;
  }
}
