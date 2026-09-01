import { UniCliDeviceProps } from "@hostcfgs/deviceProps";
import { Form, Input } from "antd";
import { XmInputPassword } from "../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../data/Label";
import { AbstractDevice } from "./AbstractDevice";

export abstract class AbstractUniCliDevice<P extends UniCliDeviceProps> extends AbstractDevice<P> {

  protected cliSlice() {
    return <>
      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label="Username" name={this.path(t => t.data.username)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label="Password" name={this.path(t => t.data.password)} rules={[{ required: !this.props.editing, whitespace: true }]}>
        <XmInputPassword />
      </Form.Item>
    </>;
  }
}