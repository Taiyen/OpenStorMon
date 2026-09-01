import { HwTypeKey } from "@const/hwTypeKey.constants";
import { NimbleProps } from "@hostcfgs/nimble.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractSshDevice } from "../../AbstractSshDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class Nimble extends AbstractSshDevice<NimbleProps> {

  static readonly HW_TYPES = [HwTypeKey.NIMBLE];

  protected readonly dataClass = NimbleProps;

  getNewHwType(): HwTypeKey {
    return Nimble.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={Label.SSH}>
      <Form.Item label="Array name" name={this.path(t => t.data.arrayName)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      {this.sshSlice()}
      {AbstractSshDevice.getPassKeySwitchSlice(this)}
    </Card>;
  }

}