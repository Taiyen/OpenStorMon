import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { FalconstorProps } from '@hostcfgs/falconstor.data';
import { Button, Card, Col, Form, Input, Row } from 'antd';
import { FormListFieldData, FormListOperation } from 'antd/es/form/FormList';
import React from 'react';
import { Label } from '../../../../../../data/Label';
import { FormItemFullWrap, HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';


@DeviceRegisterDecorator
export default class FalconStor extends AbstractRestDevice<FalconstorProps> {

  static readonly HW_TYPES = [HwTypeKey.FALCONSTOR];

  protected readonly dataClass = FalconstorProps;

  getNewHwType(): HwTypeKey {
    return FalconStor.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.hostSlice()}
      <Form.Item label="Protocol" name={this.path(t => t.data.proto)} rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>
      {this.userPasSlice()}
      <Form.List name={this.path(t => t.data.domains)}>
        {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => <Card
          {...HostCfgCardProps} styles={{ body: { paddingLeft: '1em' } }}
          title={<Button className="xm-card-button" onClick={() => op.add()}><PlusOutlined /> Domain</Button>}>
          {fields.map(({ key, name, ...restField }) => <Row key={key} className="xm-form-smaller xm-form-no-message">
            <Col span={20}>
              <Form.Item {...restField} name={[name]} rules={[{ required: true, whitespace: true }]} {...FormItemFullWrap}>
                <Input />
              </Form.Item>
            </Col>
            <Col span={4} style={{ textAlign: 'center' }}>
              <MinusCircleOutlined title="Remove domain" style={{ verticalAlign: 'bottom' }} onClick={() => op.remove(name)} />
            </Col>
          </Row>)}
        </Card>
        }
      </Form.List>
    </Card>;
  }
}
