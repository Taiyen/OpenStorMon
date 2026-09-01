import { HwTypeKey } from "@const/hwTypeKey.constants";
import { CossProps } from "@hostcfgs/coss.data";
import { Card } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class COSS extends AbstractRestDevice<CossProps> {

  static readonly HW_TYPES = [HwTypeKey.IBMCOSS];

  protected readonly dataClass = CossProps;

  getNewHwType(): HwTypeKey {
    return COSS.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.restSlice()}
    </Card>
  }
}