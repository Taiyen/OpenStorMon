import { BaseDeviceProps, IRestHost, IRestPort, IRestUserPass, RestDeviceProps, RestProps } from "@hostcfgs/deviceProps";
import { Form, Input } from "antd";
import { nameof } from "ts-simple-nameof";
import { XmInputPassword } from "../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../data/Label";
import { HostCfgItem } from "../ConfigurationTypes";
import { AbstractDevice } from "./AbstractDevice";
import { TypeStatic } from "./deviceRegister";

export function path<P = RestProps, T extends HostCfgItem<BaseDeviceProps & P> = HostCfgItem<BaseDeviceProps & P>>(selector: (props: T) => unknown) {
  return nameof<T>(selector).split('.');
}

export abstract class AbstractRestDevice<P extends RestDeviceProps, S = unknown> extends AbstractDevice<P, S> {
  static getHostSlice(cls: TypeStatic<BaseDeviceProps & IRestHost>, ad: AbstractDevice<BaseDeviceProps>, namePath = path(t => t.data.apiHost), label: string = Label.HOST_NAME_IP) {
    return <Form.Item label={label} name={namePath}
      rules={[{ required: true, whitespace: true }]}>
      <Input />
    </Form.Item>;
  }

  protected hostSlice() {
    return AbstractRestDevice.getHostSlice(this.dataClass, this);
  }

  static getUserPasSlice(cmp: AbstractDevice<BaseDeviceProps & IRestUserPass>) {
    return <>
      <Form.Item label="API username" name={path(t => t.data.apiUsername)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      <Form.Item label={"API password"} name={path(t => t.data.apiPassword)} rules={[{ required: !cmp.props.editing, whitespace: true }]}>
        <XmInputPassword />
      </Form.Item>
    </>;
  }

  protected userPasSlice() {
    return AbstractRestDevice.getUserPasSlice(this);
  }

  static getPortSlice(cls: TypeStatic<BaseDeviceProps & IRestPort>) {
    return AbstractDevice.getPort('API port', path(t => t.data.apiPort));
  }

  protected portSlice() {
    return AbstractRestDevice.getPortSlice(this.dataClass);
  }

  protected restSlice(noPort = false) {
    return <>
      {this.hostSlice()}
      {!noPort && this.portSlice()}
      {this.userPasSlice()}
    </>
  }
}