import { HwTypeKey } from "@const/hwTypeKey.constants";
import { DothillProps, SmiWbi } from "@hostcfgs/dothill.data";
import { Card, Form, Input, Radio } from "antd";
import { ReactNode } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import { XmInputPassword } from "../../../../../component/inputPassword/XmInputPassword";
import { HostCfgCardProps } from "../../../../../data/props";
import { AbstractDevice } from "../AbstractDevice";
import { DeviceRegisterDecorator } from "../deviceRegister";
import { nodeSlide } from "./INodes";

@DeviceRegisterDecorator
export class DotHill extends AbstractDevice<DothillProps> {

  static readonly HW_TYPES = [HwTypeKey.DOTHILL];

  protected readonly dataClass = DothillProps;

  getNewHwType(): HwTypeKey {
    return DotHill.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title="SMI-S/API">
      {nodeSlide(this.dataClass)}
      <Form.Item label="Protocol" name={this.path(t => t.data.proto)} rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>
      <Form.Item label="Storage username" name={this.path(t => t.data.username)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label="API password" name={this.path(t => t.data.password)} rules={[{ required: !this.props.editing, whitespace: true }]}>
        <XmInputPassword />
      </Form.Item>
      <Form.Item className="xm-form-extra" label="Interface" name={this.path(t => t.data.interface)} extra={<XmHelp href="https://xormon.com/DotHill-API-help.php" />}>
        <Radio.Group buttonStyle="solid">
          {Object.entries(SmiWbi).map(([key, val]) => <Radio.Button key={val} value={val}>{key}</Radio.Button>)}
        </Radio.Group>
      </Form.Item>
    </Card>;
  }

}