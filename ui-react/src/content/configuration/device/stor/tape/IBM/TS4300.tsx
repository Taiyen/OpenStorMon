import { HwTypeKey } from "@const/hwTypeKey.constants";
import { TS4300Props } from "@hostcfgs/ibmts4300.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";


@DeviceRegisterDecorator
export class TS4300 extends AbstractDevice<TS4300Props> {

  static readonly HW_TYPES = [HwTypeKey.IBMTS4300];

  protected readonly dataClass = TS4300Props;

  constructor(props) {
    super(props);
  }

  getNewHwType(): HwTypeKey {
    return TS4300.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={<>TS4300 Tape Library</>}>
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