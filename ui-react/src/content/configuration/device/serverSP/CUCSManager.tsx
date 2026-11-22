import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ProtoRestDeviceProps } from '@hostcfgs/deviceProps';
import { DeviceRegisterDecorator } from '../stor/deviceRegister';
import BaseServerSP from './BaseServerSP';

@DeviceRegisterDecorator
export default class CUCSManager extends BaseServerSP {
  static readonly HW_TYPES = [HwTypeKey.CUCSMANAGER];
  protected readonly dataClass = ProtoRestDeviceProps;

  getNewHwType(): HwTypeKey {
    return CUCSManager.HW_TYPES[0];
  }
}
