import { HwTypeKey } from "@const/hwTypeKey.constants";
import { VeeamProps } from "@hostcfgs/veeam.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";


@DeviceRegisterDecorator
export class Veeam extends AbstractDevice<VeeamProps> {

  static readonly HW_TYPES = [HwTypeKey.VEEAM];

  protected readonly dataClass = VeeamProps;

  constructor(props) {
    super(props);
  }

  getNewHwType(): HwTypeKey {
    return Veeam.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={<>Veeam Backup & Replication (Veeam One REST API v2.2)</>}>
      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      {<>
        {AbstractRestDevice.getPortSlice(this.dataClass)}
        {AbstractRestDevice.getUserPasSlice(this)}
      </>}
    </Card>;
  }

}