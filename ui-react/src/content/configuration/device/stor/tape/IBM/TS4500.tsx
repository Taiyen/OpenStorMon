import { HwTypeKey } from "@const/hwTypeKey.constants";
import { TS4500Props } from "@hostcfgs/ibmts4500.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";


@DeviceRegisterDecorator
export class TS4500 extends AbstractDevice<TS4500Props> {

  static readonly HW_TYPES = [HwTypeKey.IBMTS4500];

  protected readonly dataClass = TS4500Props;

  constructor(props) {
    super(props);
  }

  getNewHwType(): HwTypeKey {
    return TS4500.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={<>TS4500 Tape Library</>}>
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