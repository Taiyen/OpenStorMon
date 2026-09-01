import { HwTypeKey } from "@const/hwTypeKey.constants";
import { VtrakProps } from "@hostcfgs/vtrak.data";
import { Card } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractSnmpStorageDevice } from "../../AbstractSnmpStorageDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";
import { nodeSlide } from "../INodes";


@DeviceRegisterDecorator
export class VTrak extends AbstractSnmpStorageDevice<VtrakProps> {
  static readonly HW_TYPES = [HwTypeKey.VTRAK];
  protected readonly dataClass = VtrakProps;

  getNewHwType(): HwTypeKey {
    return VTrak.HW_TYPES[0];
  }

  protected getInitialState() {
    return this.getInitialBaseState();
  }

  render(): ReactNode {
    return <Card  {...HostCfgCardProps} title={Label.SNMP}>
      {nodeSlide(this.dataClass)}
      {this.snmpSlice()}
    </Card>;
  }

}