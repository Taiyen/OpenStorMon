import { HwTypeKey } from '@dto/constants/hwTypeKey.constants';
import { HPEOneViewDeviceProps } from '@hostcfgs/hpeoneview.data';
import { Form, Input } from 'antd';
import { DeviceRegisterDecorator } from '../stor/deviceRegister';
import BaseServerSP from './BaseServerSP';

@DeviceRegisterDecorator
export default class HPEOneView extends BaseServerSP<HPEOneViewDeviceProps> {
  static readonly HW_TYPES = [HwTypeKey.HPEONEVIEW];
  protected readonly dataClass = HPEOneViewDeviceProps;

  getNewHwType(): HwTypeKey {
    return HPEOneView.HW_TYPES[0];
  }

  render() {
    return this.renderBase(
      <Form.Item label="Domain" name={this.path(t => t.data.domain)} rules={[{ required: true }]} initialValue={'Local'}>
        <Input />
      </Form.Item>
    );
  }
}