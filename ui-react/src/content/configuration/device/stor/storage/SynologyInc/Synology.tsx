import { HwTypeKey } from "@const/hwTypeKey.constants";
import { SnmpStorageDeviceProps } from "@hostcfgs/deviceProps";
import { Card } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractSnmpStorageDevice } from "../../AbstractSnmpStorageDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

class SynologyProps extends SnmpStorageDeviceProps {

}

@DeviceRegisterDecorator
export class Synology extends AbstractSnmpStorageDevice<SynologyProps> {

  static readonly HW_TYPES = [HwTypeKey.SYNOLOGY];
  protected readonly dataClass = SynologyProps;

  getNewHwType(): HwTypeKey {
    return Synology.HW_TYPES[0];
  }

  protected getInitialState() {
    return this.getInitialBaseState();
  }

  render(): ReactNode {
    return <Card  {...HostCfgCardProps} title={Label.SNMP}>
      {this.snmpHostContextSlice()}
    </Card>;
  }

}