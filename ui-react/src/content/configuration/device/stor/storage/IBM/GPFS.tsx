import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { GpfsProps } from "@hostcfgs/gpfs.data";
import { Node } from "@hostcfgs/hostcfgData.types";
import { Button, Card, Col, Form, Input, Row } from "antd";
import { FormListFieldData, FormListOperation } from "antd/es/form/FormList";
import React, { ReactNode } from "react";
import { nameof } from "ts-simple-nameof";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

function path(selector: (props: Node) => unknown) {
  return nameof<Node>(selector);
}
@DeviceRegisterDecorator
export class GPFS extends AbstractRestDevice<GpfsProps> {

  static readonly HW_TYPES = [HwTypeKey.GPFS];

  protected readonly dataClass = GpfsProps;

  getNewHwType(): HwTypeKey {
    return GPFS.HW_TYPES[0];
  }

  render(): ReactNode {
    return <>
      <Form.List name={this.path(t => t.data.nodes)}>
        {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => <Card
          {...HostCfgCardProps} styles={{ body: { paddingLeft: '1em' } }}
          title={<Button className="xm-card-button" onClick={() => op.add()}><PlusOutlined /> Node</Button>}>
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
          </Row>)}
        </Card>
        }
      </Form.List>
      <Card {...HostCfgCardProps} title={Label.REST_API}>
        {this.userPasSlice()}
      </Card>
    </>;
  }

}