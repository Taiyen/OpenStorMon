import { HwTypeKey } from '@const/hwTypeKey.constants';
import { DeviceRegisterDecorator } from '../../deviceRegister';
import OceanStor from './OceanStor';

@DeviceRegisterDecorator
export default class OceanStorPacific extends OceanStor {
  static readonly HW_TYPES = [HwTypeKey.OCEANSTORPACIFIC];
  getNewHwType(): HwTypeKey {
    return OceanStorPacific.HW_TYPES[0];
  }
}
