import { HwTypeKey } from "@const/hwTypeKey.constants";
import { IbmtsmProps } from "@hostcfgs/ibmtsm.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { XmInputPassword } from "src/component/inputPassword/XmInputPassword";
import { Label } from "src/data/Label";
import { HostCfgCardProps } from "src/data/props";
import { AbstractSshDevice } from "../../AbstractSshDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class TSM extends AbstractSshDevice<IbmtsmProps> {

  static readonly HW_TYPES = [HwTypeKey.IBMTSM];

  protected dataClass = IbmtsmProps;

  getNewHwType(): HwTypeKey {
    return TSM.HW_TYPES[0];
  }

  render(): ReactNode {
    return <>
      <Card {...HostCfgCardProps} title={Label.SSH}>
        {this.sshSlice()}
        {AbstractSshDevice.getPassKeySwitchSlice(this)}
      </Card>

      <Card {...HostCfgCardProps} title="DSMADMC">
        <Form.Item label="Stanza(Server name)" name={this.path(t => t.data.stanza)}
          rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item label="Username ID" name={this.path(t => t.data.dsmadmcUsername)}
          rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item label="Password" name={this.path(t => t.data.dsmadmcPassword)} rules={[{ required: !this.props.editing, whitespace: true }]}>
          <XmInputPassword />
        </Form.Item>
      </Card>
    </>;
  }

}