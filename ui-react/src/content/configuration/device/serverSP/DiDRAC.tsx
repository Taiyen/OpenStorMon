import { HwTypeKey } from '@const/hwTypeKey.constants';
import { DeviceRegisterDecorator } from '../stor/deviceRegister';
import BaseServerSP from './BaseServerSP';

@DeviceRegisterDecorator
export default class DiDRAC extends BaseServerSP {
  static readonly HW_TYPES = [HwTypeKey.DIDRAC];

  getNewHwType(): HwTypeKey {
    return DiDRAC.HW_TYPES[0];
  }
}