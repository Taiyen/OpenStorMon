import { HwTypeKey } from "@const/hwTypeKey.constants";
import { CyberneticsVtlProps } from "@hostcfgs/cyberneticsvtl.data";
import { Card, Form, Input, Switch } from "antd";
import { ReactNode } from "react";
import { XmInputPassword } from "../../../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

/** Supports a static API token or username/password authentication. */
@DeviceRegisterDecorator
export class CyberneticsVtl extends AbstractDevice<CyberneticsVtlProps, { isToken: boolean; }> {

  static readonly HW_TYPES = [HwTypeKey.CYBERNETICSVTL];

  protected readonly dataClass = CyberneticsVtlProps;

  constructor(props) {
    super(props);
    this.state = {
      isToken: this.props.cfg.data?.isToken ?? Boolean(this.props.cfg.data?.apiToken)
    };
  }

  componentDidUpdate(prevProps: typeof this.props) {
    if (this.props.cfg.data?.isToken !== prevProps.cfg.data?.isToken) {
      this.setState({
        isToken: this.props.cfg.data?.isToken ?? Boolean(this.props.cfg.data?.apiToken)
      });
    }
  }

  getNewHwType(): HwTypeKey {
    return CyberneticsVtl.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={<>Cybernetics Virtual Tape Library</>}>
      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>

      <Form.Item label="Protocol" name={this.path(t => t.data.proto)} rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>

      {this.getPort('API port', this.path(t => t.data.apiPort))}

      <Form.Item label="API prefix" name={this.path(t => t.data.apiPrefix)}
        tooltip="VTL REST API base path. The standard API uses /api; change it only for a reverse proxy that uses a different path.">
        <Input placeholder="/api" />
      </Form.Item>

      <Form.Item label="Token/Password" name={this.path(t => t.data.isToken)} valuePropName="checked"
        initialValue={this.state.isToken}>
        <Switch className="xm-switch" checkedChildren="Token" unCheckedChildren="Password"
          onChange={checked => this.setState({ isToken: checked })} />
      </Form.Item>

      {this.state.isToken
        ? <Form.Item label="API token" name={this.path(t => t.data.apiToken)}
          rules={[{ required: !this.props.editing, whitespace: true }]}
          tooltip="Static REST API token sent directly in the Authorization header">
          <XmInputPassword />
        </Form.Item>
        : AbstractRestDevice.getUserPasSlice(this)}
    </Card>;
  }

}
