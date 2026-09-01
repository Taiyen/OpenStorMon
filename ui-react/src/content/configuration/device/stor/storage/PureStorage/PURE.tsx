import { HwTypeKey } from "@const/hwTypeKey.constants";
import { IApiToken, TokenRestDeviceProps } from '@hostcfgs/deviceProps';
import { Card, Form, Switch } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice, path } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';
import { INPUT_PLACEHOLDER, XmInputPassword } from "../../../../../../component/inputPassword/XmInputPassword";
import { ExclusiveParams } from "../../AbstractSshDevice";

class PureProps extends TokenRestDeviceProps { }

@DeviceRegisterDecorator
export default class PURE extends AbstractRestDevice<PureProps, ExclusiveParams<{ isToken: boolean; }, unknown>> {

  static readonly HW_TYPES = [HwTypeKey.PURE];
  initIsToken = false;

  protected readonly dataClass = PureProps;

  constructor(props) {
    super(props);
    if (this.props.cfg.data?.isToken)
      this.initIsToken = true;

    this.state = { isToken: this.props.cfg.data?.isToken };
  }

  getNewHwType(): HwTypeKey {
    return PURE.HW_TYPES[0];
  }

  getTokenSlice() {
    return <Form.Item label="API Token" name={path<IApiToken>(t => t.data.apiToken)} rules={[{ required: !this.props.editing || !this.initIsToken, whitespace: true }]}>
      <XmInputPassword placeholder={this.props.editing && this.initIsToken ? INPUT_PLACEHOLDER : ''} />
    </Form.Item>;
  }

  getSwitchSlice() {
    return <Form.Item label="Token/Password" name={path<IApiToken>(t => t.data.isToken)} valuePropName="checked">
      <Switch className="xm-switch" checkedChildren="Token" unCheckedChildren="Password" onChange={e => this.setState({ ...this.state, isToken: e })} />
    </Form.Item>;
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.hostSlice()}
      {this.getSwitchSlice()}
      {this.state.isToken ? this.getTokenSlice() : this.userPasSlice()}
    </Card>;
  }
}
