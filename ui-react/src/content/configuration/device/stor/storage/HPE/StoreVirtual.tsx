import { HwTypeKey } from "@const/hwTypeKey.constants";
import { StorevirtualProps } from "@hostcfgs/storevirtual.data";
import { Card } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { AbstractSshDevice } from "../../AbstractSshDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class StoreVirtual extends AbstractDevice<StorevirtualProps> {

  static readonly HW_TYPES = [HwTypeKey.STOREVIRTUAL];

  protected readonly dataClass = StorevirtualProps;

  getNewHwType(): HwTypeKey {
    return StoreVirtual.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={Label.SSH}>
      {AbstractSshDevice.getSshSlice(this.dataClass)}
      {AbstractSshDevice.getPasswordSlice(this)}
    </Card>;
  }

}