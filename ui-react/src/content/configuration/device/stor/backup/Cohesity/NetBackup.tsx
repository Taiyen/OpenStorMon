import { Card, Form, Input, Select, Switch } from 'antd';

import { HwTypeKey } from '@const/hwTypeKey.constants';
import { NetBackupDomainType, NetBackupProps } from '@hostcfgs/netbackup.data';
import { XmInputPassword } from 'src/component/inputPassword/XmInputPassword';
import { XmSelect } from 'src/component/select/XmSelect';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class NetBackup extends AbstractRestDevice<NetBackupProps, { isKey: boolean }> {

  static readonly HW_TYPES = [HwTypeKey.NETBACKUP];

  protected readonly dataClass = NetBackupProps;

  constructor(props) {
    super(props);
    this.state = { isKey: this.props.cfg.data?.isKey };
  }

  getNewHwType(): HwTypeKey {
    return NetBackup.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.hostSlice()}
      <Form.Item label="Protocol" name={this.path(t => t.data.proto)} rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>
      <Form.Item label="Key/Password auth" name={this.path(t => t.data.isKey)} valuePropName="checked">
        <Switch className="xm-switch" checkedChildren="Key" unCheckedChildren="Password" onChange={e => this.setState({ ...this.state, isKey: e })} />
      </Form.Item>
      {this.state.isKey ? <Form.Item label="API key" name={this.path(t => t.data.apiKey)}
        rules={[{ required: !this.props.editing, whitespace: true }]}>
        <XmInputPassword />
      </Form.Item> : <>
        <Form.Item label="Domain type" name={this.path(t => t.data.domainType)}
          rules={[{ required: true, whitespace: true }]}>
          <XmSelect ignoreReadonly>
            {Object.entries(NetBackupDomainType).map(([key, val]) => <Select.Option key={key} value={key}>{val}</Select.Option>)}
          </XmSelect>
        </Form.Item>
        <Form.Item label="Domain name" name={this.path(t => t.data.domainName)}
          rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        {this.userPasSlice()}
      </>}
    </Card>;
  }
}
