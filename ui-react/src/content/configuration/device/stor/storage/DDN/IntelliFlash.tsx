import { HwTypeKey } from "@const/hwTypeKey.constants";
import { DdnintelliflashProps } from "@hostcfgs/ddnintelliflash.data";
import { Card, Form, Input } from "antd";
import { Label } from "src/data/Label";
import { HostCfgCardProps } from "src/data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";
@DeviceRegisterDecorator
export default class IntelliFlash extends AbstractDevice<DdnintelliflashProps> {

  static readonly HW_TYPES = [HwTypeKey.DDNINTELLIFLASH];

  protected readonly dataClass = DdnintelliflashProps;

  getNewHwType(): HwTypeKey {
    return IntelliFlash.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      <Form.Item label="IP Node" name={this.path(t => t.data.ipNode)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      {AbstractRestDevice.getUserPasSlice(this)}
    </Card>;
  }
}