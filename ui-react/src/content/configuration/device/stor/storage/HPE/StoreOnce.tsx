import { HwTypeKey } from "@const/hwTypeKey.constants";
import { StoreonceProps } from '@hostcfgs/storonce.data';
import { Card, Form } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';


@DeviceRegisterDecorator
export default class StoreOnce extends AbstractRestDevice<StoreonceProps> {

  static readonly HW_TYPES = [HwTypeKey.STOREONCE];

  protected readonly dataClass = StoreonceProps;

  getNewHwType(): HwTypeKey {
    return StoreOnce.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.hostSlice()}
      <Form.Item label="Protocol" name={this.path(t => t.data.proto)} rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>
      {this.userPasSlice()}
    </Card>;
  }
}
