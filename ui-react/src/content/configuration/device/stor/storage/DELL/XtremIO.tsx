import { HwTypeKey } from "@const/hwTypeKey.constants";
import { XtremioProps } from "@hostcfgs/xtremio.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from 'react';
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";


@DeviceRegisterDecorator
export class XtremIO extends AbstractRestDevice<XtremioProps> {

  static readonly HW_TYPES = [HwTypeKey.XTREMIO];

  protected readonly dataClass = XtremioProps;

  getNewHwType(): HwTypeKey {
    return XtremIO.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      <Form.Item label="Cluster name" name={this.path(t => t.data.cluster)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      {this.restSlice()}
    </Card>;
  }
}
