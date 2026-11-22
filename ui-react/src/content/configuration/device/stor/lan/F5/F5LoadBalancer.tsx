import { HwTypeKey } from "@const/hwTypeKey.constants";
import { F5loadbalancerProps } from "@hostcfgs/f5loadbalancer.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { XmInputPassword } from "../../../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

/**
 * F5 BIG-IP Load Balancer device card. Authenticates via iControl REST
 * (POST /mgmt/shared/authn/login with username/password).
 */
@DeviceRegisterDecorator
export class F5LoadBalancer extends AbstractDevice<F5loadbalancerProps> {

  static readonly HW_TYPES = [HwTypeKey.F5LOADBALANCER];

  protected readonly dataClass = F5loadbalancerProps;

  constructor(props) {
    super(props);
  }

  getNewHwType(): HwTypeKey {
    return F5LoadBalancer.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={<>F5 BIG-IP (iControl REST)</>}>
      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)}
        rules={[{ required: true, whitespace: true }]}>
        <Input placeholder="bigip.example.com" />
      </Form.Item>

      <Form.Item label="Protocol" name={this.path(t => t.data.protocol)}
        rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>

      {this.getPort('Port', this.path(t => t.data.port))}

      <Form.Item label="Username" name={this.path(t => t.data.username)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>

      <Form.Item label="Password" name={this.path(t => t.data.password)}
        rules={[{ required: !this.props.editing, whitespace: true }]}>
        <XmInputPassword />
      </Form.Item>
    </Card>;
  }
}
