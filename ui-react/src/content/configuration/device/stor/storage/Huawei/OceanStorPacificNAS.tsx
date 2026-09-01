import { HwTypeKey } from '@const/hwTypeKey.constants';
import { DeviceRegisterDecorator } from '../../deviceRegister';
import OceanStor from './OceanStor';

@DeviceRegisterDecorator
export default class OceanStorPacificNAS extends OceanStor {
  static readonly HW_TYPES = [HwTypeKey.OCEANSTORPACIFICNAS];
  getNewHwType(): HwTypeKey {
    return OceanStorPacificNAS.HW_TYPES[0];
  }
}
