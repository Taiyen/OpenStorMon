import { HwTypeKey } from "@const/hwTypeKey.constants";
import { BaseDeviceProps } from "@hostcfgs/deviceProps";
import { ReactNode } from "react";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class HUS extends AbstractDevice<BaseDeviceProps> {

  static readonly HW_TYPES = [HwTypeKey.HUS];

  protected readonly dataClass = BaseDeviceProps;

  getNewHwType(): HwTypeKey {
    return HUS.HW_TYPES[0];
  }

  render(): ReactNode {
    return null;
  }

}