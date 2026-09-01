import { HwTypeKey } from "@const/hwTypeKey.constants";
import { TokenRestDeviceProps } from '@hostcfgs/deviceProps';
import { Card, Form } from 'antd';
import { XmInputPassword } from 'src/component/inputPassword/XmInputPassword';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

class PureBladeProps extends TokenRestDeviceProps {
}

@DeviceRegisterDecorator
export default class PureBlade extends AbstractRestDevice<PureBladeProps> {

  static readonly HW_TYPES = [HwTypeKey.PUREBLADE];

  protected readonly dataClass = PureBladeProps;

  getNewHwType(): HwTypeKey {
    return PureBlade.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.hostSlice()}
      <Form.Item label="API token" name={this.path(t => t.data.apiToken)} rules={[{ required: !this.props.editing, whitespace: true }]}>
        <XmInputPassword />
      </Form.Item>
    </Card>;
  }
}
