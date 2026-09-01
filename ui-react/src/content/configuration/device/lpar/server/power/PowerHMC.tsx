import { Card, Col, Form, Input, Row, Switch } from 'antd';
import React from 'react';
import { XmHelp } from 'src/component/help/XmHelp';
import { XmInputPassword } from '../../../../../../component/inputPassword/XmInputPassword';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { Power, PowerType } from './PowerBase';

export default class PowerHMC extends Power {

  constructor(props) {
    super(props, PowerType.HMC);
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

        <Row>
          <Col span={12}>
            {this.getPort('Port', this.path(t => t.data.port), { labelCol: { span: 14 }, wrapperCol: { span: 10 } })}
          </Col>
          <Col style={{ marginTop: '0.25em' }}>*Older HMCs might require 12443 port</Col>
        </Row>


        <Form.Item name={this.path(t => t.data.username)} label="Username" rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name={this.path(t => t.data.password)} label="Password" rules={[{ required: !this.isEdit() }]}>
          <XmInputPassword />
        </Form.Item>

      </Card>

      <Card {...HostCfgCardProps} title={<Form.Item name={this.path(t => t.data.dual_hmc)} label='Dual HMC (2nd node)' valuePropName='checked'
        labelCol={{ span: 8 }} wrapperCol={{ span: 16 }}>
        <Switch />
      </Form.Item>} extra={<XmHelp href="https://xormon.com/HMC-dual-setup.php" title='Setup configuration' />}>

        <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.second_host)} rules={[{ required: this.state.cfgInEdit?.data.dual_hmc, message: 'Please input 2nd hmc host!' }]} >
          <Input disabled={!this.state.cfgInEdit?.data.dual_hmc} />
        </Form.Item>

      </Card>
    </>;
  }
}