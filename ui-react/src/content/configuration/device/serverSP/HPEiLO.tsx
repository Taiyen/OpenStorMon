import { HwTypeKey } from '@const/hwTypeKey.constants';
import { DeviceRegisterDecorator } from '../stor/deviceRegister';
import BaseServerSP from './BaseServerSP';

@DeviceRegisterDecorator
export default class HPEiLO extends BaseServerSP {
  static readonly HW_TYPES = [HwTypeKey.HPEILO];

  getNewHwType(): HwTypeKey {
    return HPEiLO.HW_TYPES[0];
  }
}