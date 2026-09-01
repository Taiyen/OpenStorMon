import { HwTypeKey } from "@const/hwTypeKey.constants";
import { SnmpDeviceProps } from "@hostcfgs/deviceProps";
import { Card, Typography } from "antd";
import { ReactNode } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import { HostCfgCardProps } from "src/data/props";
import { AbstractSnmpDevice, SnmpDeviceState } from "../AbstractSnmpDevice";
import { DeviceRegisterDecorator } from "../deviceRegister";
const { Link } = Typography;

class CiscoLANProps extends SnmpDeviceProps { }

@DeviceRegisterDecorator
export class CiscoLAN extends AbstractSnmpDevice<CiscoLANProps> {

  static readonly HW_TYPES = [HwTypeKey.LANCISCO];
  protected readonly dataClass = CiscoLANProps;

  protected getInitialState(): SnmpDeviceState {
    return this.getInitialBaseState();
  }

  getNewHwType(): HwTypeKey {
    return CiscoLAN.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card style={{ cursor: 'default' }} {...HostCfgCardProps} title="SNMP" extra={<XmHelp href="https://xormon.com/SAN-troubleshooting.php" title="SNMP troubleshooting" />}>
      {this.snmpHostSlice()}
      <div style={{ textAlign: 'right' }}>
        <Link href="https://xormon.com/SNMPv3-compatability.php" target="_blank">Perl SNMP v3 support matrix</Link>
      </div>
    </Card>;
  }
}