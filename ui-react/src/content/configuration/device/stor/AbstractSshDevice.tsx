import { BaseDeviceProps, ExtensiveSshDeviceProps, IIsKeyFile, ISshKeyFile, ISshPassword, ISshPort, ISshProps, ISshUsername } from "@hostcfgs/deviceProps";
import { Form, Input, Switch } from "antd";
import { nameof } from "ts-simple-nameof";
import { XmInputPassword } from "../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../data/Label";
import { HostCfgItem } from "../ConfigurationTypes";
import { AbstractDevice } from "./AbstractDevice";
import { TypeStatic } from "./deviceRegister";

function path<P = ISshProps, T extends HostCfgItem<BaseDeviceProps & P> = HostCfgItem<BaseDeviceProps & P>>(selector: (props: T) => unknown) {
  return nameof<T>(selector).split('.');
}

export type ExclusiveParams<Params, T> = Params & Omit<T, keyof Params>;

export abstract class AbstractSshDevice<P extends ExtensiveSshDeviceProps, S = unknown> extends AbstractDevice<P, ExclusiveParams<IIsKeyFile, S>> {

  constructor(props) {
    super(props);
    this.state = this.getInitialState() as ExclusiveParams<IIsKeyFile, S>;
  }

  protected getInitialState(): Partial<ExclusiveParams<IIsKeyFile, S>> {
    return { isKeyFile: this.props.cfg.data?.isKeyFile } as Partial<ExclusiveParams<IIsKeyFile, S>>;
  }

  static getPortSlice(cls: TypeStatic<BaseDeviceProps & ISshPort>) {
    return AbstractDevice.getPort('SSH port', path(t => t.data.sshPort));
  }

  protected portSlice() {
    return AbstractSshDevice.getPortSlice(this.dataClass);
  }

  static getUsernameSlice(cls: TypeStatic<BaseDeviceProps & ISshUsername>) {
    return <Form.Item label="SSH username" name={path(t => t.data.sshUsername)}
      rules={[{ required: true, whitespace: true }]}>
      <Input />
    </Form.Item>;
  }

  protected usernameSlice() {
    return AbstractSshDevice.getUsernameSlice(this.dataClass);
  }

  static getPasswordSlice(cmp: AbstractDevice<BaseDeviceProps & ISshPassword>) {
    return <Form.Item label="SSH Password" name={path<ISshPassword>(t => t.data.sshPassword)} rules={[{ required: !cmp.props.editing, whitespace: true }]}>
      <XmInputPassword />
    </Form.Item>;
  }

  static getKeyFileSlice(cmp: AbstractDevice<BaseDeviceProps & ISshKeyFile>) {
    return <Form.Item label="Key file" name={path<ISshKeyFile>(t => t.data.sshKeyFile)}>
      <Input />
    </Form.Item>;
  }

  static getSwitchSlice(cmp: AbstractDevice<BaseDeviceProps & (ISshKeyFile | ISshPassword) & IIsKeyFile, IIsKeyFile>) {
    return <Form.Item label="Key/Password" name={path<ISshKeyFile>(t => t.data.isKeyFile)} valuePropName="checked">
      <Switch className="xm-switch" checkedChildren="Key" unCheckedChildren="Password"
        onChange={e => cmp.setState({ ...cmp.state, isKeyFile: e })} />
    </Form.Item>;
  }

  static getPassKeySwitchSlice(cmp: AbstractDevice<BaseDeviceProps & ISshKeyFile & ISshPassword, IIsKeyFile>) {
    return <>
      {AbstractSshDevice.getSwitchSlice(cmp)}
      {cmp.state.isKeyFile ? AbstractSshDevice.getKeyFileSlice(cmp) : AbstractSshDevice.getPasswordSlice(cmp)}
    </>;
  }

  /**
   * Host, port, username
   * @param cls class with above properties
   * @param noPort true to skip port
   * @returns Form items
   */
  static getSshSlice<T extends BaseDeviceProps & ISshProps>(cls: TypeStatic<T>, noPort = false) {
    return <>
      <Form.Item label={Label.HOST_NAME_IP} name={path(t => t.data.sshHost)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      {!noPort && AbstractSshDevice.getPortSlice(cls)}
      {AbstractSshDevice.getUsernameSlice(cls)}
    </>;
  }

  /**
   * @see {@link getSshSlice}
   * @param noPort
   * @returns
   */
  protected sshSlice(noPort = false) {
    return AbstractSshDevice.getSshSlice(this.dataClass, noPort);
  }
}