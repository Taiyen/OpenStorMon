import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { Sp } from "@hostcfgs/hostcfgData.types";
import { MacrosanProps } from "@hostcfgs/macrosan.data";
import { Button, Card, Form, Input } from "antd";
import { FormListFieldData, FormListOperation } from "antd/es/form/FormList";
import React, { ReactNode } from "react";
import { nameof } from "ts-simple-nameof";
import { XmInputPassword } from "../../../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

function path(selector: (props: Sp) => unknown) {
  return nameof<Sp>(selector);
}

@DeviceRegisterDecorator
export class MacroSAN extends AbstractDevice<MacrosanProps> {

  static readonly HW_TYPES = [HwTypeKey.MACROSAN];

  protected readonly dataClass = MacrosanProps;

  getNewHwType(): HwTypeKey {
    return MacroSAN.HW_TYPES[0];
  }
  render(): ReactNode {
    return <Form.List name={this.path(t => t.data.sps)}>
      {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => <Card
        {...HostCfgCardProps}
        title={<Button className="xm-card-button" disabled={fields.length > 3} onClick={() => op.add()}><PlusOutlined /> SP</Button>}>
        {fields.map(({ key, name, ...restField }) => <Card {...HostCfgCardProps} key={key} title={`SP${name + 1}`} extra={<MinusCircleOutlined title="Remove SP" onClick={() => op.remove(name)} />}>
          <Form.Item {...restField} label={Label.HOST_NAME_IP} name={[name, path(t => t.host)]} rules={[{ required: true, whitespace: true }]}>
            <Input />
          </Form.Item>
          {this.getPort('SSH port', [name, path(t => t.sshPort)], { initialValue: 22 })}
          <Form.Item {...restField} label="SSH username" name={[name, path(t => t.sshUsername)]} rules={[{ required: true, whitespace: true }]}>
            <Input />
          </Form.Item>
          <Form.Item {...restField} label="SSH password" name={[name, path(t => t.sshPassword)]} rules={[{ required: !this.props.editing, whitespace: true }]}>
            <XmInputPassword />
          </Form.Item>
          <Form.Item {...restField} label="FTP username" name={[name, path(t => t.ftpUsername)]} rules={[{ required: true, whitespace: true }]}>
            <Input />
          </Form.Item>
          <Form.Item {...restField} label="FTP password" name={[name, path(t => t.ftpPassword)]} rules={[{ required: !this.props.editing, whitespace: true }]}>
            <XmInputPassword />
          </Form.Item>
          <Form.Item {...restField} label="FTP path" name={[name, path(t => t.ftpPath)]} rules={[{ required: true, whitespace: true }]}>
            <Input />
          </Form.Item>
        </Card>
        )}
      </Card>
      }
    </Form.List>;
  }

}