import { HwTypeKey } from "@const/hwTypeKey.constants";
import { RubrikProps } from '@hostcfgs/rubrik.data';
import { Card, Form, Input, Switch } from 'antd';
import { XmInputPassword } from 'src/component/inputPassword/XmInputPassword';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class Rubrik extends AbstractRestDevice<RubrikProps, { isToken: boolean }> {

  static readonly HW_TYPES = [HwTypeKey.RUBRIK];

  protected readonly dataClass = RubrikProps;

  constructor(props) {
    super(props);
    this.state = { isToken: this.props.cfg.data?.isToken };
  }

  getNewHwType(): HwTypeKey {
    return Rubrik.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>

      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.apiHost1)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>

      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.apiHost2)}>
        <Input />
      </Form.Item>

      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.apiHost3)}>
        <Input />
      </Form.Item>

      {this.portSlice()}

      <Form.Item label="Password / Token" name={this.path(t => t.data.isToken)} valuePropName="checked">
        <Switch className="xm-switch" checkedChildren="Token" unCheckedChildren="Password" onChange={e => this.setState({ ...this.state, isToken: e })} />
      </Form.Item>
      {this.state.isToken ?
        <Form.Item label="API token" name={this.path(t => t.data.apiToken)} rules={[{ required: !this.props.editing, whitespace: true }]}>
          <XmInputPassword />
        </Form.Item>
        : this.userPasSlice()}

    </Card>;
  }
}
