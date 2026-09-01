import { HwTypeKey } from "@const/hwTypeKey.constants";
import { EternusProps } from "@hostcfgs/eternus.data";
import { Card } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractSshDevice } from "../../AbstractSshDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";
import { nodeSlide } from "../INodes";

@DeviceRegisterDecorator
export class Eternus extends AbstractSshDevice<EternusProps> {

  static readonly HW_TYPES = [HwTypeKey.ETERNUS];

  protected readonly dataClass = EternusProps;

  getNewHwType(): HwTypeKey {
    return Eternus.HW_TYPES[0];
  }
  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={Label.SSH}>
      {nodeSlide(this.dataClass)}
      {AbstractSshDevice.getUsernameSlice(this.dataClass)}
      {AbstractSshDevice.getPassKeySwitchSlice(this)}
    </Card>;
  }

}