import { HwTypeKey } from "@const/hwTypeKey.constants";
import { Par3Props, Par3Radio } from "@hostcfgs/3par.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from "react";
import { XmInputPassword } from "src/component/inputPassword/XmInputPassword";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class Par3 extends AbstractDevice<Par3Props, { cliApiSshRadio: Par3Radio }> {

  static readonly HW_TYPES = [HwTypeKey._3PAR];

  protected readonly dataClass = Par3Props;

  constructor(props) {
    super(props);
    this.state = { cliApiSshRadio: this.props.cfg.data?.cliApiSshRadio ? this.props.cfg.data.cliApiSshRadio : Par3Radio.WSAPI };
  }

  getNewHwType(): HwTypeKey {
    return Par3.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={<>WSAPI (REST API)
      <div style={{ fontWeight: 'normal', fontSize: '0.9em' }}>Note: Performance data for File Persona volumes are not collected and displayed when using API.</div>
    </>}>
      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      {this.state.cliApiSshRadio === Par3Radio.CLI && <>
        <Form.Item label="CLI username" name={this.path(t => t.data.cliUsername)} rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item label="CLI password" name={this.path(t => t.data.cliPassword)} rules={[{ required: !this.props.editing, whitespace: true }]}>
          <XmInputPassword />
        </Form.Item>
        <Form.Item label="CLIDIR" name={this.path(t => t.data.cliDir)} rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
      </>}
      {this.state.cliApiSshRadio === Par3Radio.SSH && <>
        <Form.Item label="SSH username" name={this.path(t => t.data.sshUsername)}>
          <Input />
        </Form.Item>
        <Form.Item label="SSH key file" name={this.path(t => t.data.sshKeyFile)}>
          <Input />
        </Form.Item>
      </>}
      {this.state.cliApiSshRadio === Par3Radio.WSAPI && <>
        {AbstractRestDevice.getPortSlice(this.dataClass)}
        {AbstractRestDevice.getUserPasSlice(this)}
        {/* <Form.Item labelCol={{ span: null }} wrapperCol={{ span: 6 }} label="Collect and save Volume capacity history" name={this.path(t => t.data.volumeCapacityHistory)}
            valuePropName="checked" style={{ marginLeft: '1em', marginBottom: 0 }}>
            <Checkbox />
          </Form.Item> */}
      </>}
    </Card>;
  }

}