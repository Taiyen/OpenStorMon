import { Card, Form, Input } from 'antd';
import React from 'react';
import { XmInputPassword } from '../../../../../../component/inputPassword/XmInputPassword';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { Power, PowerType } from './PowerBase';

export default class PowerCMC extends Power {

  constructor(props) {
    super(props, PowerType.CMC);
  }

  protected getFormItems(initialCfg): React.ReactNode {
    return <>
      {this.commonCard('CMC alias')}

      <Card {...HostCfgCardProps} title="API">

        <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)} rules={[{ required: true, whitespace: true, message: 'Please input host!' }]} >
          <Input />
        </Form.Item>

        <Form.Item name={this.path(t => t.data.clientID)} label="Client ID" rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name={this.path(t => t.data.secret)} label="Client secret" rules={[{ required: !this.isEdit() }]}>
          <XmInputPassword />
        </Form.Item>

        <Form.Item label="Proxy protocol" name={this.path(t => t.data.protocol)} >
          {this.protoSelect()}
        </Form.Item>
        <Form.Item label="Proxy URL" name={this.path(t => t.data.proxyUrl)} >
          <Input />
        </Form.Item>
        <Form.Item name={this.path(t => t.data.proxyUser)} label="Proxy username" rules={[{ whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name={this.path(t => t.data.proxyPassword)} label="Proxy password" rules={[{ whitespace: true }]}>
          <XmInputPassword />
        </Form.Item>

      </Card>
    </>;
  }
}