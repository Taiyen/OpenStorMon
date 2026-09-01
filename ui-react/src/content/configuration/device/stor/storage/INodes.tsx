import { BaseDeviceProps, INodes12 } from '@hostcfgs/deviceProps';
import { Form, Input } from 'antd';
import { nameof } from 'ts-simple-nameof';
import { Label } from '../../../../../data/Label';
import { HostCfgItem } from '../../ConfigurationTypes';
import { TypeStatic } from '../deviceRegister';

function path(selector: (props: HostCfgItem<BaseDeviceProps & INodes12>) => unknown) {
  return nameof<HostCfgItem<BaseDeviceProps & INodes12>>(selector).split('.');
}

export function nodeSlide<T extends BaseDeviceProps & INodes12>(cls: TypeStatic<T>) {
  return <>
    <Form.Item label={`Node1 ${Label.HOSTNAME_IP}`} name={path(t => t.data.node1Host)}
      rules={[{ required: true, whitespace: true }]}>
      <Input />
    </Form.Item>
    <Form.Item label={`Node2 ${Label.HOSTNAME_IP}`} name={path(t => t.data.node2Host)}>
      <Input />
    </Form.Item>
  </>;
}