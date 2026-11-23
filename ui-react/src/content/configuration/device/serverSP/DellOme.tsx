import { HwTypeKey } from '@const/hwTypeKey.constants';
import { DellOmeDeviceProps } from '@hostcfgs/dellome.data';
import { DeviceRegisterDecorator } from '../stor/deviceRegister';
import BaseServerSP from './BaseServerSP';

@DeviceRegisterDecorator
export default class DellOme extends BaseServerSP<DellOmeDeviceProps> {
  static readonly HW_TYPES = [HwTypeKey.DELLOME];
  protected readonly dataClass = DellOmeDeviceProps;

  getNewHwType(): HwTypeKey {
    return DellOme.HW_TYPES[0];
  }
}
