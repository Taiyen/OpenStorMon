import { HwTypeKey } from "@const/hwTypeKey.constants";
import { PowerflexProps } from '@hostcfgs/powerflex.data';
import { Card } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class PowerFlex extends AbstractRestDevice<PowerflexProps> {

  static readonly HW_TYPES = [HwTypeKey.POWERFLEX];

  protected readonly dataClass = PowerflexProps;

  getNewHwType(): HwTypeKey {
    return PowerFlex.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>{this.restSlice()}</Card>;
  }
}
