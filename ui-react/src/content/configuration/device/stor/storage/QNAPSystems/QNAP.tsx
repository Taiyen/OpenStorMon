import { HwTypeKey } from "@const/hwTypeKey.constants";
import { QnapProps } from "@hostcfgs/qnap.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractSshDevice } from "../../AbstractSshDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class QNAP extends AbstractSshDevice<QnapProps> {

  static readonly HW_TYPES = [HwTypeKey.QNAP];

  protected readonly dataClass = QnapProps;

  getNewHwType(): HwTypeKey {
    return QNAP.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={Label.SSH}>
      <Form.Item label="QNAP name" name={this.path(t => t.data.qnapName)} rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label="Q'center host or IP" name={this.path(t => t.data.sshHost)} rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      {this.portSlice()}
      {this.usernameSlice()}
      {AbstractSshDevice.getPassKeySwitchSlice(this)}
    </Card>;
  }

}