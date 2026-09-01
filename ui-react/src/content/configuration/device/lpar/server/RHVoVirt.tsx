import { HwTypeKey } from "@const/hwTypeKey.constants";
import { OvirtProps } from '@hostcfgs/ovirt.data';
import { Card, Form, Input } from 'antd';
import { ReactNode } from 'react';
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

    </>;
  }
}
