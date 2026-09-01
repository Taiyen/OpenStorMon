import { HwTypeKey } from "@const/hwTypeKey.constants";
import { SnmpDeviceProps } from "@hostcfgs/deviceProps";
import { Card, Typography } from "antd";
import { ReactNode } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import { HostCfgCardProps } from "../../../../../data/props";
import { AbstractSnmpDevice, SnmpDeviceState } from "../AbstractSnmpDevice";
import { DeviceRegisterDecorator } from "../deviceRegister";
const { Link } = Typography;

class CiscoProps extends SnmpDeviceProps { }

@DeviceRegisterDecorator
export class Cisco extends AbstractSnmpDevice<CiscoProps> {

  static readonly HW_TYPES = [HwTypeKey.SANCISCO];
  protected readonly dataClass = CiscoProps;

  protected getInitialState(): SnmpDeviceState {
    return this.getInitialBaseState();
  }

  getNewHwType(): HwTypeKey {
    return Cisco.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card style={{ cursor: 'default' }} {...HostCfgCardProps} title="SNMP" extra={<XmHelp href="https://xormon.com/SAN-troubleshooting.php" title="SAN troubleshooting" />}>
      {this.snmpHostSlice()}
      <div style={{ textAlign: 'right' }}>
        <Link href="https://xormon.com/SNMPv3-compatability.php" target="_blank">Perl SNMP v3 support matrix</Link>
      </div>
    </Card>;
  }
}