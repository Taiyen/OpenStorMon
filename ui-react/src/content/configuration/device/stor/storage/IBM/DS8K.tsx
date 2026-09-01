import { HwTypeKey } from "@const/hwTypeKey.constants";
import { Ds8kProps } from "@hostcfgs/ds8k.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class DS8K extends AbstractDevice<Ds8kProps> {

  static readonly HW_TYPES = [HwTypeKey.DS8K];

  protected readonly dataClass = Ds8kProps;

  getNewHwType(): HwTypeKey {
    return DS8K.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title="IBM DScli">
      <Form.Item label="HMC1" name={this.path(t => t.data.hmc1)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label="HMC2" name={this.path(t => t.data.hmc2)}
        rules={[{ whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label="API username" name={this.path(t => t.data.apiUsername)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label="DEVID" name={this.path(t => t.data.devid)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label="DSCLI path" name={this.path(t => t.data.dscliPath)}>
        <Input />
      </Form.Item>
    </Card>;
  }

}