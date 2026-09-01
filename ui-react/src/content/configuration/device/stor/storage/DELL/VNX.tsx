import { HwTypeKey } from "@const/hwTypeKey.constants";
import { VnxProps } from "@hostcfgs/vnx.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class VNX extends AbstractDevice<VnxProps> {

  static readonly HW_TYPES = [HwTypeKey.VNX];

  protected readonly dataClass = VnxProps;

  getNewHwType(): HwTypeKey {
    return HwTypeKey.VNX;
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title="Navisphere Secure CLI">
      <Form.Item label="SPA IP/hostname" name={this.path(t => t.data.spaHost)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label="SPB IP/hostname" name={this.path(t => t.data.spbHost)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
    </Card>;
  }

}