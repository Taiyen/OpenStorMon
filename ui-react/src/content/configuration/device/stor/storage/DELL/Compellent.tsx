import { HwTypeKey } from "@const/hwTypeKey.constants";
import { CompellentDeviceProps } from '@hostcfgs/compellent.data';
import { Card, Form, Input } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class Compellent extends AbstractRestDevice<CompellentDeviceProps> {

  static readonly HW_TYPES = [HwTypeKey.COMPELLENT];

  protected readonly dataClass = CompellentDeviceProps;

  getNewHwType(): HwTypeKey {
    return Compellent.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      <Form.Item label="Storage name" name={this.path(t => t.data.storageName)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      {this.restSlice()}
    </Card>;
  }
}
