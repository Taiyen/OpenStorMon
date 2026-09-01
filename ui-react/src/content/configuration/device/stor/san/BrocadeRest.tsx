import { HwTypeKey } from "@dto/constants/hwTypeKey.constants";
import { BrocadeRestProps } from "@dto/hostcfgs/brocaderestapi.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { Label } from "src/data/Label";
import { XmHelp } from "../../../../../component/help/XmHelp";
import { HostCfgCardProps } from "../../../../../data/props";
import { AbstractRestDevice } from "../AbstractRestDevice";
import { AbstractSnmpNetworkDevice, FabricState } from "../AbstractSnmpNetworkDevice";
import { DeviceRegisterDecorator } from "../deviceRegister";

@DeviceRegisterDecorator
export class BrocadeRest extends AbstractRestDevice<BrocadeRestProps, FabricState> {

  static readonly HW_TYPES = [HwTypeKey.SANBRCDRESTAPI];
  protected readonly dataClass = BrocadeRestProps;

  constructor(props) {
    super(props);
    this.state = { fabrics: [], newLabel: '', renFabric: null };
  }

  componentDidMount(): void {
    super.componentDidMount?.();
    void AbstractSnmpNetworkDevice.getFabrics(this.abortCtrl.signal).then(fabrics => fabrics && this.setState({ fabrics: fabrics }));
  }

  getNewHwType(): HwTypeKey {
    return BrocadeRest.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.hostSlice()}
      <Form.Item label="Protocol" name={this.path(t => t.data.proto)} rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>
      {this.portSlice()}
      {this.userPasSlice()}
      {AbstractSnmpNetworkDevice.fabricSlice(this)}
      <Form.Item className="xm-form-item-extra" label="Switch IP" name={this.path(t => t.data.switchIP)} rules={[{ whitespace: true }]}
        extra={<XmHelp title="Set the switch IP address if:
- you have set the hostname as the connection endpoint
- the switch is behind a NAT" href={null} />}>
        <Input />
      </Form.Item>
      {AbstractSnmpNetworkDevice.vfIdSlice(this)}
    </Card>;
  }
}
