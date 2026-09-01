import { HwTypeKey } from "@dto/constants/hwTypeKey.constants";
import { XenserverProps } from '@dto/hostcfgs/xenserver.data';
import { Card, Form, Input } from 'antd';
import { ReactNode } from 'react';
import { XmInputPassword } from '../../../../../component/inputPassword/XmInputPassword';
import { HostCfgCardProps } from '../../../../../data/props';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractPlatform } from '../AbstractPlatform';

export default class Xenserver extends AbstractPlatform<XenserverProps> {

  protected installUrl = "https://xormon.com/XenServer-monitoring-installation.php";

  constructor(props) {
    super(props, HwTypeKey.XENSERVER, XenserverProps);
  }

  protected getFormItems(initialCfg: HostCfgItem<XenserverProps>): ReactNode {
    return <>
      {this.commonCard()}

      <Card {...HostCfgCardProps} title="API">

        <Form.Item label='Pool Master Host' name={this.path(t => t.data.host)} rules={[{ required: true, message: 'Please input pool master host IP or hostname!' }]}
          >
          <Input />
        </Form.Item>

         {this.getPort(
            "Port",
            this.path((t) => t.data.port)
          )}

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
