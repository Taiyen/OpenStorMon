import { SnmpStorageDeviceProps } from "@hostcfgs/deviceProps";
import { SnmpVersion } from "@hostcfgs/hostcfgData.types";
import { Form, Input } from "antd";
import { AbstractSnmpDevice, SnmpDeviceState } from "./AbstractSnmpDevice";

export abstract class AbstractSnmpStorageDevice<P extends SnmpStorageDeviceProps, S extends SnmpDeviceState = SnmpDeviceState> extends AbstractSnmpDevice<P, S> {

  public isProxySupported(): boolean {
    return false;
  }

  protected snmpHostContextSlice() {
    return <>
      {this.snmpHostSlice()}
      {this.state.version === SnmpVersion.SNMPv3 ? <Form.Item label="Context name" name={this.path(t => t.data.snmpContextName)}>
        <Input />
      </Form.Item> : null}
    </>;
  }
}