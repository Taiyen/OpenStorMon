import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { CephProps } from "@hostcfgs/ceph.data";
import { Node } from "@hostcfgs/hostcfgData.types";
import { Button, Card, Col, Form, Input, Row } from "antd";
import { FormListFieldData, FormListOperation } from "antd/es/form/FormList";
import React, { ReactNode } from "react";
import { nameof } from "ts-simple-nameof";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";


function path(selector: (props: Node) => unknown) {
  return nameof<Node>(selector);
}

@DeviceRegisterDecorator
export class Ceph extends AbstractDevice<CephProps> {

  static readonly HW_TYPES = [HwTypeKey.CEPH];

  protected readonly dataClass = CephProps;

  getNewHwType(): HwTypeKey {
    return Ceph.HW_TYPES[0];
  }
  render(): ReactNode {
    return <>
      <Form.List name={this.path(t => t.data.cephs)}>
        {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => <Card
          {...HostCfgCardProps} styles={{ body: { paddingLeft: '1em' } }}
          title={<Button className="xm-card-button" onClick={() => op.add()}><PlusOutlined /> CEPH</Button>}>
          {fields.map(({ key, name, ...restField }) => <Row key={key} className="xm-form-smaller xm-form-no-message">
            <Col span={11}>
              <Form.Item {...restField} name={[name, path(t => t.alias)]} rules={[{ required: true, whitespace: true }]} wrapperCol={{ span: 22 }}>
                <Input placeholder="Alias" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item {...restField} name={[name, path(t => t.host)]} rules={[{ required: true, whitespace: true }]} wrapperCol={{ span: 22 }}>
                <Input placeholder={Label.HOSTNAME_IP} />
              </Form.Item>
            </Col>
            <Col>
              <MinusCircleOutlined style={{ verticalAlign: 'bottom' }} title="Remove node" onClick={() => op.remove(name)} />
            </Col>
          </Row>
          )}
        </Card>
        }
      </Form.List>
      <Card {...HostCfgCardProps} title="PROMETHEUS">
        {this.getPort('Port', this.path(t => t.data.port))}
      </Card>
    </>;
  }

}