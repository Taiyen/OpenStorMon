import { HwTypeKey } from "@const/hwTypeKey.constants";
import { VmaxProps } from '@hostcfgs/vmax.data';
import { Card, Form, Input } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class VMAX extends AbstractRestDevice<VmaxProps> {

  static readonly HW_TYPES = [HwTypeKey.VMAX];

  protected readonly dataClass = VmaxProps;

  getNewHwType(): HwTypeKey {
    return VMAX.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {AbstractRestDevice.getHostSlice(this.dataClass, this, undefined, Label.HOST_NAME_IP + ' 1')}
      <Form.Item label={Label.HOST_NAME_IP + ' 2'} name={this.path(t => t.data.apiHost2)}>
        <Input />
      </Form.Item>
      {this.portSlice()}
      {this.userPasSlice()}
      <Form.Item label="Symmetrix ID" name={this.path(t => t.data.symmetrix)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
    </Card>;
  }
}
