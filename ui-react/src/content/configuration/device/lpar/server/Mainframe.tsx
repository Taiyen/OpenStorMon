import { HwTypeKey } from '@const/hwTypeKey.constants';
import { MainframeProps } from '@hostcfgs/mainframe.data';
import { Card, Form, Input } from 'antd';
import React from 'react';
import { XmInputPassword } from 'src/component/inputPassword/XmInputPassword';
import { Label } from 'src/data/Label';
import { HostCfgCardProps } from 'src/data/props';
import { AbstractPlatform } from '../AbstractPlatform';

export default class Mainframe extends AbstractPlatform<MainframeProps> {

  //TODO: url for mainframe
  protected readonly installUrl = "https://xormon.com/IBM-mainframe-monitoring-installation.php";

  constructor(props) {
    super(props, HwTypeKey.MAINFRAME, MainframeProps);
  }

  protected getFormItems(initialCfg): React.ReactNode {
    return <>
      {this.commonCard('HMC alias')}

      <Card {...HostCfgCardProps} title="REST API">

        <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)} rules={[{ required: true, whitespace: true, message: 'Please input host!' }]} >
          <Input />
        </Form.Item>

        <Form.Item label="Protocol" name={this.path(t => t.data.protocol)} rules={[{ required: true }]} >
          {this.protoSelect()}
        </Form.Item>

        {this.getPort('Port', this.path(t => t.data.port))}

        <Form.Item name={this.path(t => t.data.username)} label="Username" rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name={this.path(t => t.data.password)} label="Password" rules={[{ required: !this.isEdit() }]}>
          <XmInputPassword />
        </Form.Item>

      </Card>

    </>;
  }
}