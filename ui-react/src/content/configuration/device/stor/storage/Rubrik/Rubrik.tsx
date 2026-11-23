import { HwTypeKey } from "@const/hwTypeKey.constants";
import { AuthMethod, RubrikProps } from '@hostcfgs/rubrik.data';
import { Card, Form, Input, Radio, Space } from 'antd';
import { XmInputPassword } from 'src/component/inputPassword/XmInputPassword';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

const authOptions = [
  { label: 'Password', value: AuthMethod.PASSWORD },
  { label: 'Token', value: AuthMethod.TOKEN },
  { label: 'Service Account', value: AuthMethod.SERVICE_ACCOUNT }
];

@DeviceRegisterDecorator
export default class Rubrik extends AbstractRestDevice<RubrikProps, { authMethod: AuthMethod; }> {

  static readonly HW_TYPES = [HwTypeKey.RUBRIK];

  protected readonly dataClass = RubrikProps;

  constructor(props) {
    super(props);
    this.state = {
      authMethod: this.props.cfg.data?.authMethod
        || (this.props.cfg.data?.isToken ? AuthMethod.TOKEN : AuthMethod.PASSWORD)
    };
  }

  componentDidUpdate(prevProps: typeof this.props, prevState: Readonly<RubrikProps>) {
    if (this.props?.cfg.data?.isToken !== prevProps?.cfg.data?.isToken
      || this.props?.cfg.data?.authMethod !== prevProps?.cfg.data?.authMethod) {
      this.setState({
        authMethod: this.props?.cfg.data?.authMethod
          || (this.props.cfg.data?.isToken ? AuthMethod.TOKEN : AuthMethod.PASSWORD)
      });
    }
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

      <Card {...HostCfgCardProps} title={<Space>Auth method: <Form.Item noStyle name={this.path(t => t.data.authMethod)}
        labelCol={{ span: null }} rules={[{ required: true }]} initialValue={this.state.authMethod}>
        <Radio.Group
          options={authOptions}
          onChange={e => this.setState({ authMethod: e.target.value })}
          optionType="button"
          buttonStyle="solid"
        />
      </Form.Item></Space>}>

        {this.state.authMethod === AuthMethod.TOKEN &&
          <Form.Item label="API token" name={this.path(t => t.data.apiToken)} rules={[{ required: !this.props.editing, whitespace: true }]}>
            <XmInputPassword />
          </Form.Item>}

        {this.state.authMethod === AuthMethod.PASSWORD && this.userPasSlice()}

        {this.state.authMethod === AuthMethod.SERVICE_ACCOUNT && <>
          <Form.Item label="Client ID" name={this.path(t => t.data.clientId)} rules={[{ required: !this.props.editing, whitespace: true }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Client Secret" name={this.path(t => t.data.clientSecret)} rules={[{ required: !this.props.editing, whitespace: true }]}>
            <XmInputPassword />
          </Form.Item>
        </>}

      </Card>

    </Card>;
  }
}
