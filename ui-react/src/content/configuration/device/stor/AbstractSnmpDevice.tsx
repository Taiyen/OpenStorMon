import { SnmpDeviceProps } from "@hostcfgs/deviceProps";
import { SnmpAuthProto, SnmpLevel, SnmpPrivProto, SnmpVersion } from "@hostcfgs/hostcfgData.types";
import { Form, FormInstance, Input, Select } from "antd";
import { XmSelect } from "src/component/select/XmSelect";
import { XmInputPassword } from "../../../../component/inputPassword/XmInputPassword";
import { Label } from "../../../../data/Label";
import { HostCfgItem } from "../ConfigurationTypes";
import { AbstractDevice } from "./AbstractDevice";

export interface SnmpDeviceState {
  version: SnmpVersion;
  level: SnmpLevel;
}

export abstract class AbstractSnmpDevice<P extends SnmpDeviceProps, S extends SnmpDeviceState = SnmpDeviceState> extends AbstractDevice<P, S> {

  constructor(props) {
    super(props);
    this.state = this.getInitialState();
  }

  componentDidUpdate(prevProps: Readonly<{ cfg: HostCfgItem<P>; form: FormInstance; editing: boolean; }>,
    prevState: Readonly<S>, snapshot?): void {
    if (prevProps.cfg.hostcfg_id !== this.props.cfg.hostcfg_id) {
      this.setState(this.getInitialState());
    }
  }

  protected abstract getInitialState(): S;

  protected getInitialBaseState(): SnmpDeviceState {
    return { version: this.props.cfg.data?.snmpVersion, level: this.props.cfg.data?.snmpSecLevel };
  }

  protected getVersions() {
    return Object.entries(SnmpVersion);
  }

  /**
   * SNMP form fields with hostname
   * @returns
   */
  protected snmpHostSlice() {
    return <>
      <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.snmpHost)}
        rules={[{ required: true, whitespace: true }]}>
        <Input />
      </Form.Item>
      {this.snmpSlice()}
    </>;
  }

  /**
   * SNMP form fields without hostname
   * @returns
   */
  protected snmpSlice() {
    return <>
      {this.getPort('Port', this.path(t => t.data.snmpPort))}
      <Form.Item label="Version" name={this.path(t => t.data.snmpVersion)} rules={[{ required: true }]}>
        <XmSelect<SnmpVersion> ignoreReadonly onChange={(value, option) => this.setState({ version: value })}>
          {this.getVersions().map(([key, val]) => <Select.Option key={key} value={val}>{key}</Select.Option>)}
        </XmSelect>
      </Form.Item>
      {this.state.version === SnmpVersion.SNMPv3 ? <>
        <Form.Item label="User" name={this.path(t => t.data.snmpSecUser)}
          rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item label="Security level" name={this.path(t => t.data.snmpSecLevel)} rules={[{ required: true }]}>
          <XmSelect<SnmpLevel> ignoreReadonly onChange={value => this.setState({ level: value })}>
            {Object.entries(SnmpLevel).map(([key, val]) => <Select.Option key={key} value={val}>{val}</Select.Option>)}
          </XmSelect>
        </Form.Item>
        {this.state.level === SnmpLevel.AUTH_PRIV ? <>
          <Form.Item label="Priv protocol" name={this.path(t => t.data.snmpPrivProtocol)} rules={[{ required: true }]}>
            <XmSelect<SnmpPrivProto> ignoreReadonly onSelect={(value, option) => value === SnmpPrivProto.AES256 && this.props.form.setFieldValue(this.path(t => t.data.snmpAuthProtocol), null)}>
              {Object.entries(SnmpPrivProto).map(([key, val]) => <Select.Option key={key} value={val}>{val}</Select.Option>)}
            </XmSelect>
          </Form.Item>
          <Form.Item label="Priv password" name={this.path(t => t.data.snmpPrivPassword)}>
            <XmInputPassword />
          </Form.Item>
        </> : null}
        {this.state.level === SnmpLevel.NOAUTH_NOPRIV ? null : <>
          <Form.Item label="Auth protocol" name={this.path(t => t.data.snmpAuthProtocol)} rules={[{ required: true }]}>
            <XmSelect ignoreReadonly>
              {Object.entries(SnmpAuthProto).map(([key, val]) => <Select.Option key={key} value={val}
                disabled={this.props.cfg.data.snmpPrivProtocol === SnmpPrivProto.AES256 && (val === SnmpAuthProto.MD5 || val === SnmpAuthProto.SHA || val === SnmpAuthProto.SHA224)} >{val}</Select.Option>)}
            </XmSelect>
          </Form.Item>
          <Form.Item label="Auth password" name={this.path(t => t.data.snmpAuthPassword)}>
            <XmInputPassword />
          </Form.Item>
        </>}
      </>
        :
        <Form.Item label="Community string" name={this.path(t => t.data.snmpCommunity)}
          rules={[{ required: true, whitespace: true }]}>
          <Input placeholder="public" />
        </Form.Item>
      }
    </>
  }
}
