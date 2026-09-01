import { HwTypeKey } from "@const/hwTypeKey.constants";
import { QuantumScalarProps } from "@hostcfgs/quantumscalar.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";


@DeviceRegisterDecorator
export class QuantumScalar extends AbstractDevice<QuantumScalarProps> {

  static readonly HW_TYPES = [HwTypeKey.QUANTUMSCALAR];

  protected readonly dataClass = QuantumScalarProps;

  constructor(props) {
    super(props);
  }

  getNewHwType(): HwTypeKey {
    return QuantumScalar.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={<>Quantum Scalar Tape Library</>}>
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