import { HwTypeKey } from "@dto/constants/hwTypeKey.constants";
import { TS3500Props } from "@dto/hostcfgs/ibmts3500.data";
import { Card } from "antd";
import { ReactNode } from "react";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractSnmpDevice } from "../../AbstractSnmpDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class TS3500 extends AbstractSnmpDevice<TS3500Props> {
  static readonly HW_TYPES = [HwTypeKey.IBMTS3500];
  protected readonly dataClass = TS3500Props;

  protected getInitialState() {
    return this.getInitialBaseState();
  }

  getNewHwType(): HwTypeKey {
    return TS3500.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title="TS3500 Tape Library (SNMP)">
      {this.snmpHostSlice()}
    </Card>;
  }
}

