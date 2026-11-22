import { HwTypeKey } from "@const/hwTypeKey.constants";
import { JuniperProps } from "@hostcfgs/juniper.data";
import { Card, Form } from "antd";
import { ReactNode } from "react";
import { AbstractRestDevice } from "src/content/configuration/device/stor/AbstractRestDevice";
import { Label } from "src/data/Label";
import { HostCfgCardProps } from "src/data/props";
import { DeviceRegisterDecorator } from "../deviceRegister";

@DeviceRegisterDecorator
export class HPEJuniper extends AbstractRestDevice<JuniperProps> {

  static readonly HW_TYPES = [HwTypeKey.JUNIPER];
  protected readonly dataClass = JuniperProps;

  getNewHwType(): HwTypeKey {
    return HPEJuniper.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.hostSlice()}
      <Form.Item label="Protocol" name={this.path(t => t.data.proto)} rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>
      {this.portSlice()}
      {this.userPasSlice()}
    </Card>;
  }
}