import { HwTypeKey } from "@const/hwTypeKey.constants";
import { RestDeviceProps } from '@hostcfgs/deviceProps';
import { Card } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class SolidFire extends AbstractRestDevice<RestDeviceProps> {

  static readonly HW_TYPES = [HwTypeKey.SOLIDFIRE];

  protected readonly dataClass = RestDeviceProps;
  getNewHwType(): HwTypeKey {
    return SolidFire.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.restSlice(true)}
    </Card>;
  }
}
