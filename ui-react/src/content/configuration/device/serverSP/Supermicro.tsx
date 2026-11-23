import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ProtoRestDeviceProps } from '@hostcfgs/deviceProps';
import { DeviceRegisterDecorator } from '../stor/deviceRegister';
import BaseServerSP from './BaseServerSP';

@DeviceRegisterDecorator
export default class Supermicro extends BaseServerSP {
  static readonly HW_TYPES = [HwTypeKey.SUPERMICRO];
  protected readonly dataClass = ProtoRestDeviceProps;

  getNewHwType(): HwTypeKey {
    return Supermicro.HW_TYPES[0];
  }
}
