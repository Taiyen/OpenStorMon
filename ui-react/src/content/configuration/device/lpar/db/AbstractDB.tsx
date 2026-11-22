import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { AbstractDBProps } from '@hostcfgs/deviceProps';
import { Button, Card, Checkbox, Col, Form, FormListFieldData, FormListOperation, Input, Row } from 'antd';
import React from 'react';
import { Label } from 'src/data/Label';
import { XmInputPassword } from '../../../../../component/inputPassword/XmInputPassword';
import { FormItemFullWrap, HostCfgCardProps } from '../../../../../data/props';
import { AbstractPlatform } from '../AbstractPlatform';
import { XmHelp } from "../../../../../component/help/XmHelp";

export abstract class AbstractDB<P extends AbstractDBProps> extends AbstractPlatform<P> {

  protected getApiCard(): React.ReactNode {
    return <Card {...HostCfgCardProps} title="API">

      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)} rules={[{ required: true, whitespace: true }]} >
        <Input />
      </Form.Item>

      {this.getPort('Port', this.path(t => t.data.port))}

      <Form.Item name={this.path(t => t.data.instance)} label="DB Name" rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>

      <Form.Item name={this.path(t => t.data.username)} label="Username" rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>

      <Form.Item name={this.path(t => t.data.password)} label="Password" rules={[{ required: !this.isEdit() }]}>
        <XmInputPassword />
      </Form.Item>

    </Card>;
  }

  protected getWhitelistCard() {
    let ops: FormListOperation;
    return <Card
      {...HostCfgCardProps} styles={{ body: { paddingLeft: '1em' } }}
      title={<span title="">
        <XmHelp title='Instead of monitoring the whole cluster, whitelist allows you to pick out only the databases that matter.' style={{ float: 'right' }} href="#" />
        <Form.Item labelCol={{ span: null }} name={this.path(t => t.data.use_whitelist)} label="Whitelist" valuePropName="checked"><Checkbox /></Form.Item>
      </span>}
      extra={this.state.cfgInEdit?.data.use_whitelist && <Button className="xm-card-button" title='Add database instance to whitelist' onClick={() => ops.add()}><PlusOutlined /> Instance</Button>}>
      <Form.List name={this.path(t => t.data.dbs)}>
        {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => {
          ops = op;
          return this.state.cfgInEdit.data.use_whitelist && fields.map(({ key, name, ...restField }) => <Row key={key} className="xm-form-no-message">
            <Col span={23}>
              <Form.Item {...restField} name={[name]} label="Instance" rules={[{ required: this.state.cfgInEdit.data.use_whitelist, whitespace: true }]} {...FormItemFullWrap}>
                <Input />
              </Form.Item>
            </Col>
            <Col span={1}>
              {fields.length > 1 ? <MinusCircleOutlined title="Remove Instance" className='hover-danger' style={{ verticalAlign: 'bottom', marginLeft: '0.5em' }}
                onClick={() => op.remove(name)} /> : null}
            </Col>
          </Row>);
        }}
      </Form.List>
    </Card>
  }
}
