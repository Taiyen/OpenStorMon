import { HwTypeKey } from "@const/hwTypeKey.constants";
import { NetappProps } from '@hostcfgs/netapp.data';
import { Card } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class Netapp extends AbstractRestDevice<NetappProps> {

  static readonly HW_TYPES = [HwTypeKey.NETAPP];

  protected readonly dataClass = NetappProps;

  getNewHwType(): HwTypeKey {
    return HwTypeKey.NETAPP;
  }

  render() {
    /*
    return <>
      <Card {...HostCfgCardProps} title="Auth common">
        <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)}
          rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item label="Username" name={this.path(t => t.data.username)}
          rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <FormPassword formItem={{
          label: "Password", name: this.path(t => t.data.password),
          rules: [{ required: !this.props.editing, whitespace: true }]
        }} />
      </Card>
      <Card {...HostCfgCardProps} title="ONTAPI">
        <Row>
          <Col span={12}>
            {this.getPort('API port', this.path(t => t.data.apiPort), { labelCol: { span: 14 } })}
          </Col>
          <Col span={12}>
            <Form.Item label="SSL" labelCol={{ span: null }} name={this.path(t => t.data.apiSSL)} valuePropName="checked" >
              <Checkbox />
            </Form.Item>
          </Col>
        </Row>
      </Card>
      <Card {...HostCfgCardProps} title={Label.SSH}>
        {this.getPort('SSH port', this.path(t => t.data.sshPort))}
        {AbstractSshDevice.getSwitchSlice(this)}
        {this.state.isKeyFile ? AbstractSshDevice.getKeyFileSlice(this) : null}
      </Card>
    </>;
     */
    return <Card {...HostCfgCardProps} title={Label.REST_API}>{this.restSlice()}</Card>;
  }
}
