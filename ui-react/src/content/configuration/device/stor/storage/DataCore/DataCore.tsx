import { HwTypeKey } from "@const/hwTypeKey.constants";
import { DatacoreProps } from '@hostcfgs/datacore.data';
import { Card, Form, Input } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractDevice } from '../../AbstractDevice';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class DataCore extends AbstractDevice<DatacoreProps> {

  static readonly HW_TYPES = [HwTypeKey.DATACORE];

  protected readonly dataClass = DatacoreProps;

  getNewHwType(): HwTypeKey {
    return DataCore.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      <Form.Item label={`Node ${Label.HOSTNAME_IP}`} name={this.path(t => t.data.nodeHost)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label={`Proxy ${Label.HOSTNAME_IP}`} name={this.path(t => t.data.proxyHost)}>
        <Input />
      </Form.Item>
      <Form.Item label="Protocol" name={this.path(t => t.data.proto)} rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>
      {AbstractRestDevice.getUserPasSlice(this)}
    </Card>;
  }
}
