import { HwTypeKey } from "@const/hwTypeKey.constants";
import { InfiniguardProps } from '@hostcfgs/infiniguard.data';
import { Card, Form, Input } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class InfiniGuard extends AbstractRestDevice<InfiniguardProps> {

  static readonly HW_TYPES = [HwTypeKey.INFINIGUARD];

  protected readonly dataClass = InfiniguardProps;

  getNewHwType(): HwTypeKey {
    return InfiniGuard.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      <Form.Item label="System name" name={this.path(t => t.data.systemName)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      {this.restSlice(true)}
    </Card>;
  }
}
