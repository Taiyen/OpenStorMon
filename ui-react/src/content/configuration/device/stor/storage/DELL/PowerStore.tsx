import { HwTypeKey } from "@const/hwTypeKey.constants";
import { PowerstoreProps } from "@hostcfgs/powerstore.data";
import { Card } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class PowerStore extends AbstractRestDevice<PowerstoreProps> {

  static readonly HW_TYPES = [HwTypeKey.POWERSTORE];

  protected readonly dataClass = PowerstoreProps;

  getNewHwType(): HwTypeKey {
    return PowerStore.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>{this.restSlice()}</Card>;
  }
}
