import { HwTypeKey } from '@const/hwTypeKey.constants';
import { TruenasProps } from '@hostcfgs/deviceProps';
import { Card, Form } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

/**
 * TrueNAS Core (FreeBSD) device — Perl collector.
 * Talks REST v2.0 (/api/v2.0) with HTTP basic auth (username / password).
 * TrueNAS SCALE (Linux) is a separate technology handled by the TypeScript
 * collector (WebSocket / REST) — see TrueNASScale.
 */
@DeviceRegisterDecorator
export default class TrueNAS extends AbstractRestDevice<TruenasProps> {

  static readonly HW_TYPES = [HwTypeKey.TRUENAS];

  protected readonly dataClass = TruenasProps;

  getNewHwType(): HwTypeKey {
    return TrueNAS.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.hostSlice()}
      <Form.Item label="Protocol" name={this.path(t => t.data.proto)} rules={[{ required: true }]}>
        {this.getProtoSelect()}
      </Form.Item>
      {this.userPasSlice()}
    </Card>;
  }
}
