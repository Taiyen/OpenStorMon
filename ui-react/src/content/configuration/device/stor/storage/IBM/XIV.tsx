import { HwTypeKey } from "@const/hwTypeKey.constants";
import { XivProps } from "@hostcfgs/xiv.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { XmInputPassword } from "../../../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class XIV extends AbstractDevice<XivProps> {

  static readonly HW_TYPES = [HwTypeKey.XIV];

  protected readonly dataClass = XivProps;

  getNewHwType(): HwTypeKey {
    return XIV.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title="SMI-S">
      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label="Storage username" name={this.path(t => t.data.storageUsername)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label="Password" name={this.path(t => t.data.password)} rules={[{ required: !this.props.editing, whitespace: true }]}>
        <XmInputPassword />
      </Form.Item>
    </Card>;
  }

}