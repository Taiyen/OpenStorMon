import { HwTypeKey } from "@const/hwTypeKey.constants";
import { OvirtProps } from '@hostcfgs/ovirt.data';
import { Card, Form, Input } from 'antd';
import { ReactNode } from 'react';
import { XmHelp } from 'src/component/help/XmHelp';
import { XmInputPassword } from '../../../../../component/inputPassword/XmInputPassword';
import { Label } from '../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../data/props';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractPlatform } from '../AbstractPlatform';

export default class RHVoVirt extends AbstractPlatform<OvirtProps> {

  protected installUrl = "https://xormon.com/RedHat-Virtualization-monitoring-installation.php";

  constructor(props) {
    super(props, HwTypeKey.OVIRT, OvirtProps);
  }

  protected getFormItems(initialCfg: HostCfgItem<OvirtProps>): ReactNode {
    return <>
      {this.commonCard()}

      <Card {...HostCfgCardProps} title="oVirt Data Warehouse history DB ">

        <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)} rules={[{ required: true, message: 'Please input host!' }]} >
          <Input />
        </Form.Item>

        {this.getPort('DB Port', this.path(t => t.data.port))}

        <Form.Item label='Username' name={this.path(t => t.data.username)} rules={[{ required: true, message: 'Please input username!' }]} >
          <Input />
        </Form.Item>
        <Form.Item label='Password' name={this.path(t => t.data.password)} rules={[{ required: !this.isEdit(), message: 'Please input password!' }]}>
          <XmInputPassword />
        </Form.Item>

      </Card>

      <Card {...HostCfgCardProps} title="oVirt REST API" extra={<XmHelp href="https://xormon.com/RedHat-Virtualization-monitoring-API.php" tooltip="Optional — enables storage LUN topology. Click for REST API setup instructions." />}>

        <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.apiHost)} help="oVirt Engine REST API host. Leave empty to reuse the Data Warehouse host above." >
          <Input placeholder="ov-engine.example.com" />
        </Form.Item>

        {this.getPort('API Port', this.path(t => t.data.apiPort))}

        <Form.Item label='Username' name={this.path(t => t.data.apiUsername)} >
          <Input placeholder="admin@ovirt@internalsso" />
        </Form.Item>
        <Form.Item label='Password' name={this.path(t => t.data.apiPassword)} >
          <XmInputPassword />
        </Form.Item>

      </Card>

    </>;
  }
}
