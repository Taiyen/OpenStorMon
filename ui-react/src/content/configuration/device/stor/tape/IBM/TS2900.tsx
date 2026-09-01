import { HwTypeKey } from "@const/hwTypeKey.constants";
import { TS2900Props } from "@hostcfgs/ibmts2900.data";
import { Card } from "antd";
import { ReactNode } from "react";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractSnmpDevice } from "../../AbstractSnmpDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class TS2900 extends AbstractSnmpDevice<TS2900Props> {
  static readonly HW_TYPES = [HwTypeKey.IBMTS2900];
  protected readonly dataClass = TS2900Props;

  protected getInitialState() {
    return this.getInitialBaseState();
  }

  getNewHwType(): HwTypeKey {
    return TS2900.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title="TS2900 Tape Library (SNMP)">
      {this.snmpHostSlice()}
    </Card>;
  }
}
