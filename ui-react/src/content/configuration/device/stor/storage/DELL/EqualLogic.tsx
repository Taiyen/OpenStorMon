import { HwTypeKey } from "@const/hwTypeKey.constants";
import { SnmpStorageDeviceProps } from "@hostcfgs/deviceProps";
import { SnmpVersion } from "@hostcfgs/hostcfgData.types";
import { Card } from "antd";
import { ReactNode } from "react";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractSnmpStorageDevice } from "../../AbstractSnmpStorageDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class EqualLogic extends AbstractSnmpStorageDevice<SnmpStorageDeviceProps> {
  static readonly HW_TYPES = [HwTypeKey.EQUALOGIC];
  protected readonly dataClass = SnmpStorageDeviceProps;

  protected getInitialState() {
    return this.getInitialBaseState();
  }

  getNewHwType(): HwTypeKey {
    return EqualLogic.HW_TYPES[0];
  }

  protected getVersions() {
    return Object.entries(SnmpVersion).filter(([key, val]) => val === SnmpVersion.SNMPv2c);
  }

  render(): ReactNode {
    return <Card  {...HostCfgCardProps} title="SNMP">
      {this.snmpHostContextSlice()}
    </Card>;
  }

}