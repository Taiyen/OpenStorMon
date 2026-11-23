import { HwTypeKey } from "@const/hwTypeKey.constants";
import { CloudianProps } from "@hostcfgs/cloudian.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class Cloudian extends AbstractDevice<CloudianProps> {

  static readonly HW_TYPES = [HwTypeKey.CLOUDIAN];

  protected readonly dataClass = CloudianProps;

  getNewHwType(): HwTypeKey {
    return Cloudian.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title="PROMETHEUS">
      <Form.Item label="Protocol" name={this.path(t => t.data.prometheusProtocol)} rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>
      <Form.Item label="Host" name={this.path(t => t.data.prometheusHost)} rules={[{ required: true, whitespace: true }]}>
        <Input placeholder={Label.HOSTNAME_IP} />
      </Form.Item>
      {AbstractRestDevice.getUserPasSlice(this)}
    </Card>;
  }
}
