import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { ExaGridProps, Server } from "@hostcfgs/exagrid.data";
import { Button, Card, Form, Input, InputNumber, Space } from "antd";
import { FormListFieldData, FormListOperation } from "antd/es/form/FormList";
import React, { ReactNode } from "react";
import { nameof } from "ts-simple-nameof";
import { FormItemFullWrap, HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

function path(selector: (props: Server) => unknown) {
  return nameof<Server>(selector);
}

@DeviceRegisterDecorator
export class ExaGrid extends AbstractDevice<ExaGridProps> {

  static readonly HW_TYPES = [HwTypeKey.EXAGRID];

  protected readonly dataClass = ExaGridProps;

  public isProxySupported(): boolean {
    return false;
  }

  getNewHwType(): HwTypeKey {
    return ExaGrid.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Form.List name={this.path(t => t.data.server)}>
      {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => <Card
        {...HostCfgCardProps} styles={{ body: { paddingLeft: '1em' } }}
        title={<Button className="xm-card-button" onClick={() => op.add(new Server())}><PlusOutlined /> ExaGrid Servers</Button>}>
        {fields.map(({ key, name, ...restField }, indx) => <Space key={key} className="xm-form-smaller xm-form-no-message">
          <Form.Item {...restField} name={[name, path(t => t.alias)]} rules={[{ required: true, whitespace: true }]} {...FormItemFullWrap}>
            <Input title="Server Alias" placeholder="Alias" />
          </Form.Item>
          <Form.Item {...restField} name={[name, path(t => t.snmpHost)]} rules={[{ required: true, whitespace: true }]}  {...FormItemFullWrap}>
            <Input title="Server IP or hostname" placeholder="Hostname" />
          </Form.Item>
          <Form.Item {...restField} name={[name, path(t => t.snmpPort)]} rules={[{ required: true, whitespace: true, type: 'number', min: 0, max: 65535 }]} {...FormItemFullWrap}>
            <InputNumber min={0} max={65535} title="SNMP Port" placeholder="Port" />
          </Form.Item>
          <Form.Item {...restField} name={[name, path(t => t.snmpVersion)]} rules={[{ required: true, whitespace: true }]} {...FormItemFullWrap}>
            <Input placeholder="Version" title="SNMP version" disabled={true} />
          </Form.Item>
          <Form.Item {...restField} name={[name, path(t => t.snmpCommunity)]} rules={[{ required: true, whitespace: true }]} {...FormItemFullWrap}>
            <Input title="Community string" placeholder="Community" />
          </Form.Item>
          <MinusCircleOutlined title="Remove Server" onClick={() => op.remove(name)} />
        </Space>)}
      </Card>
      }
    </Form.List>
      ;
  }
}
