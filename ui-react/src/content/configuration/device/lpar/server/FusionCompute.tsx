import { HwTypeKey } from "@const/hwTypeKey.constants";
import { FusioncomputeProps } from '@hostcfgs/fusioncompute.data';
import { Card, Form, Input } from 'antd';
import { ReactNode } from 'react';
import { XmInputPassword } from '../../../../../component/inputPassword/XmInputPassword';
import { Label } from '../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../data/props';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractPlatform } from '../AbstractPlatform';

export default class FusionCompute extends AbstractPlatform<FusioncomputeProps> {

  protected installUrl = "https://xormon.com/Huawei-FusionCompute-monitoring-installation.php";

  constructor(props) {
    super(props, HwTypeKey.FUSIONCOMPUTE, FusioncomputeProps);
  }

  protected getFormItems(initialCfg: HostCfgItem<FusioncomputeProps>): ReactNode {
    return <>
      {this.commonCard()}

      <Card {...HostCfgCardProps} title="VRM API">

        <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)} rules={[{ required: true, message: 'Please input host!' }]} >
          <Input />
        </Form.Item>

        <Form.Item label="Protocol" name={this.path(t => t.data.protocol)} rules={[{ required: true }]} >
          {this.protoSelect()}
        </Form.Item>

        {this.getPort('Port', this.path(t => t.data.port))}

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
