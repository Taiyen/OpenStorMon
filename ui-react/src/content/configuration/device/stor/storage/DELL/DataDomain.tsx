import { HwTypeKey } from "@const/hwTypeKey.constants";
import { ExtensiveSshDeviceProps } from "@hostcfgs/deviceProps";
import { Card } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractSshDevice } from "../../AbstractSshDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";


@DeviceRegisterDecorator
export class DataDomain extends AbstractSshDevice<ExtensiveSshDeviceProps> {

  static readonly HW_TYPES = [HwTypeKey.DATADOMAIN];

  protected readonly dataClass = ExtensiveSshDeviceProps;

  getNewHwType(): HwTypeKey {
    return DataDomain.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={Label.SSH}>
      {this.sshSlice()}
      {AbstractSshDevice.getPassKeySwitchSlice(this)}
    </Card>;
  }

}