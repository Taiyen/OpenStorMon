import { HwTypeKey } from "@const/hwTypeKey.constants";
import { HNASProps } from "@hostcfgs/hnas.data";
import { Card, Form, Switch } from "antd";
import { ReactNode } from "react";
import { XmInputPassword } from "src/component/inputPassword/XmInputPassword";
import { Label } from "src/data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";
import { nodeSlide } from "../INodes";

@DeviceRegisterDecorator
export class HNAS extends AbstractRestDevice<HNASProps, { isToken: boolean }> {
  static readonly HW_TYPES = [HwTypeKey.HNAS];
  protected readonly dataClass = HNASProps;

  constructor(props) {
    super(props);
    this.state = { isToken: this.props.cfg.data?.isToken };
  }

  getNewHwType(): HwTypeKey {
    return HNAS.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card  {...HostCfgCardProps} title={Label.REST_API}>
      {nodeSlide(this.dataClass)}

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