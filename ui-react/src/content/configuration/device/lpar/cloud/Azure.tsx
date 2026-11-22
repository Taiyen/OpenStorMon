import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { AzureProps } from "@hostcfgs/azure.data";
import { Button, Card, Col, Form, FormListFieldData, FormListOperation, Input, Row } from 'antd';
import React from 'react';
import { XmInputPassword } from '../../../../../component/inputPassword/XmInputPassword';
import { HostCfgCardProps } from '../../../../../data/props';
import { Log } from '../../../../../service/log.service';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractPlatform } from '../AbstractPlatform';

export default class Azure extends AbstractPlatform<AzureProps> {

  protected installUrl = "https://xormon.com/install-cloud.php#Azure";

  constructor(props) {
    super(props, HwTypeKey.AZURE, AzureProps);
  }

  protected getFormItems(cfg: HostCfgItem<AzureProps>): React.ReactNode {
    return <>
      {this.commonCard()}

      <Card {...HostCfgCardProps} title="API">

        <Form.Item label="Tenant ID" name={this.path(t => t.data.tenant)} rules={[{ required: true, whitespace: true, message: 'Please input tenant!' }]}>
          <Input />
        </Form.Item>

        <Form.Item label="Client ID" name={this.path(t => t.data.client)} rules={[{ required: true, whitespace: true, message: 'Please input client!' }]}>
          <Input />
        </Form.Item>

        <Form.Item label="Client secret" name={this.path(t => t.data.secret)} rules={[{ required: !this.isEdit(), whitespace: true, message: 'Please input secret!' }]}>
          <XmInputPassword />
        </Form.Item>

      </Card>

      <Form.List name={this.path(t => t.data.subscriptions)} rules={[
        {
          validator: (_, subs: AzureProps['subscriptions']) => {
            if (!subs || subs.length < 1) {
              const msg = 'At least 1 subscription ID';
              Log.warn(msg);
              return Promise.reject(new Error(msg));
            }
            return Promise.resolve();
          },
        },
      ]}>
        {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => <Card
          {...HostCfgCardProps} styles={{ body: { paddingLeft: '1em' } }}
          title="Subscriptions"
          extra={<Button className="xm-card-button" title='Add subscription ID' onClick={() => op.add()}><PlusOutlined /> ID</Button>}>
          {fields.map(({ key, name, ...restField }) => <Row key={key}>
            <Col span={23}>
              <Form.Item {...restField} name={[name]} label="Subscription ID" rules={[{ required: true, whitespace: true }]}>
                <Input />
              </Form.Item>
            </Col>
            <Col span={1}>
              {fields.length > 1 ? <MinusCircleOutlined className='hover-danger' style={{ verticalAlign: 'bottom', marginLeft: '0.5em' }}
                title="Remove subscription ID" onClick={() => op.remove(name)} /> : null}
            </Col>
          </Row>
          )}
        </Card>
        }
      </Form.List>

    </>;
  }
}
