import { HwTypeKey } from "@const/hwTypeKey.constants";
import { IsilonProps } from '@hostcfgs/isilion.data';
import { Card } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class Isilon extends AbstractRestDevice<IsilonProps> {

  static readonly HW_TYPES = [HwTypeKey.ISILON];

  protected readonly dataClass = IsilonProps;

  getNewHwType(): HwTypeKey {
    return HwTypeKey.ISILON;
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>{this.restSlice()}</Card>;
  }
}
