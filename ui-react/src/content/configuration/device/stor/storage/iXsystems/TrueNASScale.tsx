import { HwTypeKey } from '@const/hwTypeKey.constants';
import { PROTO } from '@hostcfgs/hostcfgData.types';
import { TruenasApiType, TruenasAuthType, TruenascaleProps } from '@hostcfgs/truenascale.data';
import { Card, Form, Input, Radio, Select, Typography } from 'antd';
import { XmInputPassword } from '../../../../../../component/inputPassword/XmInputPassword';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

/**
 * TrueNAS SCALE (Linux) device — TypeScript collector.
 * Talks JSON-RPC over WebSocket (25.04+, required on 26 where REST is gone) or
 * REST v2.0 (SCALE < 26); "API type" Auto detects by version. Authentication is either
 * a local user (password) or a user-linked API key; the key works on both transports.
 * TrueNAS Core (FreeBSD) is a separate technology handled by the Perl collector.
 */
@DeviceRegisterDecorator
export default class TrueNASScale extends AbstractRestDevice<TruenascaleProps> {

  static readonly HW_TYPES = [HwTypeKey.TRUENAS_SCALE];

  protected readonly dataClass = TruenascaleProps;

  /**
   * What the server has saved, captured once at mount. It must be a snapshot, not a read of
   * props: BaseForm's onValuesChange pushes the live form back into cfg on every keystroke
   * (BaseForm.tsx:193), so reading props here would make "configured" follow the radio
   * instead of describing the saved device.
   * Crypto.hidePasswords blanks a stored secret to null but keeps the property, so presence
   * — not truthiness — is what tells "saved" from "never set". Configs written before
   * authType existed have it unset, hence the fallback to the key being present.
   */
  private readonly stored = {
    authType: (this.props.cfg.data?.authType
      || (this.props.cfg.data?.apiKey !== undefined ? 'api_key' : 'credentials')),
    apiKey: this.props.cfg.data?.apiKey !== undefined,
    apiPassword: this.props.cfg.data?.apiPassword !== undefined,
  };

  private get initialAuthType(): TruenasAuthType {
    return this.stored.authType;
  }

  getNewHwType(): HwTypeKey {
    return TrueNASScale.HW_TYPES[0];
  }

  componentDidMount() {
    this.syncAuthType();
  }

  componentDidUpdate(prev: typeof this.props) {
    if (prev.cfg?.data !== this.props.cfg?.data) {
      this.syncAuthType();
    }
  }

  /**
   * Put the stored mode into the form so the radio shows it. `Form.Item initialValue` is not
   * enough on its own: BaseForm renders <Form initialValues={cfg}>, and a device saved before
   * authType existed has no such path in the store, which leaves the radio with nothing
   * selected — the form then says nothing about how the device actually authenticates.
   */
  private syncAuthType() {
    const namePath = this.path(t => t.data.authType);
    if (!this.props.form.getFieldValue(namePath)) {
      this.props.form.setFieldValue(namePath, this.initialAuthType);
    }
  }

  /**
   * Whether a secret was already saved for this field when the form opened.
   * Only trusted for the configured mode: switching the auth method clears the other secret
   * to an empty string, which comes back as null too and would read as "saved".
   */
  private isStored(field: 'apiKey' | 'apiPassword', mode: TruenasAuthType) {
    return this.props.editing && this.stored.authType === mode && this.stored[field];
  }

  /**
   * Marks the mode the device is saved with, so switching the radio around never loses track
   * of what is actually configured.
   */
  private configuredMark(mode: TruenasAuthType) {
    return this.props.editing && this.initialAuthType === mode
      ? <Typography.Text type="secondary"> (configured)</Typography.Text>
      : null;
  }

  /**
   * Tells the user whether the field already holds something, which a masked input cannot.
   * Shown for the configured mode only; the other mode always has to be filled in anyway.
   */
  private storedHint(field: 'apiKey' | 'apiPassword', mode: TruenasAuthType, label: string) {
    if (!this.props.editing || this.initialAuthType !== mode) {
      return undefined;
    }
    return this.isStored(field, mode)
      ? `${label} is saved for this device — leave the field empty to keep it`
      : `No ${label.toLowerCase()} is saved for this device`;
  }

  /**
   * An empty secret means "keep the stored one" only while the auth mode stays the same —
   * after a switch there is nothing stored for the new mode to fall back to.
   */
  private secretRequired(mode: TruenasAuthType) {
    return !this.props.editing || this.initialAuthType !== mode;
  }

  /**
   * Wipe the secret of the mode being left behind ('' clears it server-side, whereas null
   * means "keep the stored one"), so an abandoned credential does not linger in the
   * database with no way to remove it. Switching back restores "keep", so flipping the
   * radio to and fro cannot destroy a stored secret.
   */
  private onAuthTypeChange(mode: TruenasAuthType) {
    const keyPath = this.path(t => t.data.apiKey);
    const pwdPath = this.path(t => t.data.apiPassword);
    const [used, unused] = mode === 'api_key' ? [keyPath, pwdPath] : [pwdPath, keyPath];
    this.props.form.setFieldValue(unused, '');
    if (this.props.form.getFieldValue(used) === '') {
      this.props.form.setFieldValue(used, null);
    }
  }

  private usernameSlice() {
    return <Form.Item label="API username" name={this.path(t => t.data.apiUsername)}
      rules={[{ required: true, whitespace: true, message: 'API username is required' }]}>
      <Input />
    </Form.Item>;
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.hostSlice()}
      <Form.Item label="Protocol" name={this.path(t => t.data.proto)} rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>
      <Form.Item label="API type" name={this.path(t => t.data.apiType)}>
        <Select
          options={[
            { value: TruenasApiType.WEBSOCKET, label: 'WebSocket (25.04+ / 26) — default' },
            { value: TruenasApiType.REST, label: 'REST (SCALE < 26, no /proc & /sys metrics)' },
            { value: TruenasApiType.AUTO, label: 'Auto (WebSocket, fall back to REST)' },
          ]}
        />
      </Form.Item>

      <Form.Item
        label="Authentication method"
        name={this.path(t => t.data.authType)}
        initialValue={this.initialAuthType}>
        <Radio.Group onChange={e => this.onAuthTypeChange(e.target.value)}>
          <Radio value="credentials">Username / Password{this.configuredMark('credentials')}</Radio>
          <Radio value="api_key">API key{this.configuredMark('api_key')}</Radio>
        </Radio.Group>
      </Form.Item>

      <Form.Item noStyle shouldUpdate={(prev, curr) =>
        prev?.data?.authType !== curr?.data?.authType
      }>
        {({ getFieldValue }) => {
          const authType = getFieldValue(this.path(t => t.data.authType)) || this.initialAuthType;
          if (authType === 'api_key') {
            return (
              <Form.Item
                label="API key"
                name={this.path(t => t.data.apiKey)}
                tooltip="User-linked API key, used for both the WebSocket and the REST transport"
                dependencies={[this.path(t => t.data.proto)]}
                rules={[
                  { required: this.secretRequired('api_key'), whitespace: true, message: 'API key is required' },
                  // TrueNAS revokes a key that arrives over a plain connection, so http would
                  // both leak the key and burn it. The microservice refuses it too.
                  ({ getFieldValue }) => ({
                    validator: () => getFieldValue(this.path(t => t.data.proto)) === PROTO.HTTP
                      ? Promise.reject(new Error('API key authentication requires https — TrueNAS revokes keys sent over plain http'))
                      : Promise.resolve(),
                  }),
                ]}
                extra={this.storedHint('apiKey', 'api_key', 'An API key')}>
                <XmInputPassword placeholder="{id}-{secret}" />
              </Form.Item>
            );
          }
          return (
            <>
              {this.usernameSlice()}
              <Form.Item
                label="API password"
                name={this.path(t => t.data.apiPassword)}
                rules={[{ required: this.secretRequired('credentials'), whitespace: true, message: 'API password is required' }]}
                extra={this.storedHint('apiPassword', 'credentials', 'A password')}>
                <XmInputPassword />
              </Form.Item>
            </>
          );
        }}
      </Form.Item>
    </Card>;
  }
}
