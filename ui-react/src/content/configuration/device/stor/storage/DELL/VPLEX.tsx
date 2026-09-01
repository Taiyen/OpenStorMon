import { HwTypeKey } from "@const/hwTypeKey.constants";
import { VplexProps } from "@hostcfgs/vplex.data";
import { Card, Checkbox, Form, Input } from "antd";
import { ReactNode } from 'react';
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { AbstractSshDevice } from "../../AbstractSshDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";


@DeviceRegisterDecorator
export class VPLEX extends AbstractRestDevice<VplexProps, { isApi: boolean, isKeyFile: boolean; }> {

  static readonly HW_TYPES = [HwTypeKey.VPLEX];

  protected readonly dataClass = VplexProps;

  constructor(props) {
    super(props);
    this.state = { isApi: this.props.cfg.data?.isApi, isKeyFile: this.props.cfg.data?.isKeyFile };
  }

  getNewHwType(): HwTypeKey {
    return VPLEX.HW_TYPES[0];
  }

  render(): ReactNode {
    return <>
      <Card {...HostCfgCardProps} title={Label.SSH}>
        <Form.Item label="Cluster name" name={this.path(t => t.data.cluster)}
          rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        {AbstractSshDevice.getSshSlice(this.dataClass)}
        {AbstractSshDevice.getPassKeySwitchSlice(this)}
      </Card>
      <Card {...HostCfgCardProps} title={Label.REST_API}>
        {this.restSlice()}
      </Card>
    </>;
  }
}
