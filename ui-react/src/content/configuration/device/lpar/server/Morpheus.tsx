import { HwTypeKey } from '@dto/constants/hwTypeKey.constants';
import { MorpheusProps } from '@dto/hostcfgs/morpheus.data';
import { Card, Form, Input } from 'antd';
import { ReactNode } from 'react';
import { XmInputPassword } from '../../../../../component/inputPassword/XmInputPassword';
import { HostCfgCardProps } from '../../../../../data/props';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractPlatform } from '../AbstractPlatform';
import { Label } from 'src/data/Label';

export default class Morpheus extends AbstractPlatform<MorpheusProps> {
  protected installUrl = 'https://xormon.com/server/monitoring/HPE-Morpheus/HPE-Morpheus-monitoring-installation.php';

  constructor(props: unknown) {
    super(props, HwTypeKey.MORPHEUS, MorpheusProps);
  }

  protected getCfgToSave(): HostCfgItem<MorpheusProps> {
    const data = super.getCfgToSave();
    data.data.port = data.data.apiPort;
    return data;
  }

  protected getFormItems(_initialCfg: HostCfgItem<MorpheusProps>): ReactNode {
    return (
      <>
        {this.commonCard()}
        <Card {...HostCfgCardProps} title="API">
          <Form.Item
            label={Label.HOST_NAME_IP}
            name={this.path(t => t.data.host)}
            rules={[{ required: true, message: 'Please enter hostname or IP!' }]}
          >
            <Input />
          </Form.Item>
          {this.getPort('API Port', this.path(t => t.data.apiPort))}
          <Form.Item
            label="Username"
            name={this.path(t => t.data.apiUsername)}
            rules={[{ required: true, message: 'Please enter username!' }]}
          >
            <Input autoComplete="off" />
          </Form.Item>
          <Form.Item
            label="Password"
            name={this.path(t => t.data.apiPassword)}
            rules={[{ required: !this.isEdit(), message: 'Please enter password!' }]}
          >
            <XmInputPassword />
          </Form.Item>
          <Form.Item label="OAuth scope" tooltip="Read-only scope required by HPE Morpheus VME API">
            <Input value="read" disabled />
          </Form.Item>
        </Card>
      </>
    );
  }
}
