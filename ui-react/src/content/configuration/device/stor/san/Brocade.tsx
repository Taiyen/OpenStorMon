import { HwTypeKey } from "@const/hwTypeKey.constants";
import { SnmpNetworkDeviceProps } from "@hostcfgs/deviceProps";
import { Card, Typography } from "antd";
import { ReactNode } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import { HostCfgCardProps } from "../../../../../data/props";
import { AbstractSnmpNetworkDevice } from "../AbstractSnmpNetworkDevice";
import { DeviceRegisterDecorator } from "../deviceRegister";
const { Link } = Typography;

class BrocadeProps extends SnmpNetworkDeviceProps { }

@DeviceRegisterDecorator
export class Brocade extends AbstractSnmpNetworkDevice<BrocadeProps> {

  static readonly HW_TYPES = [HwTypeKey.SANBRCD];
  protected readonly dataClass = BrocadeProps;

  getNewHwType(): HwTypeKey {
    return Brocade.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card style={{ cursor: 'default' }} {...HostCfgCardProps} title="SNMP" extra={<XmHelp href="https://xormon.com/SAN-troubleshooting.php" title="SAN troubleshooting" />}>
      {this.snmpHostFabricSlice()}
      <div style={{ margin: '1em 0 0', textAlign: 'right' }}>Note: SNMP v2 is blocked beginning with FOS v9.1.0</div>
      <div style={{ textAlign: 'right' }}>
        <Link href="https://xormon.com/SNMPv3-compatability.php" target="_blank">Perl SNMP v3 support matrix</Link>
      </div>
    </Card>;
  }
}