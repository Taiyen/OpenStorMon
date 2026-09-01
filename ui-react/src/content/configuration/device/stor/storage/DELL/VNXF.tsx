import { HwTypeKey } from "@const/hwTypeKey.constants";
import { ExtensiveSshDeviceProps } from "@hostcfgs/deviceProps";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractSshDevice } from "../../AbstractSshDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class VNXF extends AbstractSshDevice<ExtensiveSshDeviceProps> {

  static readonly HW_TYPES = [HwTypeKey.VNXF];

  protected readonly dataClass = ExtensiveSshDeviceProps;

  getNewHwType(): HwTypeKey {
    return VNXF.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={Label.SSH}>
      {this.sshSlice(true)}
      <Form.Item label="SSH key file" name={this.path(t => t.data.sshKeyFile)}>
        <Input />
      </Form.Item>
    </Card>;
  }

}